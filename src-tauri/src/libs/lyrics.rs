use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use log::warn;
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};
use ts_rs::TS;

use crate::libs::database::DB;
use crate::libs::error::AnyResult;
use crate::libs::track::{Track, is_synced_lrc, resolve_track_lyrics};
use crate::plugins::config::Config;

pub const ROMANISER_VERSION: &str = "v2-jp-delimited";
const DURATION_TOLERANCE_SECS: f64 = 3.0;
const USER_AGENT: &str = "vibe-off/0.23.4 (https://github.com/MemestaVedas/vibe-off)";

#[derive(Debug, Default)]
pub struct LyricsRuntimeState {
    pub disabled_providers: Mutex<HashSet<String>>,
}

impl LyricsRuntimeState {
    pub fn is_disabled(&self, provider: &str) -> bool {
        self.disabled_providers
            .lock()
            .map(|set| set.contains(provider))
            .unwrap_or(false)
    }

    pub fn disable_provider(&self, provider: &str) {
        if let Ok(mut set) = self.disabled_providers.lock() {
            set.insert(provider.to_string());
        }
    }

    pub fn list_disabled(&self) -> Vec<String> {
        self.disabled_providers
            .lock()
            .map(|set| {
                let mut v: Vec<String> = set.iter().cloned().collect();
                v.sort();
                v
            })
            .unwrap_or_default()
    }

    pub fn reset(&self) {
        if let Ok(mut set) = self.disabled_providers.lock() {
            set.clear();
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct ResolvedLyrics {
    pub source: String,
    pub provider: String,
    pub format: String,
    pub text: String,
    pub synced: bool,
    pub content_hash: String,
    pub is_user_edited: bool,
    pub from_cache: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct LyricsCandidate {
    pub provider: String,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub duration_secs: Option<f64>,
    pub format: String,
    pub synced: bool,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct RomajiResult {
    pub content_hash: String,
    pub romaniser_version: String,
    pub lines: Vec<String>,
    pub is_user_edited: bool,
    pub from_cache: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct TranslationResult {
    pub content_hash: String,
    pub target_lang: String,
    pub translator: String,
    pub lines: Vec<String>,
    pub is_user_edited: bool,
    pub from_cache: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct LyricsCacheStats {
    pub lyrics_count: u32,
    pub romaji_count: u32,
    pub translation_count: u32,
    pub overrides_count: u32,
    #[ts(type = "number")]
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct MetadataRomajiEnrichResult {
    pub tracks_updated: u32,
    pub unique_resolved: u32,
    pub remaining_pending: u32,
}

fn now_epoch_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// NFKC-like normalization for ASCII full-width characters, lowercasing, and collapsed whitespace.
pub fn normalize_key_part(input: &str) -> String {
    let mut mapped = String::with_capacity(input.len());
    for ch in input.chars() {
        let code = ch as u32;
        if ch == '\u{3000}' {
            mapped.push(' ');
        } else if (0xFF01..=0xFF5E).contains(&code) {
            if let Some(ascii) = char::from_u32(code - 0xFEE0) {
                mapped.push(ascii);
            }
        } else if ch == '（' {
            mapped.push('(');
        } else if ch == '）' {
            mapped.push(')');
        } else if ch == '［' {
            mapped.push('[');
        } else if ch == '］' {
            mapped.push(']');
        } else {
            mapped.push(ch);
        }
    }

    mapped
        .to_lowercase()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn duration_bucket_secs(duration_secs: i64) -> i64 {
    ((duration_secs.max(0) as f64) / 3.0).round() as i64 * 3
}

pub fn classify_version_label(title: &str) -> (&'static str, String) {
    let norm = normalize_key_part(title);
    let version = if norm.contains("off vocal")
        || norm.contains("off-vocal")
        || norm.contains("(inst")
        || norm.contains("[inst")
        || norm.contains("karaoke")
        || norm.contains("オフボーカル")
        || norm.contains("インスト")
        || norm.contains("カラオケ")
    {
        "off-vocal"
    } else if norm.contains("solo") || norm.contains("ソロ") {
        "solo"
    } else if norm.contains("remix") || norm.contains("リミックス") {
        "remix"
    } else if norm.contains("(live") || norm.contains("[live") || norm.contains("ライブ") {
        "live"
    } else {
        "full"
    };

    // Strip trailing parenthetical/bracket suffix for search base title
    let mut base = title.trim().to_string();
    if let Some(idx) = base.rfind(['(', '（', '[']) {
        let candidate = base[..idx].trim();
        if !candidate.is_empty() && version != "full" {
            base = candidate.to_string();
        }
    }

    (version, base)
}

/// Deterministic 64-bit FNV-1a hex hash matching the frontend UTF-16 `hashLyricsContent`.
pub fn hash_lyrics_content(text: &str) -> String {
    let normalized = text.replace("\r\n", "\n").replace('\r', "\n");
    let trimmed = normalized.trim();
    let mut hash: u64 = 0xcbf29ce484222325;
    let prime: u64 = 0x100000001b3;
    for unit in trimmed.encode_utf16() {
        hash ^= unit as u64;
        hash = hash.wrapping_mul(prime);
    }
    format!("{hash:016x}")
}

pub fn detect_lyrics_format(text: &str) -> (&'static str, bool) {
    if text.contains("<tt") && text.contains("begin=") {
        ("ttml", true)
    } else if is_synced_lrc(text) {
        let has_word_tag = text.lines().any(|line| {
            let mut chars = line.chars().peekable();
            while let Some(c) = chars.next() {
                if c == '<' {
                    let rest: String = chars.clone().take(10).collect();
                    if rest.contains(':') && rest.contains('>') {
                        return true;
                    }
                }
            }
            false
        });
        if has_word_tag {
            ("elrc", true)
        } else {
            ("lrc", true)
        }
    } else {
        ("plain", false)
    }
}

pub fn duration_matches(track_duration_secs: f64, candidate_duration_secs: Option<f64>) -> bool {
    if track_duration_secs <= 0.0 {
        return true;
    }
    match candidate_duration_secs {
        Some(d) if d > 0.0 => (track_duration_secs - d).abs() <= DURATION_TOLERANCE_SECS,
        _ => true,
    }
}

fn format_lrc_timestamp(ms: u64) -> String {
    let total_secs = ms / 1000;
    let mins = total_secs / 60;
    let secs = total_secs % 60;
    let centis = (ms % 1000) / 10;
    format!("{mins:02}:{secs:02}.{centis:02}")
}

/// Converts NetEase YRC `[lineStart,dur](wordStart,wordDur,0)word` format into Enhanced LRC.
pub fn convert_netease_yrc_to_elrc(yrc: &str) -> Option<String> {
    let mut output_lines = Vec::new();

    for raw_line in yrc.lines() {
        let line = raw_line.trim();
        if !line.starts_with('[') {
            continue;
        }
        let Some(bracket_end) = line.find(']') else {
            continue;
        };
        let header = &line[1..bracket_end];
        let mut header_parts = header.split(',');
        let Some(line_start_ms) = header_parts
            .next()
            .and_then(|s| s.parse::<u64>().ok())
        else {
            continue;
        };

        let rest = &line[bracket_end + 1..];
        let mut line_out = format!("[{}]", format_lrc_timestamp(line_start_ms));
        let mut cursor = 0usize;
        let mut word_count = 0usize;

        while let Some(open_rel) = rest[cursor..].find('(') {
            let open = cursor + open_rel;
            let Some(close_rel) = rest[open + 1..].find(')') else {
                break;
            };
            let close = open + 1 + close_rel;
            let meta = &rest[open + 1..close];
            let word_start_ms = meta
                .split(',')
                .next()
                .and_then(|s| s.parse::<u64>().ok())
                .unwrap_or(line_start_ms);

            let after_close = close + 1;
            let next_open = rest[after_close..]
                .find('(')
                .map(|rel| after_close + rel)
                .unwrap_or(rest.len());
            let word_text = &rest[after_close..next_open];
            line_out.push('<');
            line_out.push_str(&format_lrc_timestamp(word_start_ms));
            line_out.push('>');
            line_out.push_str(word_text);
            word_count += 1;
            cursor = next_open;
        }

        if word_count > 0 {
            output_lines.push(line_out);
        }
    }

    if output_lines.is_empty() {
        None
    } else {
        Some(output_lines.join("\n"))
    }
}

/// Strictly extracts plain lyrics lines from MediaWiki wikitext pages (e.g. Love Live / Bandori Fandom).
pub fn extract_fandom_lyrics_from_wikitext(wikitext: &str) -> Option<String> {
    // Look for common Lyrics tab/section headings first
    let lower = wikitext.to_lowercase();
    let section_start = lower
        .find("==lyrics==")
        .or_else(|| lower.find("== lyrics =="))
        .or_else(|| lower.find("<tabber>"))
        .unwrap_or(0);

    let slice = &wikitext[section_start..];
    let mut lines = Vec::new();
    let mut inside_template = 0i32;

    for raw_line in slice.lines() {
        let mut line = raw_line.trim().to_string();
        if line.is_empty() {
            continue;
        }
        if line.starts_with("==") {
            if !lines.is_empty() {
                break;
            }
            continue;
        }
        if line.starts_with("|-|") {
            if line.to_lowercase().contains("romaji") || line.to_lowercase().contains("english") {
                if !lines.is_empty() {
                    break;
                }
            }
            continue;
        }
        if line.ends_with('=') && !line.contains(' ') {
            continue;
        }
        if line.starts_with('{') && line.contains("{{") {
            inside_template += line.matches("{{").count() as i32;
            inside_template -= line.matches("}}").count() as i32;
            if inside_template > 0 {
                continue;
            }
        }
        if inside_template > 0 {
            inside_template += line.matches("{{").count() as i32;
            inside_template -= line.matches("}}").count() as i32;
            continue;
        }
        if line.starts_with("[[Category:")
            || line.starts_with("[[File:")
            || line.starts_with('|')
            || line.starts_with('!')
            || line.starts_with("<br") && line.len() <= 8
            || line.starts_with("</tabber")
            || line.starts_with("<poem")
            || line.starts_with("</poem")
        {
            continue;
        }

        // Strip simple inline HTML tags like <span style="...">, </span>, <br />
        let mut stripped = String::with_capacity(line.len());
        let mut in_tag = false;
        for ch in line.chars() {
            match ch {
                '<' => in_tag = true,
                '>' => in_tag = false,
                _ if !in_tag => stripped.push(ch),
                _ => {}
            }
        }
        line = stripped
            .replace("'''", "")
            .replace("''", "")
            .trim()
            .to_string();

        if !line.is_empty() && !line.starts_with("{{") && !line.starts_with("}}") {
            lines.push(line);
        }
    }

    if lines.len() >= 3 {
        Some(lines.join("\n"))
    } else {
        None
    }
}

fn build_http_client(timeout_ms: u32) -> AnyResult<Client> {
    let clamped = timeout_ms.clamp(500, 15_000) as u64;
    let client = Client::builder()
        .timeout(Duration::from_millis(clamped))
        .user_agent(USER_AGENT)
        .build()?;
    Ok(client)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LrclibRecord {
    track_name: Option<String>,
    artist_name: Option<String>,
    album_name: Option<String>,
    duration: Option<f64>,
    instrumental: Option<bool>,
    plain_lyrics: Option<String>,
    synced_lyrics: Option<String>,
}

async fn query_lrclib(
    client: &Client,
    title: &str,
    artist: &str,
    album: &str,
    duration_secs: f64,
) -> Result<Vec<LyricsCandidate>, String> {
    let mut candidates = Vec::new();
    let (_, base_title) = classify_version_label(title);
    let query_title = if base_title.is_empty() {
        title
    } else {
        base_title.as_str()
    };

    if duration_secs > 0.0 {
        let mut params = vec![
            ("track_name", query_title.to_string()),
            ("artist_name", artist.to_string()),
            ("duration", format!("{}", duration_secs.round() as i64)),
        ];
        if !album.trim().is_empty() {
            params.push(("album_name", album.to_string()));
        }
        if let Ok(url) = Url::parse_with_params("https://lrclib.net/api/get", &params) {
            let resp = client.get(url).send().await.map_err(|e| e.to_string())?;
            if resp.status().is_success() {
                if let Ok(rec) = resp.json::<LrclibRecord>().await {
                    if !rec.instrumental.unwrap_or(false)
                        && duration_matches(duration_secs, rec.duration)
                    {
                        if let Some(synced) =
                            rec.synced_lyrics.as_deref().filter(|s| !s.trim().is_empty())
                        {
                            let (fmt, is_synced) = detect_lyrics_format(synced);
                            candidates.push(LyricsCandidate {
                                provider: "lrclib".to_string(),
                                title: rec.track_name.clone().unwrap_or_else(|| title.to_string()),
                                artist: rec
                                    .artist_name
                                    .clone()
                                    .unwrap_or_else(|| artist.to_string()),
                                album: rec.album_name.clone(),
                                duration_secs: rec.duration,
                                format: fmt.to_string(),
                                synced: is_synced,
                                text: synced.to_string(),
                            });
                        } else if let Some(plain) =
                            rec.plain_lyrics.as_deref().filter(|s| !s.trim().is_empty())
                        {
                            candidates.push(LyricsCandidate {
                                provider: "lrclib".to_string(),
                                title: rec.track_name.unwrap_or_else(|| title.to_string()),
                                artist: rec.artist_name.unwrap_or_else(|| artist.to_string()),
                                album: rec.album_name,
                                duration_secs: rec.duration,
                                format: "plain".to_string(),
                                synced: false,
                                text: plain.to_string(),
                            });
                        }
                    }
                }
            } else if resp.status().as_u16() >= 500 {
                return Err(format!("LRCLIB HTTP {}", resp.status()));
            }
        }
    }

    if candidates.is_empty() {
        let search_url = Url::parse_with_params(
            "https://lrclib.net/api/search",
            &[("track_name", query_title), ("artist_name", artist)],
        )
        .map_err(|e| e.to_string())?;
        let resp = client
            .get(search_url)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            if resp.status().as_u16() >= 500 {
                return Err(format!("LRCLIB search HTTP {}", resp.status()));
            }
            return Ok(candidates);
        }
        let records = resp
            .json::<Vec<LrclibRecord>>()
            .await
            .map_err(|e| e.to_string())?;
        for rec in records {
            if rec.instrumental.unwrap_or(false)
                || !duration_matches(duration_secs, rec.duration)
            {
                continue;
            }
            if let Some(synced) = rec.synced_lyrics.as_deref().filter(|s| !s.trim().is_empty()) {
                let (fmt, is_synced) = detect_lyrics_format(synced);
                candidates.push(LyricsCandidate {
                    provider: "lrclib".to_string(),
                    title: rec.track_name.unwrap_or_else(|| title.to_string()),
                    artist: rec.artist_name.unwrap_or_else(|| artist.to_string()),
                    album: rec.album_name,
                    duration_secs: rec.duration,
                    format: fmt.to_string(),
                    synced: is_synced,
                    text: synced.to_string(),
                });
            } else if let Some(plain) =
                rec.plain_lyrics.as_deref().filter(|s| !s.trim().is_empty())
            {
                candidates.push(LyricsCandidate {
                    provider: "lrclib".to_string(),
                    title: rec.track_name.unwrap_or_else(|| title.to_string()),
                    artist: rec.artist_name.unwrap_or_else(|| artist.to_string()),
                    album: rec.album_name,
                    duration_secs: rec.duration,
                    format: "plain".to_string(),
                    synced: false,
                    text: plain.to_string(),
                });
            }
        }
    }

    Ok(candidates)
}

#[derive(Debug, Deserialize)]
struct NeteaseSearchResp {
    result: Option<NeteaseSearchResult>,
}

#[derive(Debug, Deserialize)]
struct NeteaseSearchResult {
    songs: Option<Vec<NeteaseSong>>,
}

#[derive(Debug, Deserialize)]
struct NeteaseSong {
    id: u64,
    name: String,
    duration: Option<u64>,
    artists: Option<Vec<NeteaseArtist>>,
    album: Option<NeteaseAlbum>,
}

#[derive(Debug, Deserialize)]
struct NeteaseArtist {
    name: String,
}

#[derive(Debug, Deserialize)]
struct NeteaseAlbum {
    name: String,
}

#[derive(Debug, Deserialize)]
struct NeteaseLyricResp {
    lrc: Option<NeteaseLyricField>,
    yrc: Option<NeteaseLyricField>,
}

#[derive(Debug, Deserialize)]
struct NeteaseLyricField {
    lyric: Option<String>,
}

async fn query_netease(
    client: &Client,
    title: &str,
    artist: &str,
    duration_secs: f64,
) -> Result<Vec<LyricsCandidate>, String> {
    let (_, base_title) = classify_version_label(title);
    let query = format!(
        "{} {}",
        if base_title.is_empty() {
            title
        } else {
            base_title.as_str()
        },
        artist
    )
    .trim()
    .to_string();

    let search_url = Url::parse_with_params(
        "https://music.163.com/api/search/get/web",
        &[
            ("s", query.as_str()),
            ("type", "1"),
            ("offset", "0"),
            ("limit", "5"),
        ],
    )
    .map_err(|e| e.to_string())?;

    let resp = client
        .post(search_url)
        .header("Referer", "https://music.163.com/")
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Err(format!("NetEase search HTTP {}", resp.status()));
    }

    let parsed = resp
        .json::<NeteaseSearchResp>()
        .await
        .map_err(|e| e.to_string())?;
    let songs = parsed
        .result
        .and_then(|r| r.songs)
        .unwrap_or_default();

    let mut candidates = Vec::new();
    for song in songs.into_iter().take(3) {
        let song_dur_secs = song.duration.map(|ms| (ms as f64) / 1000.0);
        if !duration_matches(duration_secs, song_dur_secs) {
            continue;
        }

        let lyric_url = Url::parse_with_params(
            "https://music.163.com/api/song/lyric",
            &[
                ("id", song.id.to_string()),
                ("lv", "1".to_string()),
                ("kv", "1".to_string()),
                ("yv", "1".to_string()),
            ],
        )
        .map_err(|e| e.to_string())?;

        let lyric_resp = client
            .get(lyric_url)
            .header("Referer", "https://music.163.com/")
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !lyric_resp.status().is_success() {
            continue;
        }

        let Ok(lyric_json) = lyric_resp.json::<NeteaseLyricResp>().await else {
            continue;
        };

        let song_artists = song
            .artists
            .unwrap_or_default()
            .into_iter()
            .map(|a| a.name)
            .collect::<Vec<_>>()
            .join(", ");

        if let Some(yrc_raw) = lyric_json.yrc.and_then(|f| f.lyric) {
            if let Some(elrc) = convert_netease_yrc_to_elrc(&yrc_raw) {
                candidates.push(LyricsCandidate {
                    provider: "netease".to_string(),
                    title: song.name.clone(),
                    artist: if song_artists.is_empty() {
                        artist.to_string()
                    } else {
                        song_artists.clone()
                    },
                    album: song.album.as_ref().map(|a| a.name.clone()),
                    duration_secs: song_dur_secs,
                    format: "elrc".to_string(),
                    synced: true,
                    text: elrc,
                });
                continue;
            }
        }

        if let Some(lrc_raw) = lyric_json
            .lrc
            .and_then(|f| f.lyric)
            .filter(|s| !s.trim().is_empty())
        {
            let (fmt, synced) = detect_lyrics_format(&lrc_raw);
            candidates.push(LyricsCandidate {
                provider: "netease".to_string(),
                title: song.name,
                artist: if song_artists.is_empty() {
                    artist.to_string()
                } else {
                    song_artists
                },
                album: song.album.map(|a| a.name),
                duration_secs: song_dur_secs,
                format: fmt.to_string(),
                synced,
                text: lrc_raw,
            });
        }
    }

    Ok(candidates)
}

async fn query_fandom(
    client: &Client,
    title: &str,
    artist: &str,
) -> Result<Vec<LyricsCandidate>, String> {
    let (_, base_title) = classify_version_label(title);
    let page_title = if base_title.is_empty() {
        title
    } else {
        base_title.as_str()
    };
    let lower_artist = artist.to_lowercase();
    let endpoints: &[&str] = if lower_artist.contains("poppin")
        || lower_artist.contains("roselia")
        || lower_artist.contains("afterglow")
        || lower_artist.contains("pastel")
        || lower_artist.contains("hello, happy")
        || lower_artist.contains("morfonica")
        || lower_artist.contains("mygo")
    {
        &[
            "https://bandori.fandom.com/api.php",
            "https://love-live.fandom.com/api.php",
        ]
    } else {
        &[
            "https://love-live.fandom.com/api.php",
            "https://bandori.fandom.com/api.php",
        ]
    };

    for endpoint in endpoints {
        let url = Url::parse_with_params(
            endpoint,
            &[
                ("action", "query"),
                ("prop", "revisions"),
                ("rvprop", "content"),
                ("rvslots", "main"),
                ("redirects", "1"),
                ("format", "json"),
                ("titles", page_title),
            ],
        )
        .map_err(|e| e.to_string())?;

        let resp = client.get(url).send().await.map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            continue;
        }
        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        if let Some(pages) = val
            .pointer("/query/pages")
            .and_then(|p| p.as_object())
        {
            for (_page_id, page_obj) in pages {
                if page_obj.get("missing").is_some() {
                    continue;
                }
                let content = page_obj
                    .pointer("/revisions/0/slots/main/*")
                    .or_else(|| page_obj.pointer("/revisions/0/*"))
                    .and_then(|v| v.as_str());
                if let Some(wikitext) = content {
                    if let Some(plain) = extract_fandom_lyrics_from_wikitext(wikitext) {
                        return Ok(vec![LyricsCandidate {
                            provider: "fandom".to_string(),
                            title: page_title.to_string(),
                            artist: artist.to_string(),
                            album: None,
                            duration_secs: None,
                            format: "plain".to_string(),
                            synced: false,
                            text: plain,
                        }]);
                    }
                }
            }
        }
    }

    Ok(vec![])
}

async fn query_single_provider(
    client: &Client,
    provider: &str,
    title: &str,
    artist: &str,
    album: &str,
    duration_secs: f64,
) -> Result<Vec<LyricsCandidate>, String> {
    match provider {
        "lrclib" => query_lrclib(client, title, artist, album, duration_secs).await,
        "netease" => query_netease(client, title, artist, duration_secs).await,
        "fandom" => query_fandom(client, title, artist).await,
        _ => Ok(vec![]),
    }
}

/// Selects the best candidate using "prefer synced over plain" across providers,
/// isolating broken providers via `runtime_state`.
pub async fn fetch_from_providers(
    config: &Config,
    runtime_state: &LyricsRuntimeState,
    title: &str,
    artist: &str,
    album: &str,
    duration_secs: f64,
) -> Option<LyricsCandidate> {
    let client = build_http_client(config.lyrics_timeout_ms).ok()?;
    let mut best_plain: Option<LyricsCandidate> = None;

    for provider in &config.lyrics_provider_order {
        if config
            .lyrics_disabled_providers
            .iter()
            .any(|p| p == provider)
            || runtime_state.is_disabled(provider)
        {
            continue;
        }

        match query_single_provider(&client, provider, title, artist, album, duration_secs).await {
            Ok(candidates) => {
                for cand in candidates {
                    if cand.text.trim().is_empty() {
                        continue;
                    }
                    if cand.synced {
                        return Some(cand);
                    }
                    if best_plain.is_none() {
                        best_plain = Some(cand);
                    }
                }
            }
            Err(err) => {
                warn!("Lyrics provider '{}' failed and is disabled for this session: {}", provider, err);
                runtime_state.disable_provider(provider);
            }
        }
    }

    best_plain
}

pub async fn search_candidates_for_track(
    config: &Config,
    runtime_state: &LyricsRuntimeState,
    title: &str,
    artist: &str,
    album: &str,
    duration_secs: f64,
) -> AnyResult<Vec<LyricsCandidate>> {
    if !config.lyrics_network_enabled {
        return Ok(vec![]);
    }
    let client = build_http_client(config.lyrics_timeout_ms)?;
    let mut all = Vec::new();

    for provider in &config.lyrics_provider_order {
        if config
            .lyrics_disabled_providers
            .iter()
            .any(|p| p == provider)
            || runtime_state.is_disabled(provider)
        {
            continue;
        }
        match query_single_provider(&client, provider, title, artist, album, duration_secs).await {
            Ok(mut cands) => {
                cands.retain(|c| !c.text.trim().is_empty());
                all.extend(cands);
            }
            Err(err) => {
                warn!("Lyrics search provider '{}' failed: {}", provider, err);
                runtime_state.disable_provider(provider);
            }
        }
    }

    Ok(all)
}

// ============================================================================
// SQLite LRU Cache Operations
// ============================================================================

#[derive(Debug, FromRow)]
struct LyricsOverrideRow {
    text: String,
    synced: i64,
    format: String,
    content_hash: String,
}

#[derive(Debug, FromRow)]
struct LyricsCacheRow {
    provider: String,
    format: String,
    text: String,
    synced: i64,
    content_hash: String,
    is_user_edited: i64,
}

pub async fn enforce_lyrics_cache_budget(pool: &SqlitePool, max_bytes: u64) -> AnyResult<()> {
    if max_bytes == 0 {
        sqlx::query("DELETE FROM lyrics_cache WHERE is_user_edited = 0")
            .execute(pool)
            .await?;
        sqlx::query("DELETE FROM romaji_cache WHERE is_user_edited = 0")
            .execute(pool)
            .await?;
        sqlx::query("DELETE FROM translation_cache WHERE is_user_edited = 0")
            .execute(pool)
            .await?;
        return Ok(());
    }

    loop {
        let total: i64 = sqlx::query_scalar(
            r#"
            SELECT
              COALESCE((SELECT SUM(byte_size) FROM lyrics_cache WHERE is_user_edited = 0), 0) +
              COALESCE((SELECT SUM(byte_size) FROM romaji_cache WHERE is_user_edited = 0), 0) +
              COALESCE((SELECT SUM(byte_size) FROM translation_cache WHERE is_user_edited = 0), 0)
            "#,
        )
        .fetch_one(pool)
        .await?;

        if (total as u64) <= max_bytes {
            break;
        }

        // Find oldest row across all 3 LRU tables
        let oldest_lyrics: Option<(String, String, i64, String, i64)> = sqlx::query_as(
            "SELECT norm_artist, norm_title, duration_bucket, version, last_accessed_at FROM lyrics_cache WHERE is_user_edited = 0 ORDER BY last_accessed_at ASC LIMIT 1",
        )
        .fetch_optional(pool)
        .await?;

        let oldest_romaji: Option<(String, String, i64)> = sqlx::query_as(
            "SELECT content_hash, romaniser_version, last_accessed_at FROM romaji_cache WHERE is_user_edited = 0 ORDER BY last_accessed_at ASC LIMIT 1",
        )
        .fetch_optional(pool)
        .await?;

        let oldest_trans: Option<(String, String, String, i64)> = sqlx::query_as(
            "SELECT content_hash, target_lang, translator, last_accessed_at FROM translation_cache WHERE is_user_edited = 0 ORDER BY last_accessed_at ASC LIMIT 1",
        )
        .fetch_optional(pool)
        .await?;

        let min_ts = [
            oldest_lyrics.as_ref().map(|r| (0, r.4)),
            oldest_romaji.as_ref().map(|r| (1, r.2)),
            oldest_trans.as_ref().map(|r| (2, r.3)),
        ]
        .into_iter()
        .flatten()
        .min_by_key(|item| item.1);

        match min_ts {
            Some((0, _)) => {
                if let Some((na, nt, db, v, _)) = oldest_lyrics {
                    sqlx::query(
                        "DELETE FROM lyrics_cache WHERE norm_artist = ? AND norm_title = ? AND duration_bucket = ? AND version = ?",
                    )
                    .bind(na)
                    .bind(nt)
                    .bind(db)
                    .bind(v)
                    .execute(pool)
                    .await?;
                }
            }
            Some((1, _)) => {
                if let Some((ch, rv, _)) = oldest_romaji {
                    sqlx::query(
                        "DELETE FROM romaji_cache WHERE content_hash = ? AND romaniser_version = ?",
                    )
                    .bind(ch)
                    .bind(rv)
                    .execute(pool)
                    .await?;
                }
            }
            Some((2, _)) => {
                if let Some((ch, tl, tr, _)) = oldest_trans {
                    sqlx::query(
                        "DELETE FROM translation_cache WHERE content_hash = ? AND target_lang = ? AND translator = ?",
                    )
                    .bind(ch)
                    .bind(tl)
                    .bind(tr)
                    .execute(pool)
                    .await?;
                }
            }
            _ => break,
        }
    }

    Ok(())
}

pub async fn resolve_lyrics_for_track(
    db: &DB,
    config: &Config,
    runtime_state: &LyricsRuntimeState,
    track: &Track,
    allow_network: bool,
) -> AnyResult<Option<ResolvedLyrics>> {
    // 1. User per-track edit override always wins
    if let Some(override_row) = sqlx::query_as::<_, LyricsOverrideRow>(
        "SELECT text, synced, format, content_hash FROM track_lyrics_overrides WHERE track_id = ?",
    )
    .bind(&track.id)
    .fetch_optional(&db.pool)
    .await?
    {
        return Ok(Some(ResolvedLyrics {
            source: "user".to_string(),
            provider: "user".to_string(),
            format: override_row.format,
            text: override_row.text,
            synced: override_row.synced != 0,
            content_hash: override_row.content_hash,
            is_user_edited: true,
            from_cache: true,
        }));
    }

    // 2. Embedded tag or sidecar (.ttml, .elrc, .lrc)
    if let Some(local) = resolve_track_lyrics(track) {
        let (fmt, synced) = detect_lyrics_format(&local.text);
        return Ok(Some(ResolvedLyrics {
            source: local.source.clone(),
            provider: local.source,
            format: fmt.to_string(),
            text: local.text.clone(),
            synced: local.synced || synced,
            content_hash: hash_lyrics_content(&local.text),
            is_user_edited: false,
            from_cache: false,
        }));
    }

    let artist = track.artists.join(", ");
    let norm_artist = normalize_key_part(&artist);
    let norm_title = normalize_key_part(&track.title);
    let bucket = duration_bucket_secs(track.duration as i64);
    let (version, _) = classify_version_label(&track.title);
    let now = now_epoch_secs();

    // 3. SQLite lyrics_cache lookup
    if config.lyrics_cache_lyrics {
        if let Some(cached) = sqlx::query_as::<_, LyricsCacheRow>(
            r#"
            SELECT provider, format, text, synced, content_hash, is_user_edited
            FROM lyrics_cache
            WHERE norm_artist = ? AND norm_title = ? AND duration_bucket = ? AND version = ?
            "#,
        )
        .bind(&norm_artist)
        .bind(&norm_title)
        .bind(bucket)
        .bind(version)
        .fetch_optional(&db.pool)
        .await?
        {
            sqlx::query(
                r#"
                UPDATE lyrics_cache
                SET last_accessed_at = ?
                WHERE norm_artist = ? AND norm_title = ? AND duration_bucket = ? AND version = ?
                "#,
            )
            .bind(now)
            .bind(&norm_artist)
            .bind(&norm_title)
            .bind(bucket)
            .bind(version)
            .execute(&db.pool)
            .await?;

            return Ok(Some(ResolvedLyrics {
                source: "cache".to_string(),
                provider: cached.provider,
                format: cached.format,
                text: cached.text,
                synced: cached.synced != 0,
                content_hash: cached.content_hash,
                is_user_edited: cached.is_user_edited != 0,
                from_cache: true,
            }));
        }
    }

    // 4. Online providers (if permitted)
    if !allow_network || !config.lyrics_network_enabled {
        return Ok(None);
    }

    let Some(candidate) = fetch_from_providers(
        config,
        runtime_state,
        &track.title,
        &artist,
        &track.album,
        track.duration as f64,
    )
    .await
    else {
        return Ok(None);
    };

    if candidate.text.trim().is_empty() {
        return Ok(None);
    }

    let content_hash = hash_lyrics_content(&candidate.text);
    if config.lyrics_cache_lyrics {
        let byte_size = candidate.text.len() as i64;
        sqlx::query(
            r#"
            INSERT INTO lyrics_cache (
              norm_artist, norm_title, duration_bucket, version, provider, format,
              text, synced, content_hash, is_user_edited, byte_size, last_accessed_at, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
            ON CONFLICT(norm_artist, norm_title, duration_bucket, version) DO UPDATE SET
              provider = excluded.provider,
              format = excluded.format,
              text = excluded.text,
              synced = excluded.synced,
              content_hash = excluded.content_hash,
              byte_size = excluded.byte_size,
              last_accessed_at = excluded.last_accessed_at
            WHERE lyrics_cache.is_user_edited = 0
            "#,
        )
        .bind(&norm_artist)
        .bind(&norm_title)
        .bind(bucket)
        .bind(version)
        .bind(&candidate.provider)
        .bind(&candidate.format)
        .bind(&candidate.text)
        .bind(if candidate.synced { 1 } else { 0 })
        .bind(&content_hash)
        .bind(byte_size)
        .bind(now)
        .bind(now)
        .execute(&db.pool)
        .await?;

        enforce_lyrics_cache_budget(&db.pool, (config.lyrics_cache_max_mb as u64) * 1024 * 1024)
            .await?;
    }

    Ok(Some(ResolvedLyrics {
        source: candidate.provider.clone(),
        provider: candidate.provider,
        format: candidate.format,
        text: candidate.text,
        synced: candidate.synced,
        content_hash,
        is_user_edited: false,
        from_cache: false,
    }))
}

pub async fn save_user_lyrics_override(
    db: &DB,
    track_id: &str,
    text: &str,
) -> AnyResult<ResolvedLyrics> {
    let (fmt, synced) = detect_lyrics_format(text);
    let content_hash = hash_lyrics_content(text);
    let now = now_epoch_secs();

    sqlx::query(
        r#"
        INSERT INTO track_lyrics_overrides (track_id, text, synced, format, content_hash, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(track_id) DO UPDATE SET
          text = excluded.text,
          synced = excluded.synced,
          format = excluded.format,
          content_hash = excluded.content_hash,
          updated_at = excluded.updated_at
        "#,
    )
    .bind(track_id)
    .bind(text)
    .bind(if synced { 1 } else { 0 })
    .bind(fmt)
    .bind(&content_hash)
    .bind(now)
    .execute(&db.pool)
    .await?;

    Ok(ResolvedLyrics {
        source: "user".to_string(),
        provider: "user".to_string(),
        format: fmt.to_string(),
        text: text.to_string(),
        synced,
        content_hash,
        is_user_edited: true,
        from_cache: true,
    })
}

// ============================================================================
// Online Japanese Romaji & Translation + Cache
// ============================================================================

#[derive(Debug, FromRow)]
struct RomajiCacheRow {
    lines_json: String,
    is_user_edited: i64,
}

#[derive(Debug, FromRow)]
struct TranslationCacheRow {
    translator: String,
    lines_json: String,
    is_user_edited: i64,
}

pub fn split_romaji_delimiter(raw: &str) -> Vec<String> {
    let bytes = raw.as_bytes();
    let len = bytes.len();
    let mut parts = Vec::new();
    let mut start = 0;
    let mut i = 0;

    while i < len {
        if bytes[i] == b'|' {
            let mut j = i + 1;
            while j < len && (bytes[j] == b' ' || bytes[j] == b'\t') {
                j += 1;
            }
            if j < len && bytes[j] == b'|' {
                j += 1;
                while j < len && (bytes[j] == b' ' || bytes[j] == b'\t') {
                    j += 1;
                }
                if j < len && bytes[j] == b'|' {
                    parts.push(raw[start..i].trim().to_string());
                    start = j + 1;
                    i = start;
                    continue;
                }
            }
        }
        i += 1;
    }
    parts.push(raw[start..].trim().to_string());
    parts
}

pub fn clean_google_romaji(raw: &str) -> String {
    let mut s = raw
        .replace("vu~", "v")
        .replace("Vu~", "V")
        .replace("VU~", "V")
        .replace("n'v", "nv")
        .replace("n'V", "nV");

    while s.contains("! !") {
        s = s.replace("! !", "!!");
    }
    while s.contains("? ?") {
        s = s.replace("? ?", "??");
    }

    let collapsed = s.split_whitespace().collect::<Vec<_>>().join(" ");
    collapsed
        .replace(" ,", ",")
        .replace(" .", ".")
        .replace(" !", "!")
        .replace(" ?", "?")
        .replace(" )", ")")
        .replace("( ", "(")
}

fn extract_google_rm_text(val: &serde_json::Value) -> Option<String> {
    let sentences = val.get(0)?.as_array()?;
    let mut fallback = String::new();

    for seg in sentences {
        let Some(arr) = seg.as_array() else {
            continue;
        };
        if arr.first().is_some_and(serde_json::Value::is_null)
            && let Some(rm) = arr.get(3).and_then(|v| v.as_str())
        {
            return Some(rm.to_string());
        }
        if let Some(rm) = arr
            .get(3)
            .and_then(|v| v.as_str())
            .or_else(|| arr.get(2).and_then(|v| v.as_str()))
        {
            if !fallback.is_empty() {
                fallback.push(' ');
            }
            fallback.push_str(rm);
        } else if let Some(orig) = arr.get(1).and_then(|v| v.as_str()) {
            if !fallback.is_empty() {
                fallback.push(' ');
            }
            fallback.push_str(orig);
        }
    }

    if fallback.is_empty() {
        None
    } else {
        Some(fallback)
    }
}

async fn post_google_gtx_romaji_raw(client: &Client, query: &str) -> Option<String> {
    let resp = client
        .post("https://translate.googleapis.com/translate_a/single?client=gtx&sl=ja&tl=en&dt=rm")
        .form(&[("q", query)])
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let val: serde_json::Value = resp.json().await.ok()?;
    extract_google_rm_text(&val)
}

async fn fetch_google_gtx_romaji(
    client: &Client,
    lines: &[String],
) -> Option<Vec<String>> {
    if lines.is_empty() {
        return Some(vec![]);
    }

    let jp_items: Vec<(usize, String)> = lines
        .iter()
        .enumerate()
        .filter(|(_, line)| has_japanese_script(line))
        .map(|(idx, line)| {
            let clean = line
                .replace("|||", "/")
                .replace(['\r', '\n'], " ")
                .trim()
                .to_string();
            (idx, clean)
        })
        .collect();

    let mut out = vec![String::new(); lines.len()];
    if jp_items.is_empty() {
        return Some(out);
    }

    let mut work: Vec<Vec<(usize, String)>> = jp_items
        .chunks(12)
        .rev()
        .map(|c| c.to_vec())
        .collect();
    let mut any_success = false;

    while let Some(chunk) = work.pop() {
        let joined = chunk
            .iter()
            .map(|(_, s)| s.as_str())
            .collect::<Vec<_>>()
            .join(" ||| ");
        let Some(raw) = post_google_gtx_romaji_raw(client, &joined).await else {
            if chunk.len() > 1 {
                let mid = chunk.len() / 2;
                work.push(chunk[mid..].to_vec());
                work.push(chunk[..mid].to_vec());
            }
            continue;
        };

        if chunk.len() == 1 {
            let cleaned = clean_google_romaji(&raw);
            if !cleaned.is_empty() {
                any_success = true;
                out[chunk[0].0] = cleaned;
            }
            continue;
        }

        let parts = split_romaji_delimiter(&raw);
        if parts.len() == chunk.len() && parts.iter().any(|p| !p.is_empty()) {
            any_success = true;
            for ((idx, _), part) in chunk.iter().zip(parts.iter()) {
                out[*idx] = clean_google_romaji(part);
            }
        } else {
            let mid = chunk.len() / 2;
            work.push(chunk[mid..].to_vec());
            work.push(chunk[..mid].to_vec());
        }
    }

    if any_success { Some(out) } else { None }
}

async fn fetch_custom_romaji(
    client: &Client,
    endpoint: &str,
    lines: &[String],
) -> Option<Vec<String>> {
    #[derive(Serialize)]
    struct Req<'a> {
        lines: &'a [String],
        language: &'static str,
    }
    #[derive(Deserialize)]
    struct Resp {
        lines: Vec<String>,
    }

    let resp = client
        .post(endpoint)
        .json(&Req {
            lines,
            language: "ja",
        })
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let parsed: Resp = resp.json().await.ok()?;
    if parsed.lines.len() == lines.len() {
        Some(parsed.lines)
    } else {
        None
    }
}

pub async fn get_or_fetch_romaji(
    db: &DB,
    config: &Config,
    content_hash: &str,
    lines: &[String],
    allow_network: bool,
) -> AnyResult<Option<RomajiResult>> {
    let now = now_epoch_secs();

    if config.lyrics_cache_romaji {
        if let Some(row) = sqlx::query_as::<_, RomajiCacheRow>(
            "SELECT lines_json, is_user_edited FROM romaji_cache WHERE content_hash = ? AND romaniser_version = ?",
        )
        .bind(content_hash)
        .bind(ROMANISER_VERSION)
        .fetch_optional(&db.pool)
        .await?
        {
            if let Ok(cached_lines) = serde_json::from_str::<Vec<String>>(&row.lines_json) {
                sqlx::query(
                    "UPDATE romaji_cache SET last_accessed_at = ? WHERE content_hash = ? AND romaniser_version = ?",
                )
                .bind(now)
                .bind(content_hash)
                .bind(ROMANISER_VERSION)
                .execute(&db.pool)
                .await?;

                return Ok(Some(RomajiResult {
                    content_hash: content_hash.to_string(),
                    romaniser_version: ROMANISER_VERSION.to_string(),
                    lines: cached_lines,
                    is_user_edited: row.is_user_edited != 0,
                    from_cache: true,
                }));
            }
        }
    }

    if !allow_network || !config.lyrics_network_enabled {
        return Ok(None);
    }

    let client = build_http_client(config.lyrics_timeout_ms.max(8000))?;
    let fetched = if let Some(endpoint) = config
        .romaji_endpoint
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        match fetch_custom_romaji(&client, endpoint, lines).await {
            Some(v) => Some(v),
            None => fetch_google_gtx_romaji(&client, lines).await,
        }
    } else {
        fetch_google_gtx_romaji(&client, lines).await
    };

    let Some(romaji_lines) = fetched else {
        return Ok(None);
    };

    if romaji_lines.iter().all(|s| s.trim().is_empty()) {
        return Ok(None);
    }

    if config.lyrics_cache_romaji {
        let lines_json = serde_json::to_string(&romaji_lines).unwrap_or_else(|_| "[]".into());
        let byte_size = lines_json.len() as i64;
        sqlx::query(
            r#"
            INSERT INTO romaji_cache (
              content_hash, romaniser_version, lines_json, is_user_edited, byte_size, last_accessed_at, created_at
            )
            VALUES (?, ?, ?, 0, ?, ?, ?)
            ON CONFLICT(content_hash, romaniser_version) DO UPDATE SET
              lines_json = excluded.lines_json,
              byte_size = excluded.byte_size,
              last_accessed_at = excluded.last_accessed_at
            WHERE romaji_cache.is_user_edited = 0
            "#,
        )
        .bind(content_hash)
        .bind(ROMANISER_VERSION)
        .bind(&lines_json)
        .bind(byte_size)
        .bind(now)
        .bind(now)
        .execute(&db.pool)
        .await?;

        enforce_lyrics_cache_budget(&db.pool, (config.lyrics_cache_max_mb as u64) * 1024 * 1024)
            .await?;
    }

    Ok(Some(RomajiResult {
        content_hash: content_hash.to_string(),
        romaniser_version: ROMANISER_VERSION.to_string(),
        lines: romaji_lines,
        is_user_edited: false,
        from_cache: false,
    }))
}

pub async fn save_user_romaji(
    db: &DB,
    content_hash: &str,
    lines: &[String],
) -> AnyResult<RomajiResult> {
    let lines_json = serde_json::to_string(lines).unwrap_or_else(|_| "[]".into());
    let byte_size = lines_json.len() as i64;
    let now = now_epoch_secs();

    sqlx::query(
        r#"
        INSERT INTO romaji_cache (
          content_hash, romaniser_version, lines_json, is_user_edited, byte_size, last_accessed_at, created_at
        )
        VALUES (?, ?, ?, 1, ?, ?, ?)
        ON CONFLICT(content_hash, romaniser_version) DO UPDATE SET
          lines_json = excluded.lines_json,
          is_user_edited = 1,
          byte_size = excluded.byte_size,
          last_accessed_at = excluded.last_accessed_at
        "#,
    )
    .bind(content_hash)
    .bind(ROMANISER_VERSION)
    .bind(&lines_json)
    .bind(byte_size)
    .bind(now)
    .bind(now)
    .execute(&db.pool)
    .await?;

    Ok(RomajiResult {
        content_hash: content_hash.to_string(),
        romaniser_version: ROMANISER_VERSION.to_string(),
        lines: lines.to_vec(),
        is_user_edited: true,
        from_cache: true,
    })
}

async fn translate_via_google_api_key(
    client: &Client,
    api_key: &str,
    target_lang: &str,
    lines: &[String],
) -> Option<Vec<String>> {
    #[derive(Serialize)]
    struct Req<'a> {
        q: &'a [String],
        source: &'static str,
        target: &'a str,
        format: &'static str,
    }
    let url = format!(
        "https://translation.googleapis.com/language/translate/v2?key={}",
        api_key
    );
    let resp = client
        .post(url)
        .json(&Req {
            q: lines,
            source: "ja",
            target: target_lang,
            format: "text",
        })
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let val: serde_json::Value = resp.json().await.ok()?;
    let translations = val.pointer("/data/translations")?.as_array()?;
    if translations.len() != lines.len() {
        return None;
    }
    let out = translations
        .iter()
        .map(|item| {
            item.get("translatedText")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string()
        })
        .collect();
    Some(out)
}

async fn translate_via_libre_endpoint(
    client: &Client,
    endpoint: &str,
    target_lang: &str,
    lines: &[String],
) -> Option<Vec<String>> {
    #[derive(Serialize)]
    struct Req<'a> {
        q: String,
        source: &'static str,
        target: &'a str,
        format: &'static str,
    }
    let joined = lines.join("\n");
    let resp = client
        .post(endpoint)
        .json(&Req {
            q: joined,
            source: "ja",
            target: target_lang,
            format: "text",
        })
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let val: serde_json::Value = resp.json().await.ok()?;
    let translated = val.get("translatedText")?.as_str()?;
    let split: Vec<String> = translated
        .replace("\r\n", "\n")
        .split('\n')
        .map(|s| s.to_string())
        .collect();
    if split.len() == lines.len() {
        Some(split)
    } else {
        None
    }
}

async fn post_google_gtx_translate_raw(
    client: &Client,
    target_lang: &str,
    query: &str,
) -> Option<Vec<String>> {
    let url = Url::parse_with_params(
        "https://translate.googleapis.com/translate_a/single",
        &[
            ("client", "gtx"),
            ("sl", "ja"),
            ("tl", target_lang),
            ("dt", "t"),
        ],
    )
    .ok()?;

    let resp = client.post(url).form(&[("q", query)]).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let val: serde_json::Value = resp.json().await.ok()?;
    let sentences = val.get(0)?.as_array()?;
    let mut translated_buf = String::new();
    for seg in sentences {
        if let Some(text) = seg.get(0).and_then(|v| v.as_str()) {
            translated_buf.push_str(text);
        }
    }

    let lines: Vec<String> = translated_buf
        .replace("\r\n", "\n")
        .split('\n')
        .map(|s| s.trim().to_string())
        .collect();
    Some(lines)
}

async fn translate_via_google_gtx(
    client: &Client,
    target_lang: &str,
    lines: &[String],
) -> Option<Vec<String>> {
    if lines.is_empty() {
        return Some(vec![]);
    }

    let jp_items: Vec<(usize, String)> = lines
        .iter()
        .enumerate()
        .filter(|(_, line)| !line.trim().is_empty() && has_japanese_script(line))
        .map(|(idx, line)| (idx, line.replace(['\r', '\n'], " ").trim().to_string()))
        .collect();

    let mut out = vec![String::new(); lines.len()];
    if jp_items.is_empty() {
        return Some(out);
    }

    let mut work: Vec<Vec<(usize, String)>> = jp_items
        .chunks(15)
        .rev()
        .map(|c| c.to_vec())
        .collect();
    let mut any_success = false;

    while let Some(chunk) = work.pop() {
        let joined = chunk
            .iter()
            .map(|(_, s)| s.as_str())
            .collect::<Vec<_>>()
            .join("\n");
        let Some(parts) = post_google_gtx_translate_raw(client, target_lang, &joined).await else {
            if chunk.len() > 1 {
                let mid = chunk.len() / 2;
                work.push(chunk[mid..].to_vec());
                work.push(chunk[..mid].to_vec());
            }
            continue;
        };

        if chunk.len() == 1 {
            let single = parts
                .into_iter()
                .filter(|p| !p.is_empty())
                .collect::<Vec<_>>()
                .join(" ");
            if !single.is_empty() {
                any_success = true;
                out[chunk[0].0] = single;
            }
            continue;
        }

        if parts.len() == chunk.len() {
            any_success = true;
            for ((idx, _), part) in chunk.iter().zip(parts.iter()) {
                out[*idx] = part.clone();
            }
        } else {
            let mid = chunk.len() / 2;
            work.push(chunk[mid..].to_vec());
            work.push(chunk[..mid].to_vec());
        }
    }

    if any_success { Some(out) } else { None }
}

pub async fn get_or_fetch_translation(
    db: &DB,
    config: &Config,
    content_hash: &str,
    original_lines: &[String],
    target_lang_override: Option<&str>,
    allow_network: bool,
) -> AnyResult<Option<TranslationResult>> {
    let target_lang = target_lang_override
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&config.translation_target_lang);

    let active_translator = if config
        .translation_google_api_key
        .as_deref()
        .is_some_and(|k| !k.trim().is_empty())
    {
        "google-v2"
    } else if config
        .translation_custom_endpoint
        .as_deref()
        .is_some_and(|u| !u.trim().is_empty())
    {
        "custom-endpoint"
    } else {
        "google-gtx"
    };

    let now = now_epoch_secs();

    if config.lyrics_cache_translation {
        if let Some(row) = sqlx::query_as::<_, TranslationCacheRow>(
            r#"
            SELECT translator, lines_json, is_user_edited
            FROM translation_cache
            WHERE content_hash = ? AND target_lang = ? AND translator = ?
            "#,
        )
        .bind(content_hash)
        .bind(target_lang)
        .bind(active_translator)
        .fetch_optional(&db.pool)
        .await?
        {
            if let Ok(cached_lines) = serde_json::from_str::<Vec<String>>(&row.lines_json) {
                sqlx::query(
                    r#"
                    UPDATE translation_cache
                    SET last_accessed_at = ?
                    WHERE content_hash = ? AND target_lang = ? AND translator = ?
                    "#,
                )
                .bind(now)
                .bind(content_hash)
                .bind(target_lang)
                .bind(active_translator)
                .execute(&db.pool)
                .await?;

                return Ok(Some(TranslationResult {
                    content_hash: content_hash.to_string(),
                    target_lang: target_lang.to_string(),
                    translator: row.translator,
                    lines: cached_lines,
                    is_user_edited: row.is_user_edited != 0,
                    from_cache: true,
                }));
            }
        }
    }

    if !allow_network || !config.lyrics_network_enabled {
        return Ok(None);
    }

    let client = build_http_client(config.lyrics_timeout_ms.max(8000))?;
    let translated_lines = match active_translator {
        "google-v2" => {
            let key = config.translation_google_api_key.as_deref().unwrap_or("");
            translate_via_google_api_key(&client, key, target_lang, original_lines).await
        }
        "custom-endpoint" => {
            let ep = config.translation_custom_endpoint.as_deref().unwrap_or("");
            translate_via_libre_endpoint(&client, ep, target_lang, original_lines).await
        }
        _ => translate_via_google_gtx(&client, target_lang, original_lines).await,
    };

    let Some(lines) = translated_lines else {
        return Ok(None);
    };
    if lines.iter().all(|s| s.trim().is_empty()) {
        return Ok(None);
    }

    if config.lyrics_cache_translation {
        let lines_json = serde_json::to_string(&lines).unwrap_or_else(|_| "[]".into());
        let byte_size = lines_json.len() as i64;
        sqlx::query(
            r#"
            INSERT INTO translation_cache (
              content_hash, target_lang, translator, lines_json, is_user_edited, byte_size, last_accessed_at, created_at
            )
            VALUES (?, ?, ?, ?, 0, ?, ?, ?)
            ON CONFLICT(content_hash, target_lang, translator) DO UPDATE SET
              lines_json = excluded.lines_json,
              byte_size = excluded.byte_size,
              last_accessed_at = excluded.last_accessed_at
            WHERE translation_cache.is_user_edited = 0
            "#,
        )
        .bind(content_hash)
        .bind(target_lang)
        .bind(active_translator)
        .bind(&lines_json)
        .bind(byte_size)
        .bind(now)
        .bind(now)
        .execute(&db.pool)
        .await?;

        enforce_lyrics_cache_budget(&db.pool, (config.lyrics_cache_max_mb as u64) * 1024 * 1024)
            .await?;
    }

    Ok(Some(TranslationResult {
        content_hash: content_hash.to_string(),
        target_lang: target_lang.to_string(),
        translator: active_translator.to_string(),
        lines,
        is_user_edited: false,
        from_cache: false,
    }))
}

pub async fn get_lyrics_cache_stats(pool: &SqlitePool) -> AnyResult<LyricsCacheStats> {
    let lyrics_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM lyrics_cache")
        .fetch_one(pool)
        .await?;
    let romaji_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM romaji_cache")
        .fetch_one(pool)
        .await?;
    let translation_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM translation_cache")
        .fetch_one(pool)
        .await?;
    let overrides_count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM track_lyrics_overrides")
            .fetch_one(pool)
            .await?;
    let total_bytes: i64 = sqlx::query_scalar(
        r#"
        SELECT
          COALESCE((SELECT SUM(byte_size) FROM lyrics_cache), 0) +
          COALESCE((SELECT SUM(byte_size) FROM romaji_cache), 0) +
          COALESCE((SELECT SUM(byte_size) FROM translation_cache), 0)
        "#,
    )
    .fetch_one(pool)
    .await?;

    Ok(LyricsCacheStats {
        lyrics_count: lyrics_count as u32,
        romaji_count: romaji_count as u32,
        translation_count: translation_count as u32,
        overrides_count: overrides_count as u32,
        total_bytes: total_bytes.max(0) as u64,
    })
}

pub async fn clear_lyrics_cache(pool: &SqlitePool) -> AnyResult<()> {
    sqlx::query("DELETE FROM lyrics_cache WHERE is_user_edited = 0")
        .execute(pool)
        .await?;
    sqlx::query("DELETE FROM romaji_cache WHERE is_user_edited = 0")
        .execute(pool)
        .await?;
    sqlx::query("DELETE FROM translation_cache WHERE is_user_edited = 0")
        .execute(pool)
        .await?;
    Ok(())
}

// ============================================================================
// Metadata Display-Name Romanisation (Tracks / Albums / Artists)
// ============================================================================

pub fn has_japanese_script(text: &str) -> bool {
    text.chars().any(|c| {
        matches!(
            c,
            '\u{3040}'..='\u{309F}'
                | '\u{30A0}'..='\u{30FF}'
                | '\u{4E00}'..='\u{9FFF}'
                | '\u{3400}'..='\u{4DBF}'
                | '\u{FF66}'..='\u{FF9F}'
        )
    })
}

pub fn has_kanji(text: &str) -> bool {
    text.chars()
        .any(|c| matches!(c, '\u{4E00}'..='\u{9FFF}' | '\u{3400}'..='\u{4DBF}' | '\u{3005}'))
}

fn katakana_to_hiragana(c: char) -> char {
    let code = c as u32;
    if (0x30A1..=0x30F6).contains(&code) {
        char::from_u32(code - 0x60).unwrap_or(c)
    } else {
        c
    }
}

fn lookup_digraph(a: char, b: char) -> Option<&'static str> {
    Some(match (a, b) {
        ('き', 'ゃ') => "kya",
        ('き', 'ゅ') => "kyu",
        ('き', 'ょ') => "kyo",
        ('し', 'ゃ') => "sha",
        ('し', 'ゅ') => "shu",
        ('し', 'ょ') => "sho",
        ('し', 'ぇ') => "she",
        ('ち', 'ゃ') => "cha",
        ('ち', 'ゅ') => "chu",
        ('ち', 'ょ') => "cho",
        ('ち', 'ぇ') => "che",
        ('に', 'ゃ') => "nya",
        ('に', 'ゅ') => "nyu",
        ('に', 'ょ') => "nyo",
        ('ひ', 'ゃ') => "hya",
        ('ひ', 'ゅ') => "hyu",
        ('ひ', 'ょ') => "hyo",
        ('み', 'ゃ') => "mya",
        ('み', 'ゅ') => "myu",
        ('み', 'ょ') => "myo",
        ('り', 'ゃ') => "rya",
        ('り', 'ゅ') => "ryu",
        ('り', 'ょ') => "ryo",
        ('ぎ', 'ゃ') => "gya",
        ('ぎ', 'ゅ') => "gyu",
        ('ぎ', 'ょ') => "gyo",
        ('じ', 'ゃ') => "ja",
        ('じ', 'ゅ') => "ju",
        ('じ', 'ょ') => "jo",
        ('じ', 'ぇ') => "je",
        ('び', 'ゃ') => "bya",
        ('び', 'ゅ') => "byu",
        ('び', 'ょ') => "byo",
        ('ぴ', 'ゃ') => "pya",
        ('ぴ', 'ゅ') => "pyu",
        ('ぴ', 'ょ') => "pyo",
        ('ふ', 'ぁ') => "fa",
        ('ふ', 'ぃ') => "fi",
        ('ふ', 'ぇ') => "fe",
        ('ふ', 'ぉ') => "fo",
        ('て', 'ぃ') => "ti",
        ('で', 'ぃ') => "di",
        ('と', 'ぅ') => "tu",
        ('ど', 'ぅ') => "du",
        ('う', 'ぃ') => "wi",
        ('う', 'ぇ') => "we",
        ('う', 'ぉ') => "wo",
        ('ゔ', 'ぁ') => "va",
        ('ゔ', 'ぃ') => "vi",
        ('ゔ', 'ぇ') => "ve",
        ('ゔ', 'ぉ') => "vo",
        _ => return None,
    })
}

fn lookup_monograph(c: char) -> Option<&'static str> {
    Some(match c {
        'あ' | 'ぁ' => "a",
        'い' | 'ぃ' => "i",
        'う' | 'ぅ' => "u",
        'え' | 'ぇ' => "e",
        'お' | 'ぉ' => "o",
        'か' => "ka",
        'き' => "ki",
        'く' => "ku",
        'け' => "ke",
        'こ' => "ko",
        'さ' => "sa",
        'し' => "shi",
        'す' => "su",
        'せ' => "se",
        'そ' => "so",
        'た' => "ta",
        'ち' => "chi",
        'つ' => "tsu",
        'て' => "te",
        'と' => "to",
        'な' => "na",
        'に' => "ni",
        'ぬ' => "nu",
        'ね' => "ne",
        'の' => "no",
        'は' => "ha",
        'ひ' => "hi",
        'ふ' => "fu",
        'へ' => "he",
        'ほ' => "ho",
        'ま' => "ma",
        'み' => "mi",
        'む' => "mu",
        'め' => "me",
        'も' => "mo",
        'や' | 'ゃ' => "ya",
        'ゆ' | 'ゅ' => "yu",
        'よ' | 'ょ' => "yo",
        'ら' => "ra",
        'り' => "ri",
        'る' => "ru",
        'れ' => "re",
        'ろ' => "ro",
        'わ' | 'ゎ' => "wa",
        'ゐ' => "wi",
        'ゑ' => "we",
        'を' => "o",
        'ん' => "n",
        'が' => "ga",
        'ぎ' => "gi",
        'ぐ' => "gu",
        'げ' => "ge",
        'ご' => "go",
        'ざ' => "za",
        'じ' => "ji",
        'ず' => "zu",
        'ぜ' => "ze",
        'ぞ' => "zo",
        'だ' => "da",
        'ぢ' => "ji",
        'づ' => "zu",
        'で' => "de",
        'ど' => "do",
        'ば' => "ba",
        'び' => "bi",
        'ぶ' => "bu",
        'べ' => "be",
        'ぼ' => "bo",
        'ぱ' => "pa",
        'ぴ' => "pi",
        'ぷ' => "pu",
        'ぺ' => "pe",
        'ぽ' => "po",
        'ゔ' => "vu",
        'ゕ' => "ka",
        'ゖ' => "ke",
        _ => return None,
    })
}

pub fn kana_to_romaji(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::new();
    let mut i = 0;

    while i < chars.len() {
        let orig = chars[i];
        let hira = katakana_to_hiragana(orig);

        if hira == 'っ' {
            if let Some(&next_orig) = chars.get(i + 1) {
                let next_hira = katakana_to_hiragana(next_orig);
                let next_syllable = chars
                    .get(i + 2)
                    .and_then(|&c2| lookup_digraph(next_hira, katakana_to_hiragana(c2)))
                    .or_else(|| lookup_monograph(next_hira));
                if let Some(syl) = next_syllable {
                    if syl.starts_with("ch") {
                        out.push('t');
                    } else if let Some(first) = syl.chars().next()
                        && !matches!(first, 'a' | 'i' | 'u' | 'e' | 'o' | 'n')
                    {
                        out.push(first);
                    }
                }
            }
            i += 1;
            continue;
        }

        if orig == 'ー' {
            if let Some(last) = out.chars().last()
                && matches!(last, 'a' | 'i' | 'u' | 'e' | 'o')
            {
                out.push(last);
            }
            i += 1;
            continue;
        }

        if hira == '・' || hira == '　' {
            if !out.ends_with(' ') {
                out.push(' ');
            }
            i += 1;
            continue;
        }

        if let Some(&next_orig) = chars.get(i + 1) {
            let next_hira = katakana_to_hiragana(next_orig);
            if let Some(dig) = lookup_digraph(hira, next_hira) {
                out.push_str(dig);
                i += 2;
                continue;
            }
        }

        if let Some(mono) = lookup_monograph(hira) {
            // Word boundary spacing when transitioning back from Latin/digits? Only keep existing chars
            out.push_str(mono);
        } else {
            out.push(orig);
        }
        i += 1;
    }

    out
}

pub fn format_display_romaji(raw: &str) -> String {
    const PARTICLES: &[&str] = &[
        "no", "ga", "wo", "o", "ni", "wa", "to", "de", "e", "mo", "ya", "ka", "na", "ne", "yo",
        "wa",
    ];
    let collapsed: String = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() {
        return String::new();
    }

    collapsed
        .split(' ')
        .enumerate()
        .map(|(idx, word)| {
            let lower = word.to_ascii_lowercase();
            if idx > 0 && PARTICLES.contains(&lower.as_str()) {
                return lower;
            }
            let mut chars = word.chars();
            match chars.next() {
                None => String::new(),
                Some(first) if first.is_ascii_alphabetic() => {
                    let mut out = String::new();
                    out.push(first.to_ascii_uppercase());
                    out.push_str(chars.as_str());
                    out
                }
                Some(_) => word.to_string(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn offline_kana_display_romaji(text: &str) -> String {
    let trimmed = text.trim();
    if trimmed.is_empty() || !has_japanese_script(trimmed) || has_kanji(trimmed) {
        return String::new();
    }
    let converted = format_display_romaji(&kana_to_romaji(trimmed));
    if converted.eq_ignore_ascii_case(trimmed) {
        String::new()
    } else {
        converted
    }
}

pub async fn enrich_library_metadata_romaji(
    db: &DB,
    config: &Config,
    allow_network: bool,
    max_unique: usize,
) -> AnyResult<MetadataRomajiEnrichResult> {
    let tracks = db.get_all_tracks().await?;
    let mut pending_unique: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    let mut push_if_needed = |orig: &str, existing_romaji: &str| {
        let t = orig.trim();
        if existing_romaji.trim().is_empty() && has_japanese_script(t) && seen.insert(t.to_string())
        {
            pending_unique.push(t.to_string());
        }
    };

    for track in &tracks {
        push_if_needed(&track.title, &track.title_romaji);
        push_if_needed(&track.album, &track.album_romaji);
        push_if_needed(&track.album_artist, &track.album_artist_romaji);
        for (idx, artist) in track.artists.iter().enumerate() {
            let existing = track
                .artists_romaji
                .get(idx)
                .map(String::as_str)
                .unwrap_or("");
            push_if_needed(artist, existing);
        }
    }

    if pending_unique.is_empty() {
        return Ok(MetadataRomajiEnrichResult {
            tracks_updated: 0,
            unique_resolved: 0,
            remaining_pending: 0,
        });
    }

    #[derive(FromRow)]
    struct MetaCacheRow {
        original_text: String,
        romaji_text: String,
    }

    let cached_rows = sqlx::query_as::<_, MetaCacheRow>(
        "SELECT original_text, romaji_text FROM metadata_romaji_cache",
    )
    .fetch_all(&db.pool)
    .await?;

    let mut resolved_map: HashMap<String, String> = HashMap::with_capacity(cached_rows.len());
    for row in cached_rows {
        if !row.romaji_text.trim().is_empty() {
            resolved_map.insert(row.original_text, row.romaji_text);
        }
    }

    let now = now_epoch_secs();
    let mut newly_cached: Vec<(String, String, &'static str)> = Vec::new();
    let cache_misses: Vec<String> = pending_unique
        .into_iter()
        .filter(|item| !resolved_map.contains_key(item))
        .collect();

    let mut remaining_pending = 0usize;

    if allow_network && config.lyrics_network_enabled && !cache_misses.is_empty() && max_unique > 0 {
        let to_fetch_count = cache_misses.len().min(max_unique);
        remaining_pending = cache_misses.len().saturating_sub(to_fetch_count);
        let to_fetch = &cache_misses[..to_fetch_count];
        let client = build_http_client(config.lyrics_timeout_ms.max(8000))?;

        for chunk in to_fetch.chunks(24) {
            let clean_chunk: Vec<String> = chunk
                .iter()
                .map(|s| s.replace(['\r', '\n'], " ").trim().to_string())
                .collect();

            let fetched = if let Some(endpoint) = config
                .romaji_endpoint
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                match fetch_custom_romaji(&client, endpoint, &clean_chunk).await {
                    Some(v) => Some(v),
                    None => fetch_google_gtx_romaji(&client, &clean_chunk).await,
                }
            } else {
                fetch_google_gtx_romaji(&client, &clean_chunk).await
            };

            if let Some(lines) = fetched {
                for (orig, raw_rm) in chunk.iter().zip(lines.iter()) {
                    let formatted = format_display_romaji(raw_rm);
                    if !formatted.is_empty()
                        && !formatted.eq_ignore_ascii_case(orig)
                        && !has_japanese_script(&formatted)
                    {
                        resolved_map.insert(orig.clone(), formatted.clone());
                        newly_cached.push((orig.clone(), formatted, "online"));
                    } else if !has_kanji(orig) {
                        let local = offline_kana_display_romaji(orig);
                        if !local.is_empty() {
                            resolved_map.insert(orig.clone(), local.clone());
                            newly_cached.push((orig.clone(), local, "kana_local"));
                        }
                    }
                }
            } else {
                for orig in chunk {
                    if !has_kanji(orig) {
                        let local = offline_kana_display_romaji(orig);
                        if !local.is_empty() {
                            resolved_map.insert(orig.clone(), local.clone());
                            newly_cached.push((orig.clone(), local, "kana_local"));
                        }
                    }
                }
            }
        }
    } else {
        for item in &cache_misses {
            let local = offline_kana_display_romaji(item);
            if !local.is_empty() {
                resolved_map.insert(item.clone(), local.clone());
                newly_cached.push((item.clone(), local, "kana_local"));
            } else if has_kanji(item) {
                remaining_pending += 1;
            }
        }
    }

    if !newly_cached.is_empty() {
        let mut tx = db.pool.begin().await?;
        for (orig, romaji, source) in &newly_cached {
            sqlx::query(
                r#"
                INSERT INTO metadata_romaji_cache (original_text, romaji_text, source, updated_at)
                VALUES (?1, ?2, ?3, ?4)
                ON CONFLICT(original_text) DO UPDATE SET
                  romaji_text = excluded.romaji_text,
                  source = excluded.source,
                  updated_at = excluded.updated_at
                "#,
            )
            .bind(orig)
            .bind(romaji)
            .bind(source)
            .bind(now)
            .execute(&mut *tx)
            .await?;
        }
        tx.commit().await?;
    }

    let mut updates: Vec<(String, String, String, String, Vec<String>)> = Vec::new();
    for track in &tracks {
        let next_title = if track.title_romaji.trim().is_empty() {
            resolved_map
                .get(track.title.trim())
                .cloned()
                .unwrap_or_default()
        } else {
            track.title_romaji.clone()
        };
        let next_album = if track.album_romaji.trim().is_empty() {
            resolved_map
                .get(track.album.trim())
                .cloned()
                .unwrap_or_default()
        } else {
            track.album_romaji.clone()
        };
        let next_album_artist = if track.album_artist_romaji.trim().is_empty() {
            resolved_map
                .get(track.album_artist.trim())
                .cloned()
                .unwrap_or_default()
        } else {
            track.album_artist_romaji.clone()
        };
        let next_artists: Vec<String> = track
            .artists
            .iter()
            .enumerate()
            .map(|(idx, artist)| {
                let existing = track
                    .artists_romaji
                    .get(idx)
                    .map(|s| s.trim().to_string())
                    .unwrap_or_default();
                if !existing.is_empty() {
                    existing
                } else {
                    resolved_map
                        .get(artist.trim())
                        .cloned()
                        .unwrap_or_default()
                }
            })
            .collect();

        if next_title != track.title_romaji
            || next_album != track.album_romaji
            || next_album_artist != track.album_artist_romaji
            || next_artists != track.artists_romaji
        {
            updates.push((
                track.id.clone(),
                next_title,
                next_album,
                next_album_artist,
                next_artists,
            ));
        }
    }

    let tracks_updated = updates.len() as u32;
    if !updates.is_empty() {
        let mut tx = db.pool.begin().await?;
        for (id, title_romaji, album_romaji, album_artist_romaji, artists_romaji) in updates {
            sqlx::query(
                r#"
                UPDATE tracks SET
                  title_romaji = ?1,
                  album_romaji = ?2,
                  album_artist_romaji = ?3,
                  artists_romaji = ?4
                WHERE id = ?5
                "#,
            )
            .bind(&title_romaji)
            .bind(&album_romaji)
            .bind(&album_artist_romaji)
            .bind(serde_json::json!(&artists_romaji))
            .bind(&id)
            .execute(&mut *tx)
            .await?;
        }
        tx.commit().await?;
    }

    Ok(MetadataRomajiEnrichResult {
        tracks_updated,
        unique_resolved: newly_cached.len() as u32,
        remaining_pending: remaining_pending as u32,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::SqlitePoolOptions;

    async fn setup_test_db() -> DB {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("src/migrations").run(&pool).await.unwrap();
        DB { pool }
    }

    #[test]
    fn duration_filter_rejects_over_3_seconds_delta() {
        assert!(duration_matches(259.0, Some(261.5)));
        assert!(duration_matches(259.0, Some(256.0)));
        assert!(!duration_matches(259.0, Some(263.0)));
        assert!(!duration_matches(259.0, Some(254.0)));
    }

    #[test]
    fn converts_netease_yrc_word_timings_to_elrc() {
        let yrc = "[12000,3000](12000,500,0)Todo(12500,700,0)kete\n[15000,2000](15000,1000,0)setsunasa";
        let elrc = convert_netease_yrc_to_elrc(yrc).unwrap();
        assert!(elrc.contains("[00:12.00]<00:12.00>Todo<00:12.50>kete"));
        assert!(elrc.contains("[00:15.00]<00:15.00>setsunasa"));
    }

    #[test]
    fn extracts_fandom_wikitext_lyrics_safely() {
        let wiki = r#"
==Lyrics==
<tabber>
Kanji=
{{Infobox}}
届けて 切なさには
名前を つけようか
Snow halation
|-|Romaji=
Todokete setsunasa ni wa
</tabber>
[[Category:Songs]]
"#;
        let extracted = extract_fandom_lyrics_from_wikitext(wiki).unwrap();
        assert_eq!(
            extracted,
            "届けて 切なさには\n名前を つけようか\nSnow halation"
        );
    }

    #[test]
    fn hash_matches_js_fnv1a_utf16() {
        // Ensures deterministic cross-runtime content hashing
        let h1 = hash_lyrics_content("Line A\r\nLine B");
        let h2 = hash_lyrics_content("Line A\nLine B\n");
        assert_eq!(h1, h2);
        assert_eq!(h1.len(), 16);
    }

    #[tokio::test]
    async fn lru_eviction_removes_oldest_and_preserves_user_edits() {
        let db = setup_test_db().await;
        // Insert 2 cached entries and 1 user-edited entry
        sqlx::query(
            r#"
            INSERT INTO lyrics_cache (norm_artist, norm_title, duration_bucket, version, provider, format, text, synced, content_hash, is_user_edited, byte_size, last_accessed_at, created_at)
            VALUES
              ('a', 'old', 120, 'full', 'lrclib', 'lrc', '1234567890', 1, 'h1', 0, 100, 10, 10),
              ('a', 'new', 120, 'full', 'lrclib', 'lrc', '1234567890', 1, 'h2', 0, 100, 50, 50),
              ('a', 'edited', 120, 'full', 'user', 'lrc', '1234567890', 1, 'h3', 1, 100, 1, 1)
            "#,
        )
        .execute(&db.pool)
        .await
        .unwrap();

        enforce_lyrics_cache_budget(&db.pool, 100).await.unwrap();

        let remaining: Vec<String> =
            sqlx::query_scalar("SELECT norm_title FROM lyrics_cache ORDER BY norm_title")
                .fetch_all(&db.pool)
                .await
                .unwrap();
        assert_eq!(remaining, vec!["edited".to_string(), "new".to_string()]);
    }

    #[tokio::test]
    async fn user_override_survives_lookup_and_offline_cache_works() {
        let db = setup_test_db().await;
        let config = Config::default();
        let runtime = LyricsRuntimeState::default();

        let track = Track {
            id: "track-42".into(),
            path: "C:/nonexistent/snow.flac".into(),
            title: "Snow halation".into(),
            album: "Snow halation".into(),
            album_artist: "μ's".into(),
            artists: vec!["μ's".into()],
            genres: vec![],
            year: Some(2010),
            duration: 259,
            track_no: Some(1),
            track_of: Some(2),
            disk_no: Some(1),
            disk_of: Some(1),
            is_compilation: false,
            sample_rate: None,
            bit_depth: None,
            bitrate: None,
            format_label: String::new(),
            is_lossless: true,
            is_hires: false,
            isrc: None,
            lyrics: None,
            title_romaji: String::new(),
            album_romaji: String::new(),
            album_artist_romaji: String::new(),
            artists_romaji: vec![],
        };

        // Pre-populate lyrics_cache and read offline
        let norm_artist = normalize_key_part("μ's");
        let norm_title = normalize_key_part("Snow halation");
        let bucket = duration_bucket_secs(259);
        sqlx::query(
            r#"
            INSERT INTO lyrics_cache (norm_artist, norm_title, duration_bucket, version, provider, format, text, synced, content_hash, is_user_edited, byte_size, last_accessed_at, created_at)
            VALUES (?, ?, ?, 'full', 'lrclib', 'lrc', '[00:10.00]Cached line', 1, 'abc123', 0, 22, 100, 100)
            "#,
        )
        .bind(&norm_artist)
        .bind(&norm_title)
        .bind(bucket)
        .execute(&db.pool)
        .await
        .unwrap();

        let offline = resolve_lyrics_for_track(&db, &config, &runtime, &track, false)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(offline.provider, "lrclib");
        assert!(offline.from_cache);
        assert_eq!(offline.text, "[00:10.00]Cached line");

        // User edit wins over cache
        save_user_lyrics_override(&db, &track.id, "[00:10.00]User fixed")
            .await
            .unwrap();
        let after_edit = resolve_lyrics_for_track(&db, &config, &runtime, &track, false)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(after_edit.source, "user");
        assert!(after_edit.is_user_edited);
        assert_eq!(after_edit.text, "[00:10.00]User fixed");
    }

    #[test]
    fn circuit_breaker_disables_only_failed_provider() {
        let state = LyricsRuntimeState::default();
        assert!(!state.is_disabled("lrclib"));
        assert!(!state.is_disabled("netease"));

        state.disable_provider("netease");
        assert!(!state.is_disabled("lrclib"));
        assert!(state.is_disabled("netease"));
        assert_eq!(state.list_disabled(), vec!["netease".to_string()]);

        state.reset();
        assert!(!state.is_disabled("netease"));
    }

    #[test]
    fn kana_romaniser_and_formatter_handle_jp_metadata() {
        assert!(has_japanese_script("同じ星が見たい"));
        assert!(has_kanji("同じ星が見たい"));
        assert!(!has_kanji("スノハレ"));
        assert_eq!(
            offline_kana_display_romaji("すのはれ"),
            "Sunohare"
        );
        assert_eq!(
            format_display_romaji("onaji hoshi ga mitai"),
            "Onaji Hoshi ga Mitai"
        );
        // Kanji strings defer to online lookup
        assert_eq!(offline_kana_display_romaji("同じ星が見たい"), "");
    }

    #[tokio::test]
    async fn enrich_metadata_romaji_uses_cache_and_updates_fts5() {
        let db = setup_test_db().await;
        let config = Config::default();

        let jp_track = Track {
            id: "jp-1".into(),
            path: "C:/nonexistent/onaji.flac".into(),
            title: "同じ星が見たい".into(),
            album: "同じ星が見たい".into(),
            album_artist: "リリー・ホワイト".into(),
            artists: vec!["リリー・ホワイト".into()],
            genres: vec![],
            year: Some(2014),
            duration: 267,
            track_no: None,
            track_of: None,
            disk_no: None,
            disk_of: None,
            is_compilation: false,
            sample_rate: None,
            bit_depth: None,
            bitrate: None,
            format_label: "FLAC".into(),
            is_lossless: true,
            is_hires: false,
            isrc: None,
            lyrics: None,
            title_romaji: String::new(),
            album_romaji: String::new(),
            album_artist_romaji: String::new(),
            artists_romaji: vec![],
        };
        db.insert_tracks(vec![jp_track]).await.unwrap();

        sqlx::query(
            "INSERT INTO metadata_romaji_cache (original_text, romaji_text, source, updated_at) VALUES (?1, ?2, 'manual', 100)",
        )
        .bind("同じ星が見たい")
        .bind("Onaji Hoshi ga Mitai")
        .execute(&db.pool)
        .await
        .unwrap();

        let summary = enrich_library_metadata_romaji(&db, &config, false, 100)
            .await
            .unwrap();
        assert_eq!(summary.tracks_updated, 1);
        assert_eq!(summary.remaining_pending, 0);

        let updated = db.get_track("jp-1").await.unwrap().unwrap();
        assert_eq!(updated.title_romaji, "Onaji Hoshi ga Mitai");
        assert_eq!(updated.album_romaji, "Onaji Hoshi ga Mitai");
        assert_eq!(updated.album_artist_romaji, "Ririi Howaito");
        assert_eq!(updated.artists_romaji, vec!["Ririi Howaito".to_string()]);

        // Dual-script search via FTS5 matches both original kanji and romaji
        assert_eq!(db.search_tracks("同じ星", 10).await.unwrap().len(), 1);
        assert_eq!(db.search_tracks("Onaji Hoshi", 10).await.unwrap().len(), 1);
        assert_eq!(db.search_tracks("Ririi", 10).await.unwrap().len(), 1);
    }

    #[test]
    fn splits_and_cleans_google_romaji_delimiters() {
        let raw = "Ji kizu mushoku | | | inochi ni kirawa rete iru | | | hitori n bo en'vu~ī | | | Rabu raibu! Sanshain! !";
        let parts = split_romaji_delimiter(raw);
        assert_eq!(parts.len(), 4);
        assert_eq!(clean_google_romaji(&parts[0]), "Ji kizu mushoku");
        assert_eq!(clean_google_romaji(&parts[1]), "inochi ni kirawa rete iru");
        assert_eq!(clean_google_romaji(&parts[2]), "hitori n bo envī");
        assert_eq!(clean_google_romaji(&parts[3]), "Rabu raibu! Sanshain!!");

        assert_eq!(split_romaji_delimiter("A|||B | | | C"), vec!["A", "B", "C"]);
    }
}
