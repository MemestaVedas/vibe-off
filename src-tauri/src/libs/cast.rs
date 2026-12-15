use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqliteConnection};
use ts_rs::TS;

use crate::libs::database::DB;
use crate::libs::error::AnyResult;
use crate::libs::track::Track;

const DARK_SURFACE_RGB: (u8, u8, u8) = (0x12, 0x12, 0x16);
const LIGHT_SURFACE_RGB: (u8, u8, u8) = (0xFA, 0xF9, 0xFC);
const DURATION_TOLERANCE_MS: i64 = 2500;

const ARTIST_SPLIT_EXCEPTIONS: &[&str] = &[
    "μ's",
    "µ's",
    "A-RISE",
    "25時、ナイトコードで。",
    "Ho-kago Tea Time",
    "放課後ティータイム",
    "5yncri5e!",
    "CatChu!",
];

// ============================================================================
// Portable `.pack.json` Schema (v1)
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackDocument {
    pub schema_version: u32,
    pub pack_id: String,
    pub name: String,
    pub version: String,
    pub franchise_id: Option<String>,
    #[serde(default)]
    pub attribution: Vec<String>,
    #[serde(default)]
    pub contains_lyrics: bool,
    #[serde(default)]
    pub contains_official_art: bool,
    #[serde(default)]
    pub members: Vec<PackMember>,
    #[serde(default)]
    pub units: Vec<PackUnit>,
    #[serde(default)]
    pub works: Vec<PackWork>,
    #[serde(default)]
    pub versions: Vec<PackVersion>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackColorSet {
    pub canonical: String,
    pub on_dark: Option<String>,
    pub on_light: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct PackVoiceActor {
    pub id: String,
    pub mbid: Option<String>,
    pub name: String,
    #[serde(default)]
    pub aliases: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackMember {
    pub id: String,
    pub mbid: Option<String>,
    pub franchise_id: String,
    pub name: String,
    pub display_name: String,
    #[serde(default)]
    pub aliases: Vec<String>,
    pub voice_actor: Option<PackVoiceActor>,
    pub colors: PackColorSet,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackMembership {
    pub member_id: String,
    pub joined: String,
    pub left: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct PackFontAxes {
    pub wght: Option<f32>,
    pub wdth: Option<f32>,
    pub rond: Option<f32>,
    pub slnt: Option<f32>,
    pub grad: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct UnitFontProfile {
    pub unit_id: String,
    pub name: String,
    pub aliases: Vec<String>,
    pub color_canonical: Option<String>,
    pub font_axes: PackFontAxes,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackUnit {
    pub id: String,
    pub mbid: Option<String>,
    pub kind: String,
    pub parent_id: Option<String>,
    pub name: String,
    #[serde(default)]
    pub aliases: Vec<String>,
    pub colors: Option<PackColorSet>,
    #[serde(default)]
    pub font_axes: Option<PackFontAxes>,
    #[serde(default)]
    pub memberships: Vec<PackMembership>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackWork {
    pub id: String,
    pub mbid: Option<String>,
    pub franchise_id: String,
    pub title: String,
    #[serde(default)]
    pub aliases: Vec<String>,
    pub original_version_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackVersion {
    pub id: String,
    pub work_id: String,
    pub mbid: Option<String>,
    pub isrc: Option<String>,
    pub kind: String,
    pub unit_id: Option<String>,
    pub credit_kind: String,
    #[serde(default)]
    pub member_ids: Vec<String>,
    pub release_date: Option<String>,
    pub expected_duration_ms: Option<i64>,
    pub default_cast: Option<serde_json::Value>,
}

// ============================================================================
// IPC Boundary Types (exported via ts-rs)
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct CastPackSummary {
    pub pack_id: String,
    pub schema_version: u32,
    pub name: String,
    pub version: String,
    pub franchise_id: Option<String>,
    pub attribution: Vec<String>,
    pub pack_priority: i32,
    pub imported_at: String,
    pub member_count: u32,
    pub unit_count: u32,
    pub work_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct PackImportSummary {
    pub pack: CastPackSummary,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct CastMemberSummary {
    pub id: String,
    pub franchise_id: String,
    pub mbid: Option<String>,
    pub name: String,
    pub display_name: String,
    pub aliases: Vec<String>,
    pub voice_actor: Option<PackVoiceActor>,
    pub color_canonical: String,
    pub color_on_dark: String,
    pub color_on_light: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct CastUnitSummary {
    pub id: String,
    pub kind: String,
    pub parent_id: Option<String>,
    pub name: String,
    pub color_canonical: Option<String>,
    pub color_on_dark: Option<String>,
    pub color_on_light: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct ResolvedTrackCast {
    pub track_id: String,
    pub version_id: Option<String>,
    pub work_id: Option<String>,
    pub work_title: Option<String>,
    pub unit: Option<CastUnitSummary>,
    pub match_tier: Option<String>,
    pub stream_identity: Option<String>,
    pub offset_ms: i32,
    pub members: Vec<CastMemberSummary>,
    pub pack_cast_json: Option<String>,
    pub user_cast_json: Option<String>,
    pub effective_cast_json: Option<String>,
    pub has_conflict: bool,
    pub pack_crc32: Option<u32>,
    pub base_pack_crc32: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct GraphEdgeWorkSummary {
    pub work_id: String,
    pub title: String,
    pub category: String,
    pub weight: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct GraphEdgeSummary {
    pub member_a: String,
    pub member_b: String,
    pub w_group: f64,
    pub w_subunit: f64,
    pub w_duet: f64,
    pub works: Vec<GraphEdgeWorkSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct ConnectionGraphData {
    pub nodes: Vec<CastMemberSummary>,
    pub edges: Vec<GraphEdgeSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct SongDnaUnit {
    pub id: String,
    pub kind: String,
    pub parent_id: Option<String>,
    pub name: String,
    pub aliases: Vec<String>,
    pub color_canonical: Option<String>,
    pub color_on_dark: Option<String>,
    pub color_on_light: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct SongDnaMembership {
    pub unit_id: String,
    pub member_id: String,
    pub joined: String,
    pub left: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct SongDnaWork {
    pub id: String,
    pub franchise_id: String,
    pub title: String,
    pub aliases: Vec<String>,
    pub original_version_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct SongDnaVersion {
    pub id: String,
    pub work_id: String,
    pub kind: String,
    pub unit_id: Option<String>,
    pub credit_kind: String,
    pub member_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct MusicBrainzRelation {
    pub relation_type: String,
    pub direction: String,
    pub target_name: String,
    pub target_mbid: Option<String>,
    pub target_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct MusicBrainzArtistDna {
    pub norm_artist: String,
    pub mbid: Option<String>,
    pub artist_name: String,
    pub relations: Vec<MusicBrainzRelation>,
    #[ts(type = "number")]
    pub fetched_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct SongDnaCatalog {
    pub units: Vec<SongDnaUnit>,
    pub members: Vec<CastMemberSummary>,
    pub memberships: Vec<SongDnaMembership>,
    pub works: Vec<SongDnaWork>,
    pub versions: Vec<SongDnaVersion>,
    pub mb_artists: Vec<MusicBrainzArtistDna>,
}

// ============================================================================
// Internal SQLx Rows
// ============================================================================

#[derive(Debug, FromRow)]
struct MemberRow {
    id: String,
    franchise_id: String,
    mbid: Option<String>,
    name: String,
    display_name: String,
    aliases_json: String,
    voice_actor_json: Option<String>,
    color_canonical: String,
    color_on_dark: String,
    color_on_light: String,
}

impl From<MemberRow> for CastMemberSummary {
    fn from(row: MemberRow) -> Self {
        Self {
            id: row.id,
            franchise_id: row.franchise_id,
            mbid: row.mbid,
            name: row.name,
            display_name: row.display_name,
            aliases: serde_json::from_str(&row.aliases_json).unwrap_or_default(),
            voice_actor: row
                .voice_actor_json
                .as_deref()
                .and_then(|raw| serde_json::from_str(raw).ok()),
            color_canonical: row.color_canonical,
            color_on_dark: row.color_on_dark,
            color_on_light: row.color_on_light,
        }
    }
}

#[derive(Debug, FromRow)]
struct UnitRow {
    id: String,
    kind: String,
    parent_id: Option<String>,
    name: String,
    color_canonical: Option<String>,
    color_on_dark: Option<String>,
    color_on_light: Option<String>,
}

impl From<UnitRow> for CastUnitSummary {
    fn from(row: UnitRow) -> Self {
        Self {
            id: row.id,
            kind: row.kind,
            parent_id: row.parent_id,
            name: row.name,
            color_canonical: row.color_canonical,
            color_on_dark: row.color_on_dark,
            color_on_light: row.color_on_light,
        }
    }
}

#[derive(Debug, FromRow)]
struct VersionRow {
    id: String,
    work_id: String,
    kind: String,
    unit_id: Option<String>,
    credit_kind: String,
    member_ids_json: String,
    release_date: Option<String>,
    expected_duration_ms: Option<i64>,
    default_cast_json: Option<String>,
}

#[derive(Debug, FromRow)]
struct BindingRow {
    version_id: Option<String>,
    stream_identity: Option<String>,
    offset_ms: i64,
    pack_cast_json: Option<String>,
    user_cast_json: Option<String>,
    base_pack_crc32: Option<i64>,
}

// ============================================================================
// Pure Utility Helpers (CRC32, OKLCH Contrast, Zero-Decode Hash, Artists)
// ============================================================================

/// Standard IEEE CRC-32 checksum used to detect upstream pack `.cast.json` changes.
pub fn crc32(bytes: &[u8]) -> u32 {
    let mut crc: u32 = 0xFFFF_FFFF;
    for &b in bytes {
        crc ^= u32::from(b);
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0xEDB8_8320 & mask);
        }
    }
    !crc
}

fn unix_timestamp_string() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    secs.to_string()
}

pub fn parse_hex_rgb(hex: &str) -> Option<(u8, u8, u8)> {
    let trimmed = hex.trim().trim_start_matches('#');
    if trimmed.len() == 6 {
        let r = u8::from_str_radix(&trimmed[0..2], 16).ok()?;
        let g = u8::from_str_radix(&trimmed[2..4], 16).ok()?;
        let b = u8::from_str_radix(&trimmed[4..6], 16).ok()?;
        Some((r, g, b))
    } else if trimmed.len() == 3 {
        let chars: Vec<char> = trimmed.chars().collect();
        let r = u8::from_str_radix(&format!("{0}{0}", chars[0]), 16).ok()?;
        let g = u8::from_str_radix(&format!("{0}{0}", chars[1]), 16).ok()?;
        let b = u8::from_str_radix(&format!("{0}{0}", chars[2]), 16).ok()?;
        Some((r, g, b))
    } else {
        None
    }
}

fn srgb_to_linear(channel: f64) -> f64 {
    if channel <= 0.04045 {
        channel / 12.92
    } else {
        ((channel + 0.055) / 1.055).powf(2.4)
    }
}

fn linear_to_srgb(channel: f64) -> f64 {
    let clamped = channel.clamp(0.0, 1.0);
    if clamped <= 0.0031308 {
        clamped * 12.92
    } else {
        1.055 * clamped.powf(1.0 / 2.4) - 0.055
    }
}

pub fn contrast_ratio(a: (u8, u8, u8), b: (u8, u8, u8)) -> f64 {
    let lum = |rgb: (u8, u8, u8)| {
        0.2126 * srgb_to_linear(f64::from(rgb.0) / 255.0)
            + 0.7152 * srgb_to_linear(f64::from(rgb.1) / 255.0)
            + 0.0722 * srgb_to_linear(f64::from(rgb.2) / 255.0)
    };
    let la = lum(a);
    let lb = lum(b);
    let (hi, lo) = if la >= lb { (la, lb) } else { (lb, la) };
    (hi + 0.05) / (lo + 0.05)
}

fn rgb_to_oklch(rgb: (u8, u8, u8)) -> (f64, f64, f64) {
    let r = srgb_to_linear(f64::from(rgb.0) / 255.0);
    let g = srgb_to_linear(f64::from(rgb.1) / 255.0);
    let b = srgb_to_linear(f64::from(rgb.2) / 255.0);

    let l = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b).cbrt();
    let m = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b).cbrt();
    let s = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b).cbrt();

    let okl = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    let oka = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    let okb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;

    let c = (oka * oka + okb * okb).sqrt();
    let h = okb.atan2(oka);
    (okl, c, h)
}

fn oklch_to_rgb(okl: f64, c: f64, h: f64) -> (u8, u8, u8) {
    let oka = c * h.cos();
    let okb = c * h.sin();

    let l_ = okl + 0.3963377774 * oka + 0.2158037573 * okb;
    let m_ = okl - 0.1055613458 * oka - 0.0638541728 * okb;
    let s_ = okl - 0.0894841775 * oka - 1.2914855480 * okb;

    let l = l_ * l_ * l_;
    let m = m_ * m_ * m_;
    let s = s_ * s_ * s_;

    let r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    let g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    let b = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    (
        (linear_to_srgb(r) * 255.0).round().clamp(0.0, 255.0) as u8,
        (linear_to_srgb(g) * 255.0).round().clamp(0.0, 255.0) as u8,
        (linear_to_srgb(b) * 255.0).round().clamp(0.0, 255.0) as u8,
    )
}

fn rgb_to_hex(rgb: (u8, u8, u8)) -> String {
    format!("#{:02X}{:02X}{:02X}", rgb.0, rgb.1, rgb.2)
}

fn derive_oklch_for_surface(canonical: (u8, u8, u8), surface: (u8, u8, u8), lighten: bool) -> String {
    if contrast_ratio(canonical, surface) >= 4.5 {
        return rgb_to_hex(canonical);
    }

    let (mut l, c, h) = rgb_to_oklch(canonical);
    let step = if lighten { 0.025 } else { -0.025 };

    for _ in 0..45 {
        l = (l + step).clamp(0.05, 0.96);
        let candidate = oklch_to_rgb(l, c, h);
        if contrast_ratio(candidate, surface) >= 4.5 {
            return rgb_to_hex(candidate);
        }
    }

    if lighten {
        "#EDE9FE".to_string()
    } else {
        "#1E1B4B".to_string()
    }
}

/// Derives WCAG >= 4.5:1 `onDark` and `onLight` variants in OKLCH while respecting author overrides.
pub fn derive_contrast_colors(colors: &PackColorSet) -> (String, String, String) {
    let Some(canonical_rgb) = parse_hex_rgb(&colors.canonical) else {
        return (
            colors.canonical.clone(),
            colors
                .on_dark
                .clone()
                .unwrap_or_else(|| colors.canonical.clone()),
            colors
                .on_light
                .clone()
                .unwrap_or_else(|| colors.canonical.clone()),
        );
    };

    let canonical_hex = rgb_to_hex(canonical_rgb);
    let on_dark = colors
        .on_dark
        .clone()
        .unwrap_or_else(|| derive_oklch_for_surface(canonical_rgb, DARK_SURFACE_RGB, true));
    let on_light = colors
        .on_light
        .clone()
        .unwrap_or_else(|| derive_oklch_for_surface(canonical_rgb, LIGHT_SURFACE_RGB, false));

    (canonical_hex, on_dark, on_light)
}

/// Splits multi-artist strings without mangling dotted/punctuation idol names like `μ's` or `A-RISE`.
pub fn split_artist_tags(artists: &[String]) -> Vec<String> {
    let mut out = Vec::new();
    for raw in artists {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        if ARTIST_SPLIT_EXCEPTIONS
            .iter()
            .any(|exc| exc.eq_ignore_ascii_case(trimmed))
        {
            out.push(trimmed.to_string());
            continue;
        }

        // Temporarily shield exception substrings before delimiter splitting.
        let mut working = trimmed.to_string();
        let mut tokens: Vec<(String, &str)> = Vec::new();
        for (idx, &exc) in ARTIST_SPLIT_EXCEPTIONS.iter().enumerate() {
            if working.contains(exc) {
                let placeholder = format!("__ARTIST_EXC_{idx}__");
                working = working.replace(exc, &placeholder);
                tokens.push((placeholder, exc));
            }
        }

        let normalized = working
            .replace(" feat. ", "\u{001F}")
            .replace(" ft. ", "\u{001F}")
            .replace([';', '/', '・', '&', ','], "\u{001F}");

        for part in normalized.split('\u{001F}') {
            let mut restored = part.trim().to_string();
            for (placeholder, exc) in &tokens {
                restored = restored.replace(placeholder, exc);
            }
            if !restored.is_empty() {
                out.push(restored);
            }
        }
    }
    out
}

fn fnv1a_64(bytes: &[u8], seed: u64) -> u64 {
    let mut hash = seed;
    for &b in bytes {
        hash ^= u64::from(b);
        hash = hash.wrapping_mul(0x0000_0100_0000_01B3);
    }
    hash
}

fn synchsafe_to_u64(b: [u8; 4]) -> u64 {
    (u64::from(b[0] & 0x7F) << 21)
        | (u64::from(b[1] & 0x7F) << 14)
        | (u64::from(b[2] & 0x7F) << 7)
        | u64::from(b[3] & 0x7F)
}

fn read_flac_streaminfo_md5(file: &mut File) -> Option<String> {
    let mut header = [0u8; 4];
    file.seek(SeekFrom::Start(0)).ok()?;
    file.read_exact(&mut header).ok()?;
    if &header != b"fLaC" {
        return None;
    }

    loop {
        let mut block_hdr = [0u8; 4];
        file.read_exact(&mut block_hdr).ok()?;
        let is_last = (block_hdr[0] & 0x80) != 0;
        let block_type = block_hdr[0] & 0x7F;
        let len = ((u32::from(block_hdr[1]) << 16)
            | (u32::from(block_hdr[2]) << 8)
            | u32::from(block_hdr[3])) as u64;

        if block_type == 0 && len >= 34 {
            let mut streaminfo = [0u8; 34];
            file.read_exact(&mut streaminfo).ok()?;
            let md5 = &streaminfo[18..34];
            if md5.iter().any(|&b| b != 0) {
                let hex: String = md5.iter().map(|b| format!("{b:02x}")).collect();
                return Some(format!("flac-md5:{hex}"));
            }
            return None;
        }

        file.seek(SeekFrom::Current(len as i64)).ok()?;
        if is_last {
            break;
        }
    }
    None
}

/// Computes a zero-decode Tier 2 stream identity that survives ID3v2/ID3v1/APEv2/FLAC tag edits.
pub fn compute_zero_decode_stream_id(path: &Path) -> Option<String> {
    let mut file = File::open(path).ok()?;
    let file_len = file.metadata().ok()?.len();
    if file_len == 0 {
        return None;
    }

    if let Some(flac_id) = read_flac_streaminfo_md5(&mut file) {
        return Some(flac_id);
    }

    // Detect leading ID3v2 tag
    let mut audio_start = 0u64;
    if file_len >= 10 {
        let mut id3 = [0u8; 10];
        file.seek(SeekFrom::Start(0)).ok()?;
        if file.read_exact(&mut id3).is_ok() && &id3[0..3] == b"ID3" {
            let footer_size = if (id3[5] & 0x10) != 0 { 10 } else { 0 };
            let tag_size = synchsafe_to_u64([id3[6], id3[7], id3[8], id3[9]]);
            let end_offset = 10 + tag_size + footer_size;
            if end_offset < file_len {
                audio_start = end_offset;
            }
        }
    }

    // Detect trailing ID3v1 (128 bytes) and APEv2 footer (32 bytes)
    let mut audio_end = file_len;
    if audio_end >= audio_start + 128 {
        let mut id3v1 = [0u8; 3];
        file.seek(SeekFrom::Start(audio_end - 128)).ok()?;
        if file.read_exact(&mut id3v1).is_ok() && &id3v1 == b"TAG" {
            audio_end -= 128;
        }
    }

    if audio_end >= audio_start + 32 {
        let mut ape_footer = [0u8; 32];
        file.seek(SeekFrom::Start(audio_end - 32)).ok()?;
        if file.read_exact(&mut ape_footer).is_ok() && &ape_footer[0..8] == b"APETAGEX" {
            let tag_size = u64::from(u32::from_le_bytes([
                ape_footer[12],
                ape_footer[13],
                ape_footer[14],
                ape_footer[15],
            ]));
            let flags = u32::from_le_bytes([
                ape_footer[20],
                ape_footer[21],
                ape_footer[22],
                ape_footer[23],
            ]);
            let header_size = if (flags & (1 << 31)) != 0 { 32 } else { 0 };
            let total_ape = tag_size + header_size;
            if audio_end >= audio_start + total_ape {
                audio_end -= total_ape;
            }
        }
    }

    let payload_size = audio_end.saturating_sub(audio_start);
    if payload_size == 0 {
        return None;
    }

    let head_len = payload_size.min(65_536) as usize;
    let tail_len = payload_size.min(65_536) as usize;
    let mut head = vec![0u8; head_len];
    let mut tail = vec![0u8; tail_len];

    file.seek(SeekFrom::Start(audio_start)).ok()?;
    file.read_exact(&mut head).ok()?;
    file.seek(SeekFrom::Start(audio_end - tail_len as u64)).ok()?;
    file.read_exact(&mut tail).ok()?;

    let mut hash = 0xCBF2_9CE4_8422_2325u64;
    hash = fnv1a_64(&payload_size.to_le_bytes(), hash);
    hash = fnv1a_64(&head, hash);
    hash = fnv1a_64(&tail, hash);

    Some(format!("stream:{payload_size}:{hash:016x}"))
}

// ============================================================================
// Pack Compilation, Dated Memberships, Graph Materialization & Queries
// ============================================================================

fn normalize_match_text(input: &str) -> String {
    input
        .chars()
        .filter(|c| !c.is_whitespace())
        .flat_map(|c| c.to_lowercase())
        .collect()
}

fn fts_safe_query(input: &str) -> String {
    let cleaned: String = input
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '!' || c == '\'' || !c.is_ascii() {
                c
            } else {
                ' '
            }
        })
        .collect();
    let terms: Vec<&str> = cleaned.split_whitespace().collect();
    if terms.is_empty() {
        String::new()
    } else {
        terms
            .iter()
            .map(|t| format!("\"{}\"", t.replace('"', "")))
            .collect::<Vec<_>>()
            .join(" OR ")
    }
}

/// Resolves active members for a unit on a release date (`joined <= date AND (left IS NULL OR left >= date)`).
pub async fn resolve_dated_members(
    conn: &mut SqliteConnection,
    unit_id: &str,
    release_date: Option<&str>,
) -> AnyResult<Vec<String>> {
    let date = release_date.unwrap_or("9999-12-31");
    let rows: Vec<(String,)> = sqlx::query_as(
        r#"
        SELECT member_id
        FROM cast_unit_memberships
        WHERE unit_id = ?1
          AND joined <= ?2
          AND (left IS NULL OR left >= ?2)
        ORDER BY joined ASC, rowid ASC
        "#,
    )
    .bind(unit_id)
    .bind(date)
    .fetch_all(conn)
    .await?;

    Ok(rows.into_iter().map(|r| r.0).collect())
}

async fn resolve_version_member_ids(
    conn: &mut SqliteConnection,
    version: &VersionRow,
) -> AnyResult<Vec<String>> {
    let explicit: Vec<String> = serde_json::from_str(&version.member_ids_json).unwrap_or_default();
    if !explicit.is_empty() {
        return Ok(explicit);
    }
    if let Some(unit_id) = version.unit_id.as_deref() {
        return resolve_dated_members(conn, unit_id, version.release_date.as_deref()).await;
    }
    Ok(Vec::new())
}

/// Recomputes category-split `graph_edges` and `graph_edge_works` using `originalVersionId` credits once per work.
pub async fn compile_graph_edges(conn: &mut SqliteConnection) -> AnyResult<()> {
    sqlx::query("DELETE FROM graph_edge_works").execute(&mut *conn).await?;
    sqlx::query("DELETE FROM graph_edges").execute(&mut *conn).await?;

    #[derive(FromRow)]
    struct WorkOrigRow {
        work_id: String,
        unit_id: Option<String>,
        credit_kind: String,
        member_ids_json: String,
        release_date: Option<String>,
    }

    let works: Vec<WorkOrigRow> = sqlx::query_as(
        r#"
        SELECT w.id AS work_id, v.unit_id, v.credit_kind, v.member_ids_json, v.release_date
        FROM cast_works w
        JOIN cast_versions v ON v.id = w.original_version_id
        "#,
    )
    .fetch_all(&mut *conn)
    .await?;

    let mut edge_totals: BTreeMap<(String, String), (f64, f64, f64)> = BTreeMap::new();

    for work in works {
        let mut members: Vec<String> =
            serde_json::from_str(&work.member_ids_json).unwrap_or_default();
        if members.is_empty()
            && let Some(unit_id) = work.unit_id.as_deref()
        {
            members =
                resolve_dated_members(&mut *conn, unit_id, work.release_date.as_deref()).await?;
        }

        // Deduplicate preserving deterministic order
        let mut seen = HashSet::new();
        members.retain(|m| seen.insert(m.clone()));

        if members.len() < 2 {
            continue;
        }

        let weight = 1.0 / ((members.len() - 1) as f64);
        let category = if members.len() == 2 {
            "duet"
        } else if work.credit_kind == "subunit" {
            "subunit"
        } else {
            "group"
        };

        for i in 0..members.len() {
            for j in (i + 1)..members.len() {
                let (a, b) = if members[i] <= members[j] {
                    (members[i].clone(), members[j].clone())
                } else {
                    (members[j].clone(), members[i].clone())
                };

                sqlx::query(
                    r#"
                    INSERT OR REPLACE INTO graph_edge_works (member_a, member_b, work_id, category, weight)
                    VALUES (?1, ?2, ?3, ?4, ?5)
                    "#,
                )
                .bind(&a)
                .bind(&b)
                .bind(&work.work_id)
                .bind(category)
                .bind(weight)
                .execute(&mut *conn)
                .await?;

                let entry = edge_totals.entry((a, b)).or_insert((0.0, 0.0, 0.0));
                match category {
                    "duet" => entry.2 += weight,
                    "subunit" => entry.1 += weight,
                    _ => entry.0 += weight,
                }
            }
        }
    }

    for ((a, b), (w_group, w_subunit, w_duet)) in edge_totals {
        sqlx::query(
            r#"
            INSERT INTO graph_edges (member_a, member_b, w_group, w_subunit, w_duet)
            VALUES (?1, ?2, ?3, ?4, ?5)
            "#,
        )
        .bind(a)
        .bind(b)
        .bind(w_group)
        .bind(w_subunit)
        .bind(w_duet)
        .execute(&mut *conn)
        .await?;
    }

    Ok(())
}

async fn rebuild_fts_index(conn: &mut SqliteConnection) -> AnyResult<()> {
    sqlx::query("DELETE FROM cast_entities_fts")
        .execute(&mut *conn)
        .await?;

    let members: Vec<(String, String, String, String, String)> = sqlx::query_as(
        "SELECT id, franchise_id, name, display_name, aliases_json FROM cast_members",
    )
    .fetch_all(&mut *conn)
    .await?;

    for (id, franchise_id, name, display_name, aliases_json) in members {
        let aliases: Vec<String> = serde_json::from_str(&aliases_json).unwrap_or_default();
        let searchable = format!("{} {} {}", name, display_name, aliases.join(" "));
        sqlx::query(
            "INSERT INTO cast_entities_fts (entity_id, entity_kind, franchise_id, searchable_text) VALUES (?1, 'member', ?2, ?3)",
        )
        .bind(id)
        .bind(franchise_id)
        .bind(searchable)
        .execute(&mut *conn)
        .await?;
    }

    let units: Vec<(String, String, String, String)> =
        sqlx::query_as("SELECT id, COALESCE(parent_id, id), name, aliases_json FROM cast_units")
            .fetch_all(&mut *conn)
            .await?;

    for (id, franchise_id, name, aliases_json) in units {
        let aliases: Vec<String> = serde_json::from_str(&aliases_json).unwrap_or_default();
        let searchable = format!("{} {}", name, aliases.join(" "));
        sqlx::query(
            "INSERT INTO cast_entities_fts (entity_id, entity_kind, franchise_id, searchable_text) VALUES (?1, 'unit', ?2, ?3)",
        )
        .bind(id)
        .bind(franchise_id)
        .bind(searchable)
        .execute(&mut *conn)
        .await?;
    }

    let works: Vec<(String, String, String, String)> =
        sqlx::query_as("SELECT id, franchise_id, title, aliases_json FROM cast_works")
            .fetch_all(&mut *conn)
            .await?;

    for (id, franchise_id, title, aliases_json) in works {
        let aliases: Vec<String> = serde_json::from_str(&aliases_json).unwrap_or_default();
        let searchable = format!("{} {}", title, aliases.join(" "));
        sqlx::query(
            "INSERT INTO cast_entities_fts (entity_id, entity_kind, franchise_id, searchable_text) VALUES (?1, 'work', ?2, ?3)",
        )
        .bind(id)
        .bind(franchise_id)
        .bind(searchable)
        .execute(&mut *conn)
        .await?;
    }

    Ok(())
}

/// Validates and compiles a flat `.pack.json` into SQLite + FTS5 + split `graph_edges`.
pub async fn compile_pack_into_db(
    conn: &mut SqliteConnection,
    pack_json: &str,
    pack_priority: Option<i32>,
) -> AnyResult<PackImportSummary> {
    let pack: PackDocument = serde_json::from_str(pack_json)
        .map_err(|err| anyhow::anyhow!("Invalid .pack.json: {err}"))?;

    if pack.schema_version != 1 {
        return Err(anyhow::anyhow!(
            "Unsupported pack schemaVersion {} (expected 1)",
            pack.schema_version
        )
        .into());
    }

    if pack.contains_lyrics || pack.contains_official_art {
        return Err(anyhow::anyhow!(
            "Rejected pack: shareable packs must not contain copyrighted lyrics or official artwork"
        )
        .into());
    }

    let priority = pack_priority.unwrap_or(100);
    let now = unix_timestamp_string();
    let attribution_json = serde_json::to_string(&pack.attribution).map_err(anyhow::Error::from)?;
    let mut warnings = Vec::new();

    sqlx::query(
        r#"
        INSERT INTO cast_packs (pack_id, schema_version, name, version, franchise_id, attribution_json, pack_priority, imported_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
        ON CONFLICT(pack_id) DO UPDATE SET
          schema_version = excluded.schema_version,
          name = excluded.name,
          version = excluded.version,
          franchise_id = excluded.franchise_id,
          attribution_json = excluded.attribution_json,
          pack_priority = excluded.pack_priority,
          imported_at = excluded.imported_at
        "#,
    )
    .bind(&pack.pack_id)
    .bind(i64::from(pack.schema_version))
    .bind(&pack.name)
    .bind(&pack.version)
    .bind(&pack.franchise_id)
    .bind(&attribution_json)
    .bind(priority)
    .bind(&now)
    .execute(&mut *conn)
    .await?;

    // Upsert members (respecting pack_priority for multi-pack collisions)
    for member in &pack.members {
        let existing: Option<(String, i32)> =
            sqlx::query_as("SELECT pack_id, pack_priority FROM cast_members WHERE id = ?1")
                .bind(&member.id)
                .fetch_optional(&mut *conn)
                .await?;

        if let Some((owner_pack, owner_prio)) = existing {
            if owner_pack != pack.pack_id && owner_prio > priority {
                warnings.push(format!(
                    "Member '{}' kept from higher-priority pack '{}'",
                    member.id, owner_pack
                ));
                continue;
            }
            if owner_pack != pack.pack_id {
                warnings.push(format!(
                    "Member '{}' overridden from pack '{}' by '{}'",
                    member.id, owner_pack, pack.pack_id
                ));
            }
        }

        let (canonical, on_dark, on_light) = derive_contrast_colors(&member.colors);
        let aliases_json = serde_json::to_string(&member.aliases).map_err(anyhow::Error::from)?;
        let va_json = member
            .voice_actor
            .as_ref()
            .map(serde_json::to_string)
            .transpose()
            .map_err(anyhow::Error::from)?;

        sqlx::query(
            r#"
            INSERT INTO cast_members (
              id, pack_id, pack_priority, franchise_id, mbid, name, display_name,
              aliases_json, voice_actor_json, color_canonical, color_on_dark, color_on_light
            )
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
            ON CONFLICT(id) DO UPDATE SET
              pack_id = excluded.pack_id,
              pack_priority = excluded.pack_priority,
              franchise_id = excluded.franchise_id,
              mbid = excluded.mbid,
              name = excluded.name,
              display_name = excluded.display_name,
              aliases_json = excluded.aliases_json,
              voice_actor_json = excluded.voice_actor_json,
              color_canonical = excluded.color_canonical,
              color_on_dark = excluded.color_on_dark,
              color_on_light = excluded.color_on_light
            "#,
        )
        .bind(&member.id)
        .bind(&pack.pack_id)
        .bind(priority)
        .bind(&member.franchise_id)
        .bind(&member.mbid)
        .bind(&member.name)
        .bind(&member.display_name)
        .bind(&aliases_json)
        .bind(&va_json)
        .bind(&canonical)
        .bind(&on_dark)
        .bind(&on_light)
        .execute(&mut *conn)
        .await?;
    }

    // Auto-upsert stub franchise parent rows for any referenced parentId missing from units[]
    let declared_unit_ids: HashSet<&str> = pack.units.iter().map(|u| u.id.as_str()).collect();
    for unit in &pack.units {
        if let Some(parent_id) = unit.parent_id.as_deref()
            && !declared_unit_ids.contains(parent_id)
        {
            sqlx::query(
                r#"
                    INSERT OR IGNORE INTO cast_units (
                      id, pack_id, pack_priority, kind, parent_id, mbid, name, aliases_json
                    )
                    VALUES (?1, ?2, 0, 'franchise', NULL, NULL, ?1, '[]')
                    "#,
            )
            .bind(parent_id)
            .bind(&pack.pack_id)
            .execute(&mut *conn)
            .await?;
        }
    }

    // Insert units parent-before-child so parent_id FKs always resolve
    let mut ordered_units: Vec<&PackUnit> = pack.units.iter().collect();
    ordered_units.sort_by_key(|u| match u.kind.as_str() {
        "franchise" => 0,
        "group" => 1,
        _ => 2,
    });

    for unit in ordered_units {
        let existing: Option<(String, i32)> =
            sqlx::query_as("SELECT pack_id, pack_priority FROM cast_units WHERE id = ?1")
                .bind(&unit.id)
                .fetch_optional(&mut *conn)
                .await?;

        if let Some((owner_pack, owner_prio)) = existing {
            if owner_pack != pack.pack_id && owner_prio > priority {
                warnings.push(format!(
                    "Unit '{}' kept from higher-priority pack '{}'",
                    unit.id, owner_pack
                ));
                continue;
            }
            if owner_pack != pack.pack_id && owner_prio > 0 {
                warnings.push(format!(
                    "Unit '{}' overridden from pack '{}' by '{}'",
                    unit.id, owner_pack, pack.pack_id
                ));
            }
        }

        let (c_canon, c_dark, c_light) = match &unit.colors {
            Some(c) => {
                let (canon, dark, light) = derive_contrast_colors(c);
                (Some(canon), Some(dark), Some(light))
            }
            None => (None, None, None),
        };
        let aliases_json = serde_json::to_string(&unit.aliases).map_err(anyhow::Error::from)?;
        let font_axes_json = unit
            .font_axes
            .as_ref()
            .map(serde_json::to_string)
            .transpose()
            .map_err(anyhow::Error::from)?;

        sqlx::query(
            r#"
            INSERT INTO cast_units (
              id, pack_id, pack_priority, kind, parent_id, mbid, name,
              aliases_json, color_canonical, color_on_dark, color_on_light, font_axes_json
            )
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
            ON CONFLICT(id) DO UPDATE SET
              pack_id = excluded.pack_id,
              pack_priority = excluded.pack_priority,
              kind = excluded.kind,
              parent_id = excluded.parent_id,
              mbid = excluded.mbid,
              name = excluded.name,
              aliases_json = excluded.aliases_json,
              color_canonical = excluded.color_canonical,
              color_on_dark = excluded.color_on_dark,
              color_on_light = excluded.color_on_light,
              font_axes_json = excluded.font_axes_json
            "#,
        )
        .bind(&unit.id)
        .bind(&pack.pack_id)
        .bind(priority)
        .bind(&unit.kind)
        .bind(&unit.parent_id)
        .bind(&unit.mbid)
        .bind(&unit.name)
        .bind(&aliases_json)
        .bind(&c_canon)
        .bind(&c_dark)
        .bind(&c_light)
        .bind(&font_axes_json)
        .execute(&mut *conn)
        .await?;

        sqlx::query("DELETE FROM cast_unit_memberships WHERE unit_id = ?1 AND pack_id = ?2")
            .bind(&unit.id)
            .bind(&pack.pack_id)
            .execute(&mut *conn)
            .await?;

        for membership in &unit.memberships {
            sqlx::query(
                r#"
                INSERT OR REPLACE INTO cast_unit_memberships (unit_id, member_id, joined, left, pack_id)
                VALUES (?1, ?2, ?3, ?4, ?5)
                "#,
            )
            .bind(&unit.id)
            .bind(&membership.member_id)
            .bind(&membership.joined)
            .bind(&membership.left)
            .bind(&pack.pack_id)
            .execute(&mut *conn)
            .await?;
        }
    }

    for work in &pack.works {
        let aliases_json = serde_json::to_string(&work.aliases).map_err(anyhow::Error::from)?;
        sqlx::query(
            r#"
            INSERT INTO cast_works (
              id, pack_id, pack_priority, franchise_id, mbid, title, aliases_json, original_version_id
            )
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
            ON CONFLICT(id) DO UPDATE SET
              pack_id = excluded.pack_id,
              pack_priority = excluded.pack_priority,
              franchise_id = excluded.franchise_id,
              mbid = excluded.mbid,
              title = excluded.title,
              aliases_json = excluded.aliases_json,
              original_version_id = excluded.original_version_id
            "#,
        )
        .bind(&work.id)
        .bind(&pack.pack_id)
        .bind(priority)
        .bind(&work.franchise_id)
        .bind(&work.mbid)
        .bind(&work.title)
        .bind(&aliases_json)
        .bind(&work.original_version_id)
        .execute(&mut *conn)
        .await?;
    }

    for ver in &pack.versions {
        let member_ids_json = serde_json::to_string(&ver.member_ids).map_err(anyhow::Error::from)?;
        let default_cast_json = ver
            .default_cast
            .as_ref()
            .map(serde_json::to_string)
            .transpose()
            .map_err(anyhow::Error::from)?;

        sqlx::query(
            r#"
            INSERT INTO cast_versions (
              id, work_id, pack_id, pack_priority, mbid, isrc, kind, unit_id,
              credit_kind, member_ids_json, release_date, expected_duration_ms, default_cast_json
            )
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
            ON CONFLICT(id) DO UPDATE SET
              work_id = excluded.work_id,
              pack_id = excluded.pack_id,
              pack_priority = excluded.pack_priority,
              mbid = excluded.mbid,
              isrc = excluded.isrc,
              kind = excluded.kind,
              unit_id = excluded.unit_id,
              credit_kind = excluded.credit_kind,
              member_ids_json = excluded.member_ids_json,
              release_date = excluded.release_date,
              expected_duration_ms = excluded.expected_duration_ms,
              default_cast_json = excluded.default_cast_json
            "#,
        )
        .bind(&ver.id)
        .bind(&ver.work_id)
        .bind(&pack.pack_id)
        .bind(priority)
        .bind(&ver.mbid)
        .bind(&ver.isrc)
        .bind(&ver.kind)
        .bind(&ver.unit_id)
        .bind(&ver.credit_kind)
        .bind(&member_ids_json)
        .bind(&ver.release_date)
        .bind(ver.expected_duration_ms)
        .bind(&default_cast_json)
        .execute(&mut *conn)
        .await?;

        // Refresh immutable pack snapshot for already-bound tracks without clobbering user_cast_json
        if let Some(cast_json) = &default_cast_json {
            sqlx::query(
                "UPDATE track_cast_bindings SET pack_cast_json = ?1, updated_at = ?2 WHERE version_id = ?3",
            )
            .bind(cast_json)
            .bind(&now)
            .bind(&ver.id)
            .execute(&mut *conn)
            .await?;
        }
    }

    rebuild_fts_index(conn).await?;
    compile_graph_edges(conn).await?;

    let summary = CastPackSummary {
        pack_id: pack.pack_id,
        schema_version: pack.schema_version,
        name: pack.name,
        version: pack.version,
        franchise_id: pack.franchise_id,
        attribution: pack.attribution,
        pack_priority: priority,
        imported_at: now,
        member_count: pack.members.len() as u32,
        unit_count: pack.units.len() as u32,
        work_count: pack.works.len() as u32,
    };

    Ok(PackImportSummary {
        pack: summary,
        warnings,
    })
}

pub async fn list_packs(conn: &mut SqliteConnection) -> AnyResult<Vec<CastPackSummary>> {
    #[derive(FromRow)]
    struct PackRow {
        pack_id: String,
        schema_version: i64,
        name: String,
        version: String,
        franchise_id: Option<String>,
        attribution_json: String,
        pack_priority: i64,
        imported_at: String,
        member_count: i64,
        unit_count: i64,
        work_count: i64,
    }

    let rows: Vec<PackRow> = sqlx::query_as(
        r#"
        SELECT
          p.pack_id,
          p.schema_version,
          p.name,
          p.version,
          p.franchise_id,
          p.attribution_json,
          p.pack_priority,
          p.imported_at,
          (SELECT COUNT(*) FROM cast_members m WHERE m.pack_id = p.pack_id) AS member_count,
          (SELECT COUNT(*) FROM cast_units u WHERE u.pack_id = p.pack_id) AS unit_count,
          (SELECT COUNT(*) FROM cast_works w WHERE w.pack_id = p.pack_id) AS work_count
        FROM cast_packs p
        ORDER BY p.pack_priority DESC, p.imported_at DESC
        "#,
    )
    .fetch_all(conn)
    .await?;

    Ok(rows
        .into_iter()
        .map(|r| CastPackSummary {
            pack_id: r.pack_id,
            schema_version: r.schema_version as u32,
            name: r.name,
            version: r.version,
            franchise_id: r.franchise_id,
            attribution: serde_json::from_str(&r.attribution_json).unwrap_or_default(),
            pack_priority: r.pack_priority as i32,
            imported_at: r.imported_at,
            member_count: r.member_count as u32,
            unit_count: r.unit_count as u32,
            work_count: r.work_count as u32,
        })
        .collect())
}

pub async fn list_unit_font_profiles(
    conn: &mut SqliteConnection,
) -> AnyResult<Vec<UnitFontProfile>> {
    #[derive(FromRow)]
    struct UnitFontRow {
        id: String,
        name: String,
        aliases_json: String,
        color_canonical: Option<String>,
        font_axes_json: Option<String>,
    }

    let rows: Vec<UnitFontRow> = sqlx::query_as(
        r#"
        SELECT id, name, aliases_json, color_canonical, font_axes_json
        FROM cast_units
        WHERE font_axes_json IS NOT NULL
        ORDER BY pack_priority DESC, name ASC
        "#,
    )
    .fetch_all(conn)
    .await?;

    let mut out = Vec::new();
    for row in rows {
        if let Some(raw) = row.font_axes_json
            && let Ok(axes) = serde_json::from_str::<PackFontAxes>(&raw)
        {
            out.push(UnitFontProfile {
                unit_id: row.id,
                name: row.name,
                aliases: serde_json::from_str(&row.aliases_json).unwrap_or_default(),
                color_canonical: row.color_canonical,
                font_axes: axes,
            });
        }
    }
    Ok(out)
}

async fn load_members_by_ids(
    conn: &mut SqliteConnection,
    ids: &[String],
) -> AnyResult<Vec<CastMemberSummary>> {
    let mut members = Vec::with_capacity(ids.len());
    for id in ids {
        let row: Option<MemberRow> = sqlx::query_as(
            r#"
            SELECT id, franchise_id, mbid, name, display_name, aliases_json,
                   voice_actor_json, color_canonical, color_on_dark, color_on_light
            FROM cast_members
            WHERE id = ?1
            "#,
        )
        .bind(id)
        .fetch_optional(&mut *conn)
        .await?;

        if let Some(member) = row {
            members.push(member.into());
        }
    }
    Ok(members)
}

async fn match_version_for_track(
    conn: &mut SqliteConnection,
    track: &Track,
    stream_identity: Option<&str>,
) -> AnyResult<Option<(String, String)>> {
    // Tier 1: Embedded ISRC exact match
    if let Some(isrc) = track.isrc.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let hit: Option<(String,)> =
            sqlx::query_as("SELECT id FROM cast_versions WHERE UPPER(isrc) = UPPER(?1) LIMIT 1")
                .bind(isrc)
                .fetch_optional(&mut *conn)
                .await?;
        if let Some((ver_id,)) = hit {
            return Ok(Some((ver_id, "tier1_isrc".to_string())));
        }
    }

    // Tier 2: Zero-decode stream identity match against existing bound tracks
    if let Some(stream_id) = stream_identity {
        let hit: Option<(String,)> = sqlx::query_as(
            "SELECT version_id FROM track_cast_bindings WHERE stream_identity = ?1 AND version_id IS NOT NULL LIMIT 1",
        )
        .bind(stream_id)
        .fetch_optional(&mut *conn)
        .await?;
        if let Some((ver_id,)) = hit {
            return Ok(Some((ver_id, "tier2_stream".to_string())));
        }
    }

    // Tier 3: Split artists + normalized work title + duration tolerance
    let split_artists = split_artist_tags(&track.artists);
    let track_duration_ms = i64::from(track.duration) * 1000;
    let normalized_title = normalize_match_text(&track.title);
    let fts_query = fts_safe_query(&track.title);

    let mut matched_work_id: Option<String> = None;

    if !fts_query.is_empty() {
        let fts_hits: Vec<(String,)> = sqlx::query_as(
            "SELECT entity_id FROM cast_entities_fts WHERE entity_kind = 'work' AND searchable_text MATCH ?1 LIMIT 8",
        )
        .bind(&fts_query)
        .fetch_all(&mut *conn)
        .await
        .unwrap_or_default();

        for (work_id,) in fts_hits {
            let work_row: Option<(String, String)> =
                sqlx::query_as("SELECT title, aliases_json FROM cast_works WHERE id = ?1")
                    .bind(&work_id)
                    .fetch_optional(&mut *conn)
                    .await?;
            if let Some((title, aliases_json)) = work_row {
                let aliases: Vec<String> = serde_json::from_str(&aliases_json).unwrap_or_default();
                let title_matches = normalize_match_text(&title) == normalized_title
                    || aliases
                        .iter()
                        .any(|a| normalize_match_text(a) == normalized_title);
                if title_matches {
                    matched_work_id = Some(work_id);
                    break;
                }
            }
        }
    }

    if matched_work_id.is_none() && !normalized_title.is_empty() {
        let works: Vec<(String, String, String)> =
            sqlx::query_as("SELECT id, title, aliases_json FROM cast_works")
                .fetch_all(&mut *conn)
                .await?;
        for (id, title, aliases_json) in works {
            let aliases: Vec<String> = serde_json::from_str(&aliases_json).unwrap_or_default();
            if normalize_match_text(&title) == normalized_title
                || aliases
                    .iter()
                    .any(|a| normalize_match_text(a) == normalized_title)
            {
                matched_work_id = Some(id);
                break;
            }
        }
    }

    let Some(work_id) = matched_work_id else {
        return Ok(None);
    };

    let versions: Vec<VersionRow> = sqlx::query_as(
        r#"
        SELECT id, work_id, kind, unit_id, credit_kind, member_ids_json,
               release_date, expected_duration_ms, default_cast_json
        FROM cast_versions
        WHERE work_id = ?1
        "#,
    )
    .bind(&work_id)
    .fetch_all(&mut *conn)
    .await?;

    let artist_norms: Vec<String> = split_artists
        .iter()
        .chain(std::iter::once(&track.album_artist))
        .map(|a| normalize_match_text(a))
        .filter(|a| !a.is_empty())
        .collect();

    let mut best_ver: Option<(i32, String)> = None;
    for ver in versions {
        if let Some(expected_ms) = ver.expected_duration_ms
            && track_duration_ms > 0
            && (track_duration_ms - expected_ms).abs() > DURATION_TOLERANCE_MS
        {
            continue;
        }

        let mut score = if ver.kind == "original" { 10 } else { 5 };

        // Prefer solo version if a single member name appears in artist/album strings
        if ver.credit_kind == "solo" {
            let member_ids: Vec<String> =
                serde_json::from_str(&ver.member_ids_json).unwrap_or_default();
            if let Some(mid) = member_ids.first() {
                let members = load_members_by_ids(&mut *conn, std::slice::from_ref(mid)).await?;
                if let Some(m) = members.first() {
                    let hits_artist = artist_norms.iter().any(|an| {
                        an.contains(&normalize_match_text(&m.display_name))
                            || an.contains(&normalize_match_text(&m.name))
                            || m.aliases
                                .iter()
                                .any(|al| an.contains(&normalize_match_text(al)))
                    });
                    if hits_artist {
                        score += 20;
                    }
                }
            }
        } else if let Some(unit_id) = ver.unit_id.as_deref() {
            let unit_row: Option<(String, String)> =
                sqlx::query_as("SELECT name, aliases_json FROM cast_units WHERE id = ?1")
                    .bind(unit_id)
                    .fetch_optional(&mut *conn)
                    .await?;
            if let Some((uname, ualiases_json)) = unit_row {
                let ualiases: Vec<String> =
                    serde_json::from_str(&ualiases_json).unwrap_or_default();
                let hits_unit = artist_norms.iter().any(|an| {
                    an.contains(&normalize_match_text(&uname))
                        || ualiases
                            .iter()
                            .any(|al| an.contains(&normalize_match_text(al)))
                });
                if hits_unit {
                    score += 15;
                }
            }
        }

        if best_ver.as_ref().is_none_or(|(best_score, _)| score > *best_score) {
            best_ver = Some((score, ver.id));
        }
    }

    Ok(best_ver.map(|(_, id)| (id, "tier3_metadata".to_string())))
}

/// Resolves a track's vocal stage binding, running the 4-tier matcher when unbound.
pub async fn resolve_track_cast(db: &DB, track_id: &str) -> AnyResult<ResolvedTrackCast> {
    let track = db.get_track(track_id).await?;
    let stream_identity = track
        .as_ref()
        .and_then(|t| compute_zero_decode_stream_id(Path::new(&t.path)));

    let mut conn = db.pool.acquire().await?;
    let mut binding: Option<BindingRow> = sqlx::query_as(
        r#"
        SELECT version_id, stream_identity, offset_ms, pack_cast_json, user_cast_json, base_pack_crc32
        FROM track_cast_bindings
        WHERE track_id = ?1
        "#,
    )
    .bind(track_id)
    .fetch_optional(&mut *conn)
    .await?;

    let mut match_tier = binding
        .as_ref()
        .and_then(|b| b.version_id.as_ref().map(|_| "binding".to_string()));

    let needs_match = binding
        .as_ref()
        .is_none_or(|b| b.version_id.is_none());

    if needs_match
        && let Some(ref trk) = track
        && let Some((version_id, tier)) =
            match_version_for_track(&mut conn, trk, stream_identity.as_deref()).await?
    {
        let pack_cast_json: Option<(Option<String>,)> =
            sqlx::query_as("SELECT default_cast_json FROM cast_versions WHERE id = ?1")
                .bind(&version_id)
                .fetch_optional(&mut *conn)
                .await?;

        let default_json = pack_cast_json.and_then(|r| r.0);
        let now = unix_timestamp_string();
        let existing_offset = binding.as_ref().map(|b| b.offset_ms).unwrap_or(0);
        let existing_user = binding.as_ref().and_then(|b| b.user_cast_json.clone());
        let existing_base_crc = binding.as_ref().and_then(|b| b.base_pack_crc32);

        sqlx::query(
            r#"
                    INSERT INTO track_cast_bindings (
                      track_id, version_id, stream_identity, offset_ms,
                      pack_cast_json, user_cast_json, base_pack_crc32, updated_at
                    )
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                    ON CONFLICT(track_id) DO UPDATE SET
                      version_id = excluded.version_id,
                      stream_identity = COALESCE(excluded.stream_identity, track_cast_bindings.stream_identity),
                      pack_cast_json = COALESCE(excluded.pack_cast_json, track_cast_bindings.pack_cast_json),
                      updated_at = excluded.updated_at
                    "#,
        )
        .bind(track_id)
        .bind(&version_id)
        .bind(&stream_identity)
        .bind(existing_offset)
        .bind(&default_json)
        .bind(&existing_user)
        .bind(existing_base_crc)
        .bind(&now)
        .execute(&mut *conn)
        .await?;

        binding = sqlx::query_as(
            r#"
                    SELECT version_id, stream_identity, offset_ms, pack_cast_json, user_cast_json, base_pack_crc32
                    FROM track_cast_bindings
                    WHERE track_id = ?1
                    "#,
        )
        .bind(track_id)
        .fetch_optional(&mut *conn)
        .await?;
        match_tier = Some(tier);
    }

    let Some(b) = binding else {
        return Ok(ResolvedTrackCast {
            track_id: track_id.to_string(),
            version_id: None,
            work_id: None,
            work_title: track.map(|t| t.title),
            unit: None,
            match_tier: None,
            stream_identity,
            offset_ms: 0,
            members: Vec::new(),
            pack_cast_json: None,
            user_cast_json: None,
            effective_cast_json: None,
            has_conflict: false,
            pack_crc32: None,
            base_pack_crc32: None,
        });
    };

    let mut work_id: Option<String> = None;
    let mut work_title: Option<String> = None;
    let mut unit: Option<CastUnitSummary> = None;
    let mut members: Vec<CastMemberSummary> = Vec::new();
    let mut pack_cast_json = b.pack_cast_json;

    if let Some(ref vid) = b.version_id {
        let ver: Option<VersionRow> = sqlx::query_as(
            r#"
            SELECT id, work_id, kind, unit_id, credit_kind, member_ids_json,
                   release_date, expected_duration_ms, default_cast_json
            FROM cast_versions
            WHERE id = ?1
            "#,
        )
        .bind(vid)
        .fetch_optional(&mut *conn)
        .await?;

        if let Some(ver_row) = ver {
            work_id = Some(ver_row.work_id.clone());
            if pack_cast_json.is_none() {
                pack_cast_json = ver_row.default_cast_json.clone();
            }

            let w_title: Option<(String,)> =
                sqlx::query_as("SELECT title FROM cast_works WHERE id = ?1")
                    .bind(&ver_row.work_id)
                    .fetch_optional(&mut *conn)
                    .await?;
            work_title = w_title.map(|r| r.0);

            if let Some(ref uid) = ver_row.unit_id {
                let u_row: Option<UnitRow> = sqlx::query_as(
                    r#"
                    SELECT id, kind, parent_id, name, color_canonical, color_on_dark, color_on_light
                    FROM cast_units
                    WHERE id = ?1
                    "#,
                )
                .bind(uid)
                .fetch_optional(&mut *conn)
                .await?;
                unit = u_row.map(Into::into);
            }

            let member_ids = resolve_version_member_ids(&mut conn, &ver_row).await?;
            members = load_members_by_ids(&mut conn, &member_ids).await?;
        }
    }

    let pack_crc32 = pack_cast_json
        .as_deref()
        .map(|raw| crc32(raw.as_bytes()));
    let base_pack_crc32 = b.base_pack_crc32.map(|v| v as u32);
    let has_conflict = b.user_cast_json.is_some()
        && pack_crc32.is_some()
        && base_pack_crc32.is_some()
        && base_pack_crc32 != pack_crc32;

    let effective_cast_json = b.user_cast_json.clone().or_else(|| pack_cast_json.clone());

    Ok(ResolvedTrackCast {
        track_id: track_id.to_string(),
        version_id: b.version_id,
        work_id,
        work_title,
        unit,
        match_tier,
        stream_identity: b.stream_identity.or(stream_identity),
        offset_ms: b.offset_ms as i32,
        members,
        pack_cast_json,
        user_cast_json: b.user_cast_json,
        effective_cast_json,
        has_conflict,
        pack_crc32,
        base_pack_crc32,
    })
}

pub async fn save_user_override(
    db: &DB,
    track_id: &str,
    user_cast_json: &str,
) -> AnyResult<ResolvedTrackCast> {
    let existing = resolve_track_cast(db, track_id).await?;
    let base_crc = existing
        .pack_crc32
        .or_else(|| {
            existing
                .pack_cast_json
                .as_deref()
                .map(|raw| crc32(raw.as_bytes()))
        })
        .map(i64::from);
    let now = unix_timestamp_string();

    sqlx::query(
        r#"
        INSERT INTO track_cast_bindings (
          track_id, version_id, stream_identity, offset_ms,
          pack_cast_json, user_cast_json, base_pack_crc32, updated_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
        ON CONFLICT(track_id) DO UPDATE SET
          user_cast_json = excluded.user_cast_json,
          base_pack_crc32 = COALESCE(track_cast_bindings.base_pack_crc32, excluded.base_pack_crc32),
          updated_at = excluded.updated_at
        "#,
    )
    .bind(track_id)
    .bind(&existing.version_id)
    .bind(&existing.stream_identity)
    .bind(i64::from(existing.offset_ms))
    .bind(&existing.pack_cast_json)
    .bind(user_cast_json)
    .bind(base_crc)
    .bind(&now)
    .execute(&db.pool)
    .await?;

    resolve_track_cast(db, track_id).await
}

pub async fn reset_user_override(db: &DB, track_id: &str) -> AnyResult<ResolvedTrackCast> {
    let now = unix_timestamp_string();
    sqlx::query(
        r#"
        UPDATE track_cast_bindings
        SET user_cast_json = NULL,
            base_pack_crc32 = NULL,
            updated_at = ?1
        WHERE track_id = ?2
        "#,
    )
    .bind(&now)
    .bind(track_id)
    .execute(&db.pool)
    .await?;

    resolve_track_cast(db, track_id).await
}

pub async fn set_track_offset(
    db: &DB,
    track_id: &str,
    offset_ms: i32,
) -> AnyResult<ResolvedTrackCast> {
    let existing = resolve_track_cast(db, track_id).await?;
    let now = unix_timestamp_string();

    sqlx::query(
        r#"
        INSERT INTO track_cast_bindings (
          track_id, version_id, stream_identity, offset_ms,
          pack_cast_json, user_cast_json, base_pack_crc32, updated_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
        ON CONFLICT(track_id) DO UPDATE SET
          offset_ms = excluded.offset_ms,
          updated_at = excluded.updated_at
        "#,
    )
    .bind(track_id)
    .bind(&existing.version_id)
    .bind(&existing.stream_identity)
    .bind(i64::from(offset_ms))
    .bind(&existing.pack_cast_json)
    .bind(&existing.user_cast_json)
    .bind(existing.base_pack_crc32.map(i64::from))
    .bind(&now)
    .execute(&db.pool)
    .await?;

    resolve_track_cast(db, track_id).await
}

pub async fn get_connection_graph(conn: &mut SqliteConnection) -> AnyResult<ConnectionGraphData> {
    let member_rows: Vec<MemberRow> = sqlx::query_as(
        r#"
        SELECT id, franchise_id, mbid, name, display_name, aliases_json,
               voice_actor_json, color_canonical, color_on_dark, color_on_light
        FROM cast_members
        ORDER BY rowid ASC
        "#,
    )
    .fetch_all(&mut *conn)
    .await?;
    let nodes: Vec<CastMemberSummary> = member_rows.into_iter().map(Into::into).collect();

    #[derive(FromRow)]
    struct EdgeRow {
        member_a: String,
        member_b: String,
        w_group: f64,
        w_subunit: f64,
        w_duet: f64,
    }

    #[derive(FromRow)]
    struct EdgeWorkRow {
        member_a: String,
        member_b: String,
        work_id: String,
        title: String,
        category: String,
        weight: f64,
    }

    let edge_rows: Vec<EdgeRow> = sqlx::query_as(
        "SELECT member_a, member_b, w_group, w_subunit, w_duet FROM graph_edges ORDER BY member_a, member_b",
    )
    .fetch_all(&mut *conn)
    .await?;

    let edge_work_rows: Vec<EdgeWorkRow> = sqlx::query_as(
        r#"
        SELECT gew.member_a, gew.member_b, gew.work_id, COALESCE(w.title, gew.work_id) AS title,
               gew.category, gew.weight
        FROM graph_edge_works gew
        LEFT JOIN cast_works w ON w.id = gew.work_id
        ORDER BY gew.weight DESC
        "#,
    )
    .fetch_all(&mut *conn)
    .await?;

    let mut works_map: HashMap<(String, String), Vec<GraphEdgeWorkSummary>> = HashMap::new();
    for row in edge_work_rows {
        works_map
            .entry((row.member_a, row.member_b))
            .or_default()
            .push(GraphEdgeWorkSummary {
                work_id: row.work_id,
                title: row.title,
                category: row.category,
                weight: row.weight,
            });
    }

    let edges = edge_rows
        .into_iter()
        .map(|e| {
            let works = works_map
                .remove(&(e.member_a.clone(), e.member_b.clone()))
                .unwrap_or_default();
            GraphEdgeSummary {
                member_a: e.member_a,
                member_b: e.member_b,
                w_group: e.w_group,
                w_subunit: e.w_subunit,
                w_duet: e.w_duet,
                works,
            }
        })
        .collect();

    Ok(ConnectionGraphData { nodes, edges })
}

/// Removes an installed pack cleanly while preserving playback, library tracks, and other packs.
pub async fn delete_pack(conn: &mut SqliteConnection, pack_id: &str) -> AnyResult<()> {
    sqlx::query("DELETE FROM cast_unit_memberships WHERE pack_id = ?1")
        .bind(pack_id)
        .execute(&mut *conn)
        .await?;

    sqlx::query("DELETE FROM cast_versions WHERE pack_id = ?1")
        .bind(pack_id)
        .execute(&mut *conn)
        .await?;

    sqlx::query("DELETE FROM cast_works WHERE pack_id = ?1")
        .bind(pack_id)
        .execute(&mut *conn)
        .await?;

    sqlx::query("DELETE FROM cast_units WHERE pack_id = ?1 AND kind != 'franchise'")
        .bind(pack_id)
        .execute(&mut *conn)
        .await?;

    sqlx::query(
        r#"
        DELETE FROM cast_units
        WHERE pack_id = ?1
          AND kind = 'franchise'
          AND id NOT IN (SELECT DISTINCT parent_id FROM cast_units WHERE parent_id IS NOT NULL)
        "#,
    )
    .bind(pack_id)
    .execute(&mut *conn)
    .await?;

    sqlx::query("DELETE FROM cast_members WHERE pack_id = ?1")
        .bind(pack_id)
        .execute(&mut *conn)
        .await?;

    sqlx::query("DELETE FROM cast_packs WHERE pack_id = ?1")
        .bind(pack_id)
        .execute(&mut *conn)
        .await?;

    rebuild_fts_index(conn).await?;
    compile_graph_edges(conn).await?;
    Ok(())
}

pub async fn get_song_dna_catalog(conn: &mut SqliteConnection) -> AnyResult<SongDnaCatalog> {
    #[derive(FromRow)]
    struct DnaUnitRow {
        id: String,
        kind: String,
        parent_id: Option<String>,
        name: String,
        aliases_json: String,
        color_canonical: Option<String>,
        color_on_dark: Option<String>,
        color_on_light: Option<String>,
    }

    #[derive(FromRow)]
    struct DnaMembershipRow {
        unit_id: String,
        member_id: String,
        joined: String,
        left: Option<String>,
    }

    #[derive(FromRow)]
    struct DnaWorkRow {
        id: String,
        franchise_id: String,
        title: String,
        aliases_json: String,
        original_version_id: String,
    }

    #[derive(FromRow)]
    struct DnaVersionRow {
        id: String,
        work_id: String,
        kind: String,
        unit_id: Option<String>,
        credit_kind: String,
        member_ids_json: String,
    }

    #[derive(FromRow)]
    struct MbCacheRow {
        norm_artist: String,
        mbid: Option<String>,
        artist_name: String,
        relations_json: String,
        fetched_at: i64,
    }

    let unit_rows: Vec<DnaUnitRow> = sqlx::query_as(
        "SELECT id, kind, parent_id, name, aliases_json, color_canonical, color_on_dark, color_on_light FROM cast_units ORDER BY rowid ASC",
    )
    .fetch_all(&mut *conn)
    .await?;

    let member_rows: Vec<MemberRow> = sqlx::query_as(
        "SELECT id, franchise_id, mbid, name, display_name, aliases_json, voice_actor_json, color_canonical, color_on_dark, color_on_light FROM cast_members ORDER BY rowid ASC",
    )
    .fetch_all(&mut *conn)
    .await?;

    let membership_rows: Vec<DnaMembershipRow> = sqlx::query_as(
        "SELECT unit_id, member_id, joined, left FROM cast_unit_memberships ORDER BY rowid ASC",
    )
    .fetch_all(&mut *conn)
    .await?;

    let work_rows: Vec<DnaWorkRow> = sqlx::query_as(
        "SELECT id, franchise_id, title, aliases_json, original_version_id FROM cast_works ORDER BY rowid ASC",
    )
    .fetch_all(&mut *conn)
    .await?;

    let version_rows: Vec<DnaVersionRow> = sqlx::query_as(
        "SELECT id, work_id, kind, unit_id, credit_kind, member_ids_json FROM cast_versions ORDER BY rowid ASC",
    )
    .fetch_all(&mut *conn)
    .await?;

    let mb_rows: Vec<MbCacheRow> = sqlx::query_as(
        "SELECT norm_artist, mbid, artist_name, relations_json, fetched_at FROM song_dna_mb_cache",
    )
    .fetch_all(&mut *conn)
    .await?;

    Ok(SongDnaCatalog {
        units: unit_rows
            .into_iter()
            .map(|u| SongDnaUnit {
                id: u.id,
                kind: u.kind,
                parent_id: u.parent_id,
                name: u.name,
                aliases: serde_json::from_str(&u.aliases_json).unwrap_or_default(),
                color_canonical: u.color_canonical,
                color_on_dark: u.color_on_dark,
                color_on_light: u.color_on_light,
            })
            .collect(),
        members: member_rows.into_iter().map(Into::into).collect(),
        memberships: membership_rows
            .into_iter()
            .map(|m| SongDnaMembership {
                unit_id: m.unit_id,
                member_id: m.member_id,
                joined: m.joined,
                left: m.left,
            })
            .collect(),
        works: work_rows
            .into_iter()
            .map(|w| SongDnaWork {
                id: w.id,
                franchise_id: w.franchise_id,
                title: w.title,
                aliases: serde_json::from_str(&w.aliases_json).unwrap_or_default(),
                original_version_id: w.original_version_id,
            })
            .collect(),
        versions: version_rows
            .into_iter()
            .map(|v| SongDnaVersion {
                id: v.id,
                work_id: v.work_id,
                kind: v.kind,
                unit_id: v.unit_id,
                credit_kind: v.credit_kind,
                member_ids: serde_json::from_str(&v.member_ids_json).unwrap_or_default(),
            })
            .collect(),
        mb_artists: mb_rows
            .into_iter()
            .map(|r| MusicBrainzArtistDna {
                norm_artist: r.norm_artist,
                mbid: r.mbid,
                artist_name: r.artist_name,
                relations: serde_json::from_str(&r.relations_json).unwrap_or_default(),
                fetched_at: r.fetched_at,
            })
            .collect(),
    })
}

/// Resolves artist relationships from permanent local `song_dna_mb_cache`,
/// falling back to the MusicBrainz REST API when online fallback is enabled.
pub async fn resolve_musicbrainz_artist(
    pool: &sqlx::SqlitePool,
    artist_name: &str,
    allow_network: bool,
) -> AnyResult<Option<MusicBrainzArtistDna>> {
    let norm = crate::libs::lyrics::normalize_key_part(artist_name);
    if norm.is_empty() {
        return Ok(None);
    }

    #[derive(FromRow)]
    struct MbCacheRow {
        norm_artist: String,
        mbid: Option<String>,
        artist_name: String,
        relations_json: String,
        fetched_at: i64,
    }

    if let Some(cached) = sqlx::query_as::<_, MbCacheRow>(
        "SELECT norm_artist, mbid, artist_name, relations_json, fetched_at FROM song_dna_mb_cache WHERE norm_artist = ?1",
    )
    .bind(&norm)
    .fetch_optional(pool)
    .await?
    {
        return Ok(Some(MusicBrainzArtistDna {
            norm_artist: cached.norm_artist,
            mbid: cached.mbid,
            artist_name: cached.artist_name,
            relations: serde_json::from_str(&cached.relations_json).unwrap_or_default(),
            fetched_at: cached.fetched_at,
        }));
    }

    if !allow_network {
        return Ok(None);
    }

    let Ok(client) = reqwest::Client::builder()
        .timeout(std::time::Duration::from_millis(4000))
        .user_agent("vibe-off/0.23.4 (https://github.com/MemestaVedas/vibe-off)")
        .build()
    else {
        return Ok(None);
    };

    let query = format!("artist:\"{}\"", artist_name.replace('"', ""));
    let Ok(search_url) = reqwest::Url::parse_with_params(
        "https://musicbrainz.org/ws/2/artist/",
        &[("query", query.as_str()), ("fmt", "json"), ("limit", "1")],
    ) else {
        return Ok(None);
    };

    let Ok(search_resp) = client.get(search_url).send().await else {
        return Ok(None);
    };
    if !search_resp.status().is_success() {
        return Ok(None);
    }
    let Ok(search_json) = search_resp.json::<serde_json::Value>().await else {
        return Ok(None);
    };

    let Some(first_artist) = search_json
        .pointer("/artists/0")
        .and_then(|v| v.as_object())
    else {
        return Ok(None);
    };

    let Some(mbid) = first_artist.get("id").and_then(|v| v.as_str()) else {
        return Ok(None);
    };
    let canonical_name = first_artist
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or(artist_name)
        .to_string();

    let detail_url = format!(
        "https://musicbrainz.org/ws/2/artist/{}?inc=artist-rels&fmt=json",
        mbid
    );
    let mut relations = Vec::new();
    if let Ok(detail_resp) = client.get(&detail_url).send().await {
        if detail_resp.status().is_success() {
            if let Ok(detail_json) = detail_resp.json::<serde_json::Value>().await {
                if let Some(rel_arr) = detail_json.get("relations").and_then(|v| v.as_array()) {
                    for rel in rel_arr.iter().take(24) {
                        let rel_type = rel
                            .get("type")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        if !matches!(
                            rel_type.as_str(),
                            "member of band" | "subgroup" | "collaboration" | "supporting musician"
                        ) {
                            continue;
                        }
                        let direction = rel
                            .get("direction")
                            .and_then(|v| v.as_str())
                            .unwrap_or("forward")
                            .to_string();
                        if let Some(target_artist) = rel.get("artist") {
                            let target_name = target_artist
                                .get("name")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            let target_mbid = target_artist
                                .get("id")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let target_type = target_artist
                                .get("type")
                                .and_then(|v| v.as_str())
                                .unwrap_or("Group")
                                .to_string();
                            if !target_name.is_empty() {
                                relations.push(MusicBrainzRelation {
                                    relation_type: rel_type,
                                    direction,
                                    target_name,
                                    target_mbid,
                                    target_type,
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let relations_json = serde_json::to_string(&relations).unwrap_or_else(|_| "[]".into());

    sqlx::query(
        r#"
        INSERT INTO song_dna_mb_cache (norm_artist, mbid, artist_name, relations_json, fetched_at)
        VALUES (?1, ?2, ?3, ?4, ?5)
        ON CONFLICT(norm_artist) DO UPDATE SET
          mbid = excluded.mbid,
          artist_name = excluded.artist_name,
          relations_json = excluded.relations_json,
          fetched_at = excluded.fetched_at
        "#,
    )
    .bind(&norm)
    .bind(mbid)
    .bind(&canonical_name)
    .bind(&relations_json)
    .bind(now)
    .execute(pool)
    .await?;

    Ok(Some(MusicBrainzArtistDna {
        norm_artist: norm,
        mbid: Some(mbid.to_string()),
        artist_name: canonical_name,
        relations,
        fetched_at: now,
    }))
}

// ============================================================================
// Unit & Integration Tests
// ============================================================================

#[cfg(test)]
mod tests {
    use super::*;
    use crate::libs::track::Track;
    use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
    use std::io::Write;
    use std::str::FromStr;

    async fn setup_test_db() -> DB {
        let opts = SqliteConnectOptions::from_str(":memory:")
            .expect("valid sqlite uri")
            .create_if_missing(true);
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(opts)
            .await
            .expect("connect sqlite");
        sqlx::migrate!("src/migrations")
            .run(&pool)
            .await
            .expect("run migrations");
        DB { pool }
    }

    #[test]
    fn oklch_derives_accessible_colors_and_honors_override() {
        let ren = PackColorSet {
            canonical: "#0100A0".to_string(),
            on_dark: Some("#7D8BFF".to_string()),
            on_light: None,
        };
        let (canon, on_dark, on_light) = derive_contrast_colors(&ren);
        assert_eq!(canon, "#0100A0");
        assert_eq!(on_dark, "#7D8BFF");
        assert!(
            contrast_ratio(parse_hex_rgb(&on_light).unwrap(), LIGHT_SURFACE_RGB) >= 4.5,
            "on_light must achieve WCAG >= 4.5:1"
        );

        let kanon_no_override = PackColorSet {
            canonical: "#0100A0".to_string(),
            on_dark: None,
            on_light: None,
        };
        let (_, auto_dark, _) = derive_contrast_colors(&kanon_no_override);
        assert!(
            contrast_ratio(parse_hex_rgb(&auto_dark).unwrap(), DARK_SURFACE_RGB) >= 4.5,
            "auto_dark={auto_dark} must achieve >= 4.5:1 on dark"
        );
    }

    #[test]
    fn artist_splitter_preserves_idol_exceptions() {
        let input = vec!["μ's, A-RISE feat. CatChu! / 澁谷かのん".to_string()];
        let split = split_artist_tags(&input);
        assert_eq!(split, vec!["μ's", "A-RISE", "CatChu!", "澁谷かのん"]);
    }

    #[test]
    fn zero_decode_stream_hash_ignores_id3_retagging() {
        let dir = std::env::temp_dir();
        let file_a = dir.join("vibe_off_hash_test_a.mp3");
        let file_b = dir.join("vibe_off_hash_test_b.mp3");

        let audio_payload = vec![0xAAu8; 90_000];
        let mut fa = File::create(&file_a).unwrap();
        fa.write_all(&audio_payload).unwrap();

        // Prepend ID3v2.3 10-byte header + 16-byte synchsafe payload (size = 16 -> [0,0,0,16])
        let mut fb = File::create(&file_b).unwrap();
        fb.write_all(&[b'I', b'D', b'3', 3, 0, 0, 0, 0, 0, 16]).unwrap();
        fb.write_all(&[0x11u8; 16]).unwrap();
        fb.write_all(&audio_payload).unwrap();
        fb.write_all(b"TAG").unwrap();
        fb.write_all(&[0x22u8; 125]).unwrap();

        let id_a = compute_zero_decode_stream_id(&file_a);
        let id_b = compute_zero_decode_stream_id(&file_b);
        let _ = std::fs::remove_file(&file_a);
        let _ = std::fs::remove_file(&file_b);

        assert!(id_a.is_some());
        assert_eq!(id_a, id_b, "ID3v2 + ID3v1 re-tagging must keep stream hash identical");
    }

    #[tokio::test]
    async fn starter_pack_compiles_dates_graph_and_conflicts() {
        let db = setup_test_db().await;
        let starter_json = include_str!("../../../packs/liella-starter.pack.json");

        let mut conn = db.pool.acquire().await.unwrap();
        let summary = compile_pack_into_db(&mut conn, starter_json, Some(100))
            .await
            .expect("compile starter pack");
        assert_eq!(summary.pack.member_count, 11);
        assert_eq!(summary.pack.unit_count, 4);
        assert_eq!(summary.pack.work_count, 2);

        // Dated membership checks: 5 members in 2021, 9 in late 2022, 11 in 2023
        let lineup_2021 =
            resolve_dated_members(&mut conn, "ll-liella", Some("2021-08-04"))
                .await
                .unwrap();
        assert_eq!(lineup_2021.len(), 5);

        let lineup_2022 =
            resolve_dated_members(&mut conn, "ll-liella", Some("2022-07-01"))
                .await
                .unwrap();
        assert_eq!(lineup_2022.len(), 9);

        let lineup_2023 =
            resolve_dated_members(&mut conn, "ll-liella", Some("2023-08-02"))
                .await
                .unwrap();
        assert_eq!(lineup_2023.len(), 11);

        // Split graph edges: Kanon+Sumire share Mirai (group: 1/4 = 0.25) AND Alternative (subunit: 1/2 = 0.5)
        let graph = get_connection_graph(&mut conn).await.unwrap();
        drop(conn);
        let kanon_sumire = graph
            .edges
            .iter()
            .find(|e| e.member_a == "ll-kanon" && e.member_b == "ll-sumire")
            .expect("edge between Kanon and Sumire");
        assert!((kanon_sumire.w_group - 0.25).abs() < 1e-6);
        assert!((kanon_sumire.w_subunit - 0.5).abs() < 1e-6);
        assert_eq!(kanon_sumire.works.len(), 2);

        // Track resolution via ISRC + override/conflict lifecycle
        let track = Track {
            id: "trk-1".to_string(),
            path: "C:/nonexistent/mirai.flac".to_string(),
            title: "未来は風のように".to_string(),
            album: "Start!! True dreams".to_string(),
            album_artist: "Liella!".to_string(),
            artists: vec!["Liella!".to_string()],
            genres: vec!["Anime".to_string()],
            year: Some(2021),
            duration: 247,
            track_no: Some(1),
            track_of: Some(2),
            disk_no: None,
            disk_of: None,
            is_compilation: false,
            sample_rate: Some(48000),
            bit_depth: Some(24),
            bitrate: None,
            format_label: "FLAC".to_string(),
            is_lossless: true,
            is_hires: false,
            isrc: Some("JPLAY2100001".to_string()),
            lyrics: None,
            title_romaji: String::new(),
            album_romaji: String::new(),
            album_artist_romaji: String::new(),
            artists_romaji: vec![],
        };
        db.insert_tracks(vec![track]).await.unwrap();

        let resolved = resolve_track_cast(&db, "trk-1").await.unwrap();
        assert_eq!(
            resolved.version_id.as_deref(),
            Some("ll-mirai-wa-kaze-no-you-ni--orig-5")
        );
        assert_eq!(resolved.match_tier.as_deref(), Some("tier1_isrc"));
        assert_eq!(resolved.members.len(), 5);
        assert!(!resolved.has_conflict);

        // Save user override -> sets base_pack_crc32
        let overridden = save_user_override(&db, "trk-1", r#"{"v":1,"segments":[]}"#)
            .await
            .unwrap();
        assert!(!overridden.has_conflict);
        assert!(overridden.base_pack_crc32.is_some());

        // Simulate upstream pack update altering pack_cast_json
        sqlx::query(
            "UPDATE track_cast_bindings SET pack_cast_json = '{\"v\":1,\"segments\":[[0,1000,[0],0]]}' WHERE track_id = 'trk-1'",
        )
        .execute(&db.pool)
        .await
        .unwrap();

        let conflicted = resolve_track_cast(&db, "trk-1").await.unwrap();
        assert!(conflicted.has_conflict, "pack update must flag conflict without deleting user edit");

        let reset = reset_user_override(&db, "trk-1").await.unwrap();
        assert!(!reset.has_conflict);
        assert!(reset.user_cast_json.is_none());
    }

    #[tokio::test]
    async fn muse_and_aqours_packs_compile_with_shared_franchise_and_graph() {
        let db = setup_test_db().await;
        let mut conn = db.pool.acquire().await.unwrap();
        for json in [
            include_str!("../../../packs/liella-starter.pack.json"),
            include_str!("../../../packs/muse-starter.pack.json"),
            include_str!("../../../packs/aqours-starter.pack.json"),
        ] {
            let summary = compile_pack_into_db(&mut conn, json, Some(100))
                .await
                .expect("compile Love Live starter packs");
            assert!(
                summary.warnings.is_empty(),
                "starter packs should have zero ID collisions: {:?}",
                summary.warnings
            );
        }

        let packs = list_packs(&mut conn).await.unwrap();
        assert_eq!(packs.len(), 3);

        let graph = get_connection_graph(&mut conn).await.unwrap();
        drop(conn);
        assert_eq!(graph.nodes.len(), 29);

        let eli_maki = graph
            .edges
            .iter()
            .find(|e| e.member_a == "ll-eli" && e.member_b == "ll-maki")
            .expect("edge between Eli and Maki");
        assert!((eli_maki.w_group - 0.125).abs() < 1e-6);
        assert!((eli_maki.w_subunit - 0.5).abs() < 1e-6);

        let riko_yoshiko = graph
            .edges
            .iter()
            .find(|e| e.member_a == "ll-riko" && e.member_b == "ll-yoshiko")
            .expect("edge between Riko and Yoshiko");
        assert!((riko_yoshiko.w_group - 0.125).abs() < 1e-6);
        assert!((riko_yoshiko.w_subunit - 0.5).abs() < 1e-6);

        let snow_track = Track {
            id: "trk-snow".to_string(),
            path: "C:/nonexistent/snow.flac".to_string(),
            title: "Snow halation".to_string(),
            album: "Snow halation".to_string(),
            album_artist: "μ's".to_string(),
            artists: vec!["μ's".to_string()],
            genres: vec!["Anime".to_string()],
            year: Some(2010),
            duration: 259,
            track_no: Some(1),
            track_of: Some(2),
            disk_no: None,
            disk_of: None,
            is_compilation: false,
            sample_rate: Some(44100),
            bit_depth: Some(16),
            bitrate: None,
            format_label: "FLAC".to_string(),
            is_lossless: true,
            is_hires: false,
            isrc: None,
            lyrics: None,
            title_romaji: String::new(),
            album_romaji: String::new(),
            album_artist_romaji: String::new(),
            artists_romaji: vec![],
        };
        let strawberry_track = Track {
            id: "trk-trapper".to_string(),
            path: "C:/nonexistent/trapper.flac".to_string(),
            title: "Strawberry Trapper".to_string(),
            album: "Strawberry Trapper".to_string(),
            album_artist: "Guilty Kiss".to_string(),
            artists: vec!["Guilty Kiss".to_string()],
            genres: vec!["Anime".to_string()],
            year: Some(2016),
            duration: 236,
            track_no: Some(1),
            track_of: Some(2),
            disk_no: None,
            disk_of: None,
            is_compilation: false,
            sample_rate: Some(44100),
            bit_depth: Some(16),
            bitrate: None,
            format_label: "FLAC".to_string(),
            is_lossless: true,
            is_hires: false,
            isrc: None,
            lyrics: None,
            title_romaji: String::new(),
            album_romaji: String::new(),
            album_artist_romaji: String::new(),
            artists_romaji: vec![],
        };
        db.insert_tracks(vec![snow_track, strawberry_track]).await.unwrap();

        let snow_resolved = resolve_track_cast(&db, "trk-snow").await.unwrap();
        assert_eq!(
            snow_resolved.version_id.as_deref(),
            Some("ll-snow-halation--orig")
        );
        assert_eq!(snow_resolved.match_tier.as_deref(), Some("tier3_metadata"));
        assert_eq!(snow_resolved.members.len(), 9);

        let trapper_resolved = resolve_track_cast(&db, "trk-trapper").await.unwrap();
        assert_eq!(
            trapper_resolved.version_id.as_deref(),
            Some("ll-strawberry-trapper--orig")
        );
        assert_eq!(trapper_resolved.members.len(), 3);
    }

    #[tokio::test]
    async fn all_five_packs_compile_kon_stays_in_kon_and_delete_pack_leaves_app_intact() {
        let db = setup_test_db().await;
        let mut conn = db.pool.acquire().await.unwrap();

        for json in [
            include_str!("../../../packs/liella-starter.pack.json"),
            include_str!("../../../packs/muse-starter.pack.json"),
            include_str!("../../../packs/aqours-starter.pack.json"),
            include_str!("../../../packs/bandori-starter.pack.json"),
            include_str!("../../../packs/kon-starter.pack.json"),
        ] {
            let summary = compile_pack_into_db(&mut conn, json, Some(100))
                .await
                .expect("compile all 5 starter packs");
            assert!(summary.warnings.is_empty());
        }

        let catalog = get_song_dna_catalog(&mut conn).await.unwrap();
        let htt = catalog
            .units
            .iter()
            .find(|u| u.id == "kon-htt")
            .expect("Ho-kago Tea Time unit");
        assert_eq!(htt.parent_id.as_deref(), Some("k-on"));

        // Remove K-On pack -> units/members from K-On vanish, other packs remain intact
        delete_pack(&mut conn, "kon-starter").await.unwrap();
        let after = get_song_dna_catalog(&mut conn).await.unwrap();
        assert!(!after.units.iter().any(|u| u.id == "kon-htt"));
        assert!(after.units.iter().any(|u| u.id == "bd-popipa"));
        assert!(after.units.iter().any(|u| u.id == "ll-muse"));

        // Cached MusicBrainz offline lookup works without network
        drop(conn);
        sqlx::query(
            "INSERT INTO song_dna_mb_cache (norm_artist, mbid, artist_name, relations_json, fetched_at) VALUES ('claris', 'mbid-claris', 'ClariS', '[{\"relationType\":\"member of band\",\"direction\":\"backward\",\"targetName\":\"Clara\",\"targetMbid\":null,\"targetType\":\"Person\"}]', 1000)",
        )
        .execute(&db.pool)
        .await
        .unwrap();

        let mb_offline = resolve_musicbrainz_artist(&db.pool, "ClariS", false)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(mb_offline.artist_name, "ClariS");
        assert_eq!(mb_offline.relations.len(), 1);
    }
}
