use lofty::config::ParseOptions;
use lofty::file::{AudioFile, FileType, TaggedFileExt};
use lofty::probe::Probe;
use lofty::tag::{Accessor, ItemKey};
use log::warn;
use rayon::iter::IntoParallelRefIterator;
use rayon::iter::ParallelIterator;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use std::path::{Path, PathBuf};
use ts_rs::TS;
use uuid::Uuid;

use crate::libs::database::SUPPORTED_TRACKS_EXTENSIONS;
use crate::libs::error::{AnyResult, MuseeksError};
use crate::libs::utils::is_file_valid;

/**
 * Track
 * represent a single track, id and path should be unique
 */
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, FromRow, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct Track {
    pub id: String,
    pub path: String, // must be unique, ideally, a PathBuf
    pub title: String,
    pub album: String,
    pub album_artist: String,
    #[sqlx(json)]
    pub artists: Vec<String>, // JSON
    #[sqlx(json)]
    pub genres: Vec<String>, // JSON
    pub year: Option<u16>,
    pub duration: u32,
    pub track_no: Option<u32>,
    pub track_of: Option<u32>,
    pub disk_no: Option<u32>,
    pub disk_of: Option<u32>,
    pub is_compilation: bool,
    pub sample_rate: Option<u32>,
    pub bit_depth: Option<u8>,
    pub bitrate: Option<u32>,
    pub format_label: String,
    pub is_lossless: bool,
    pub is_hires: bool,
    pub isrc: Option<String>,
    pub lyrics: Option<String>,
    pub title_romaji: String,
    pub album_romaji: String,
    pub album_artist_romaji: String,
    #[sqlx(json)]
    pub artists_romaji: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct TrackLyrics {
    pub source: String,
    pub text: String,
    pub synced: bool,
}

/**
 * Represents a group of tracks, grouped by "something", lib artist name, or
 * album name
 */
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct TrackGroup {
    pub label: String,
    pub genres: Vec<String>,
    pub duration: u32,
    pub year: Option<u16>,
    pub tracks: Vec<Track>,
}

pub fn codec_info(
    file_type: FileType,
    path: &Path,
    bit_depth: Option<u8>,
) -> (String, bool) {
    match file_type {
        FileType::Flac => ("FLAC".to_string(), true),
        FileType::Wav => ("WAV".to_string(), true),
        FileType::Aiff => ("AIFF".to_string(), true),
        FileType::Ape => ("APE".to_string(), true),
        FileType::Mpeg => ("MP3".to_string(), false),
        FileType::Opus => ("OPUS".to_string(), false),
        FileType::Vorbis => ("OGG".to_string(), false),
        FileType::Aac => ("AAC".to_string(), false),
        FileType::Mp4 => {
            let is_alac_ext = path
                .extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("alac"));
            if is_alac_ext || bit_depth.is_some() {
                ("ALAC".to_string(), true)
            } else {
                ("AAC".to_string(), false)
            }
        }
        _ => {
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.to_ascii_uppercase())
                .filter(|e| !e.is_empty())
                .unwrap_or_else(|| "AUDIO".to_string());
            let lossless = matches!(
                ext.as_str(),
                "FLAC" | "ALAC" | "WAV" | "AIFF" | "AIF" | "APE"
            );
            (ext, lossless)
        }
    }
}

pub fn compute_is_hires(
    is_lossless: bool,
    bit_depth: Option<u8>,
    sample_rate: Option<u32>,
) -> bool {
    is_lossless && (bit_depth.unwrap_or(0) > 16 || sample_rate.unwrap_or(0) > 48_000)
}

pub fn build_format_label(
    codec: &str,
    is_lossless: bool,
    bit_depth: Option<u8>,
    sample_rate: Option<u32>,
    bitrate: Option<u32>,
) -> String {
    let mut parts: Vec<String> = Vec::new();
    if is_lossless {
        if let Some(bd) = bit_depth {
            parts.push(format!("{bd}-bit"));
        }
        if let Some(sr) = sample_rate {
            parts.push(format!("{:.1} kHz", f64::from(sr) / 1000.0));
        }
        if parts.is_empty() {
            codec.to_string()
        } else {
            format!("{codec} · {}", parts.join(" / "))
        }
    } else if let Some(br) = bitrate {
        format!("{codec} · {br} kbps")
    } else {
        codec.to_string()
    }
}

/**
 * Generate a Track struct from a Path, or nothing if it is not a valid audio
 * file
 */
pub fn get_track_from_file(path: &PathBuf) -> AnyResult<Track> {
    match Probe::open(path)
        .and_then(|p| p.options(ParseOptions::new().read_cover_art(false)).read())
    {
        Ok(tagged_file) => {
            let tag = tagged_file.primary_tag().ok_or_else(|| {
                warn!("No tags found for file {:?}", path);
                MuseeksError::ID3NoTags(path.clone())
            })?;

            // Lots of tags are missing eaither TrackArtist or AlbumArtist, so instead
            // of being correct, we'll swap them if needed.
            // IMPROVE ME: Is there a more idiomatic way of doing the following?
            let mut artists: Vec<String> = tag
                .get_strings(ItemKey::TrackArtist)
                .map(ToString::to_string)
                .filter(|s| !s.is_empty())
                .collect();

            if artists.is_empty() {
                artists = tag
                    .get_strings(ItemKey::AlbumArtist)
                    .map(ToString::to_string)
                    .filter(|s| !s.is_empty())
                    .collect();
            }

            if artists.is_empty() {
                artists = vec!["Unknown Artist".into()];
            }

            // Try AlbumArtist, fallback to first artist, then to "Unknown Artist"
            let album_artist = tag
                .get_string(ItemKey::AlbumArtist)
                .map(ToString::to_string)
                .or_else(|| artists.first().cloned())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "Unknown Artist".to_string());

            let id = get_track_id_for_path(path)?;

            let is_compilation = tag
                .get_string(ItemKey::FlagCompilation)
                .is_some_and(|v| v == "1" || v.eq_ignore_ascii_case("true"));

            let props = tagged_file.properties();
            let sample_rate = props.sample_rate().filter(|&v| v > 0);
            let bit_depth = props.bit_depth().filter(|&v| v > 0);
            let bitrate = props.audio_bitrate().filter(|&v| v > 0);
            let (codec, is_lossless) = codec_info(tagged_file.file_type(), path, bit_depth);
            let is_hires = compute_is_hires(is_lossless, bit_depth, sample_rate);
            let format_label =
                build_format_label(&codec, is_lossless, bit_depth, sample_rate, bitrate);
            let isrc = tag
                .get_string(ItemKey::Isrc)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(ToString::to_string);
            let lyrics = tag
                .get_string(ItemKey::Lyrics)
                .filter(|s| !s.trim().is_empty())
                .map(ToString::to_string);

            let title_str = tag
                .get_string(ItemKey::TrackTitle)
                .filter(|s| !s.is_empty())
                .map(ToString::to_string)
                .unwrap_or_else(|| {
                    path.file_name()
                        .and_then(|f| f.to_str())
                        .unwrap_or("Unknown")
                        .to_string()
                });
            let album_str = tag
                .get_string(ItemKey::AlbumTitle)
                .filter(|s| !s.is_empty())
                .map(ToString::to_string)
                .unwrap_or_else(|| "Unknown".to_string());

            let title_romaji = crate::libs::lyrics::offline_kana_display_romaji(&title_str);
            let album_romaji = crate::libs::lyrics::offline_kana_display_romaji(&album_str);
            let album_artist_romaji =
                crate::libs::lyrics::offline_kana_display_romaji(&album_artist);
            let artists_romaji = artists
                .iter()
                .map(|a| crate::libs::lyrics::offline_kana_display_romaji(a))
                .collect::<Vec<_>>();

            Ok(Track {
                id,
                path: path.to_string_lossy().into_owned(),
                title: title_str,
                album: album_str,
                album_artist,
                artists,
                genres: tag
                    .get_strings(ItemKey::Genre)
                    .map(ToString::to_string)
                    .filter(|s| !s.is_empty())
                    .collect(),
                year: tag.date().map(|d| d.year),
                duration: u32::try_from(props.duration().as_secs()).unwrap_or(0),
                track_no: tag.track(),
                track_of: tag.track_total(),
                disk_no: tag.disk(),
                disk_of: tag.disk_total(),
                is_compilation,
                sample_rate,
                bit_depth,
                bitrate,
                format_label,
                is_lossless,
                is_hires,
                isrc,
                lyrics,
                title_romaji,
                album_romaji,
                album_artist_romaji,
                artists_romaji,
            })
        }
        Err(err) => {
            warn!("Failed to get ID3 tags: \"{}\". File {:?}", err, path);
            Err(MuseeksError::Lofty(err))
        }
    }
}

/**
 * Generate an ID for a track based on its location.
 *
 * We leverage UUID v3 on tracks paths to easily retrieve tracks by path.
 * This is not great and ideally we should use a DB view instead. One day.
 */
pub fn get_track_id_for_path(path: &PathBuf) -> AnyResult<String> {
    match std::fs::canonicalize(path) {
        Ok(canonicalized_path) => Ok(Uuid::new_v3(
            &Uuid::NAMESPACE_OID,
            canonicalized_path.to_string_lossy().as_bytes(),
        )
        .to_string()),
        Err(err) => {
            warn!(r#"ID could not be generated for path {:?}: {}"#, path, err);
            Err(MuseeksError::IDGeneration(path.clone()))
        }
    }
}

/**
 * Given a list of files, return a potential list of tracks
 */
pub fn get_tracks_from_paths(mut files: Vec<PathBuf>) -> Vec<AnyResult<Track>> {
    files.retain(|path| is_file_valid(path, &SUPPORTED_TRACKS_EXTENSIONS));

    // Build a list of tracks, without importing them to the library
    files
        .par_iter()
        .map(get_track_from_file)
        .collect::<Vec<_>>()
}

/**
 * Returns true if the text contains at least one synced LRC timestamp like [00:12.34].
 */
pub fn is_synced_lrc(text: &str) -> bool {
    text.lines().any(|line| {
        let trimmed = line.trim_start();
        let Some(rest) = trimmed.strip_prefix('[') else {
            return false;
        };
        let Some((tag, _)) = rest.split_once(']') else {
            return false;
        };
        let Some((mins, secs_part)) = tag.split_once(':') else {
            return false;
        };
        !mins.is_empty()
            && mins.chars().all(|c| c.is_ascii_digit())
            && secs_part.len() >= 2
            && secs_part.as_bytes()[0].is_ascii_digit()
            && secs_part.as_bytes()[1].is_ascii_digit()
    })
}

/**
 * Reads a UTF-8 sidecar file with the given extension beside `track_path`, if present and non-empty.
 */
pub fn read_sidecar_file(track_path: &Path, ext: &str) -> Option<String> {
    let sidecar_path = track_path.with_extension(ext);
    let raw = std::fs::read_to_string(sidecar_path).ok()?;
    let cleaned = raw.trim_start_matches('\u{feff}');
    if cleaned.trim().is_empty() {
        None
    } else {
        Some(cleaned.to_string())
    }
}

/**
 * Reads a UTF-8 sidecar `<track>.lrc` file beside `track_path`, if present and non-empty.
 */
pub fn read_sidecar_lrc(track_path: &Path) -> Option<String> {
    read_sidecar_file(track_path, "lrc")
}

/**
 * Resolves lyrics for a track: embedded tag first, then sidecars in order
 * `<track>.ttml`, `<track>.elrc`, `<track>.lrc`.
 */
pub fn resolve_track_lyrics(track: &Track) -> Option<TrackLyrics> {
    if let Some(embedded) = track.lyrics.as_deref().filter(|s| !s.trim().is_empty()) {
        let is_ttml = embedded.contains("<tt") && embedded.contains("begin=");
        return Some(TrackLyrics {
            source: "embedded".to_string(),
            text: embedded.to_string(),
            synced: is_ttml || is_synced_lrc(embedded),
        });
    }

    let path = Path::new(&track.path);

    if let Some(ttml) = read_sidecar_file(path, "ttml") {
        let synced = ttml.contains("<p") && ttml.contains("begin=");
        return Some(TrackLyrics {
            source: "ttml".to_string(),
            text: ttml,
            synced,
        });
    }

    if let Some(elrc) = read_sidecar_file(path, "elrc") {
        let synced = is_synced_lrc(&elrc);
        return Some(TrackLyrics {
            source: "elrc".to_string(),
            text: elrc,
            synced,
        });
    }

    if let Some(sidecar) = read_sidecar_lrc(path) {
        let synced = is_synced_lrc(&sidecar);
        return Some(TrackLyrics {
            source: "lrc".to_string(),
            text: sidecar,
            synced,
        });
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_lossless_and_lossy_labels_without_zeros() {
        assert_eq!(
            build_format_label("FLAC", true, Some(24), Some(48_000), None),
            "FLAC · 24-bit / 48.0 kHz"
        );
        assert_eq!(
            build_format_label("FLAC", true, None, Some(44_100), None),
            "FLAC · 44.1 kHz"
        );
        assert_eq!(
            build_format_label("MP3", false, None, Some(44_100), Some(320)),
            "MP3 · 320 kbps"
        );
        assert_eq!(
            build_format_label("OGG", false, None, None, None),
            "OGG"
        );
    }

    #[test]
    fn computes_hires_flag_from_lossless_bit_depth_or_sample_rate() {
        assert!(!compute_is_hires(true, Some(16), Some(44_100)));
        assert!(!compute_is_hires(true, Some(16), Some(48_000)));
        assert!(compute_is_hires(true, Some(24), Some(48_000)));
        assert!(compute_is_hires(true, Some(16), Some(96_000)));
        assert!(!compute_is_hires(false, Some(24), Some(96_000)));
    }

    #[test]
    fn detects_synced_lrc_timestamps() {
        assert!(is_synced_lrc("[00:12.40] Kaze ga fui te"));
        assert!(is_synced_lrc("[ar:Liella!]\n[01:05.2] Chorus"));
        assert!(!is_synced_lrc("Plain unsynced lyrics\nSecond line"));
    }

    #[test]
    fn resolves_embedded_then_sidecar_lrc_lyrics() {
        let dir = std::env::temp_dir().join("vibe_off_lyrics_test");
        std::fs::create_dir_all(&dir).unwrap();
        let audio_path = dir.join("song.flac");
        let lrc_path = dir.join("song.lrc");
        std::fs::write(&lrc_path, "\u{feff}[00:05.00] Sidecar line").unwrap();

        let track_sidecar_only = Track {
            id: "l1".into(),
            path: audio_path.to_string_lossy().into_owned(),
            title: "Song".into(),
            album: "Album".into(),
            album_artist: "Artist".into(),
            artists: vec!["Artist".into()],
            genres: vec![],
            year: None,
            duration: 120,
            track_no: None,
            track_of: None,
            disk_no: None,
            disk_of: None,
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

        let resolved_sidecar = resolve_track_lyrics(&track_sidecar_only).unwrap();
        assert_eq!(resolved_sidecar.source, "lrc");
        assert!(resolved_sidecar.synced);
        assert_eq!(resolved_sidecar.text, "[00:05.00] Sidecar line");

        let mut track_with_embedded = track_sidecar_only.clone();
        track_with_embedded.lyrics = Some("Embedded plain text".into());
        let resolved_embedded = resolve_track_lyrics(&track_with_embedded).unwrap();
        assert_eq!(resolved_embedded.source, "embedded");
        assert!(!resolved_embedded.synced);
        assert_eq!(resolved_embedded.text, "Embedded plain text");

        // .elrc takes precedence over .lrc, and .ttml takes precedence over .elrc
        let elrc_path = dir.join("song.elrc");
        std::fs::write(&elrc_path, "[00:05.00]<00:05.00>Word <00:05.50>sync").unwrap();
        let resolved_elrc = resolve_track_lyrics(&track_sidecar_only).unwrap();
        assert_eq!(resolved_elrc.source, "elrc");
        assert!(resolved_elrc.synced);

        let ttml_path = dir.join("song.ttml");
        std::fs::write(&ttml_path, "<tt><body><div><p begin=\"5s\" end=\"8s\">Line</p></div></body></tt>").unwrap();
        let resolved_ttml = resolve_track_lyrics(&track_sidecar_only).unwrap();
        assert_eq!(resolved_ttml.source, "ttml");
        assert!(resolved_ttml.synced);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
