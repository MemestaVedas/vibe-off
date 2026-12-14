use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::sync::{Arc, LazyLock, RwLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use anyhow::anyhow;
use image::ExtendedColorType;
use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use lofty::file::TaggedFileExt;
use lofty::picture::{MimeType, PictureType};
use log::{info, warn};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use tauri::ipc::{InvokeBody, Request};
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Manager, Runtime, State};
use tokio::sync::{Semaphore, oneshot};
use ts_rs::TS;

use crate::libs::database::{CoverArtMetaRow, CoverTrackIndexRow, DB};
use crate::libs::error::AnyResult;
use crate::libs::utils::scan_dir;
use crate::plugins::config::{ConfigManager, get_cache_dir};
use crate::plugins::db::DBState;

const SUPPORTED_COVER_EXTENSIONS: [&str; 6] = ["png", "jpg", "jpeg", "bmp", "gif", "webp"];
const SUPPORTED_COVER_NAMES: [&str; 5] = ["album", "albumart", "folder", "cover", "front"];

const THUMB_MAX_DIM: u32 = 256;
const THUMB_JPEG_QUALITY: u8 = 82;
const FULL_CACHE_CAP_BYTES: u64 = 350 * 1024 * 1024;
const THUMB_CACHE_CAP_BYTES: u64 = 100 * 1024 * 1024;
const MTIME_TOUCH_THRESHOLD: Duration = Duration::from_secs(3600);

static COVER_POOL: LazyLock<rayon::ThreadPool> = LazyLock::new(|| {
    let threads = std::thread::available_parallelism()
        .map(|n| (n.get() / 2).clamp(2, 4))
        .unwrap_or(2);
    rayon::ThreadPoolBuilder::new()
        .num_threads(threads)
        .thread_name(|idx| format!("vibe-cover-{}", idx))
        .build()
        .expect("failed to build cover worker pool")
});

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CoverSize {
    Thumb,
    Full,
    Stage,
}

impl CoverSize {
    fn from_opt(raw: Option<&str>) -> Self {
        match raw.map(str::to_ascii_lowercase).as_deref() {
            Some("full") => Self::Full,
            Some("stage") => Self::Stage,
            _ => Self::Thumb,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../src/generated/typings.ts")]
pub struct CoverInfo {
    pub path: String,
    pub art_hash: String,
    pub seed_hex: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub is_upscaled: bool,
}

#[derive(Debug, Clone)]
struct CachedTrackEntry {
    file_size: i64,
    mtime: i64,
    art_hash: Option<String>,
    raw_ext: Option<String>,
}

#[derive(Debug, Clone)]
struct CachedArtMeta {
    width: Option<u32>,
    height: Option<u32>,
    seed_hex: Option<String>,
}

pub struct CoverState {
    track_index: RwLock<HashMap<String, CachedTrackEntry>>,
    art_meta: RwLock<HashMap<String, CachedArtMeta>>,
    semaphore: Arc<Semaphore>,
}

impl Default for CoverState {
    fn default() -> Self {
        Self {
            track_index: RwLock::new(HashMap::new()),
            art_meta: RwLock::new(HashMap::new()),
            semaphore: Arc::new(Semaphore::new(4)),
        }
    }
}

async fn run_on_cover_pool<F, T>(f: F) -> AnyResult<T>
where
    F: FnOnce() -> T + Send + 'static,
    T: Send + 'static,
{
    let (tx, rx) = oneshot::channel();
    COVER_POOL.spawn(move || {
        let _ = tx.send(f());
    });
    rx.await
        .map_err(|e| anyhow!("Cover worker task cancelled: {}", e).into())
}

fn get_covers_cache_dir() -> PathBuf {
    let dir = get_cache_dir().join("covers");
    let _ = fs::create_dir_all(dir.join("thumb"));
    let _ = fs::create_dir_all(dir.join("raw"));
    let _ = fs::create_dir_all(dir.join("sr_v1"));
    dir
}

fn ensure_cover_subdirs(base: &Path) {
    let _ = fs::create_dir_all(base.join("thumb"));
    let _ = fs::create_dir_all(base.join("raw"));
    let _ = fs::create_dir_all(base.join("sr_v1"));
}

fn fnv1a_128_bytes(bytes: &[u8]) -> String {
    let mut hash: u128 = 0x6c62272e07bb0142_62b821756295c58d;
    let prime: u128 = 0x0000000001000000_000000000000013b;
    for byte in bytes {
        hash ^= *byte as u128;
        hash = hash.wrapping_mul(prime);
    }
    format!("{:032x}", hash)
}

fn file_signature(path: &str) -> (i64, i64) {
    let meta = fs::metadata(path).ok();
    let len = meta.as_ref().map(|m| m.len() as i64).unwrap_or(0);
    let mtime = meta
        .as_ref()
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    (len, mtime)
}

fn touch_file_mtime_if_stale(path: &Path) {
    let Ok(meta) = fs::metadata(path) else {
        return;
    };
    let should_touch = meta
        .modified()
        .ok()
        .and_then(|m| SystemTime::now().duration_since(m).ok())
        .is_some_and(|age| age >= MTIME_TOUCH_THRESHOLD);
    if !should_touch {
        return;
    }
    if let Ok(file) = fs::OpenOptions::new().write(true).open(path) {
        let _ = file.set_modified(SystemTime::now());
    }
}

fn thumb_path(base: &Path, art_hash: &str) -> PathBuf {
    base.join("thumb").join(format!("{}.jpg", art_hash))
}

fn raw_path(base: &Path, art_hash: &str, ext: &str) -> PathBuf {
    base.join("raw").join(format!("{}.{}", art_hash, ext))
}

fn find_raw_file(base: &Path, art_hash: &str, preferred_ext: Option<&str>) -> Option<PathBuf> {
    if let Some(ext) = preferred_ext {
        let candidate = raw_path(base, art_hash, ext);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    for ext in ["jpg", "png", "webp", "bmp", "gif"] {
        let candidate = raw_path(base, art_hash, ext);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn find_sr_file(base: &Path, art_hash: &str) -> Option<PathBuf> {
    for ext in ["webp", "png"] {
        let candidate = base.join("sr_v1").join(format!("{}.{}", art_hash, ext));
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn extract_embedded_cover_bytes(path: &str) -> Option<(&'static str, Vec<u8>)> {
    let tagged_file = lofty::read_from_path(path).ok()?;
    let primary_tag = tagged_file.primary_tag()?;

    let cover = primary_tag
        .get_picture_type(PictureType::CoverFront)
        .or_else(|| primary_tag.get_picture_type(PictureType::Illustration))
        .or_else(|| primary_tag.get_picture_type(PictureType::Other))
        .or_else(|| primary_tag.get_picture_type(PictureType::Icon))
        .or_else(|| primary_tag.get_picture_type(PictureType::OtherIcon))?;

    let ext = match cover.mime_type() {
        Some(MimeType::Png) => "png",
        Some(MimeType::Jpeg) => "jpg",
        Some(MimeType::Bmp) => "bmp",
        Some(MimeType::Gif) => "gif",
        Some(other) if other.as_str().eq_ignore_ascii_case("image/webp") => "webp",
        _ => return None,
    };

    Some((ext, cover.data().to_vec()))
}

fn extract_filesystem_cover_bytes(path: &str) -> Option<(String, Vec<u8>)> {
    let dir_path = PathBuf::from_str(path).ok()?.parent()?.to_path_buf();

    let found = scan_dir(&dir_path, &SUPPORTED_COVER_EXTENSIONS)
        .into_iter()
        .find(|file| {
            let file_stem = file
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("???")
                .to_lowercase();

            SUPPORTED_COVER_NAMES.contains(&file_stem.as_str())
        })?;

    let ext = found.extension()?.to_str()?;
    let norm_ext = if ext.eq_ignore_ascii_case("jpeg") {
        "jpg".to_string()
    } else {
        ext.to_ascii_lowercase()
    };
    let bytes = fs::read(&found).ok()?;
    Some((norm_ext, bytes))
}

fn extract_cover_bytes_for_track(path: &str) -> Option<(String, Vec<u8>)> {
    if let Some((ext, bytes)) = extract_embedded_cover_bytes(path) {
        return Some((ext.to_string(), bytes));
    }
    extract_filesystem_cover_bytes(path)
}

fn srgb_to_linear(channel: f64) -> f64 {
    let c = (channel / 255.0).clamp(0.0, 1.0);
    if c <= 0.04045 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

fn rgb_to_oklch(r: f64, g: f64, b: f64) -> (f64, f64) {
    let lr = srgb_to_linear(r);
    let lg = srgb_to_linear(g);
    let lb = srgb_to_linear(b);

    let l = (0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb).cbrt();
    let m = (0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb).cbrt();
    let s = (0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb).cbrt();

    let big_l = (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s).clamp(0.0, 1.0);
    let a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    let b_lab = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

    let c = a.hypot(b_lab);
    (big_l, c)
}

fn extract_seed_from_rgb48(pixels: &[u8]) -> Option<String> {
    struct Bucket {
        count: u32,
        r_sum: u64,
        g_sum: u64,
        b_sum: u64,
    }

    let mut buckets: HashMap<u32, Bucket> = HashMap::new();
    for chunk in pixels.chunks_exact(3) {
        let r = chunk[0];
        let g = chunk[1];
        let b = chunk[2];

        let max_v = r.max(g).max(b);
        let min_v = r.min(g).min(b);
        if max_v < 24 || min_v > 238 {
            continue;
        }

        let key = ((u32::from(r) >> 3) << 10) | ((u32::from(g) >> 3) << 5) | (u32::from(b) >> 3);
        let entry = buckets.entry(key).or_insert(Bucket {
            count: 0,
            r_sum: 0,
            g_sum: 0,
            b_sum: 0,
        });
        entry.count += 1;
        entry.r_sum += u64::from(r);
        entry.g_sum += u64::from(g);
        entry.b_sum += u64::from(b);
    }

    let mut best_score = -1.0f64;
    let mut best_hex: Option<String> = None;
    let mut best_chroma = 0.0f64;

    for bucket in buckets.values() {
        let count = f64::from(bucket.count);
        let r = bucket.r_sum as f64 / count;
        let g = bucket.g_sum as f64 / count;
        let b = bucket.b_sum as f64 / count;
        let (l, c) = rgb_to_oklch(r, g, b);
        if !(0.14..=0.94).contains(&l) {
            continue;
        }
        let score = count * (0.35 + c.powf(1.4) * 12.0);
        if score > best_score {
            best_score = score;
            best_chroma = c;
            best_hex = Some(format!(
                "#{:02x}{:02x}{:02x}",
                r.round().clamp(0.0, 255.0) as u8,
                g.round().clamp(0.0, 255.0) as u8,
                b.round().clamp(0.0, 255.0) as u8
            ));
        }
    }

    if best_chroma >= 0.04 { best_hex } else { None }
}

struct ProcessedCover {
    thumb_jpeg: Vec<u8>,
    width: u32,
    height: u32,
    seed_hex: Option<String>,
}

fn process_cover_image(bytes: &[u8]) -> Option<ProcessedCover> {
    let img = image::load_from_memory(bytes).ok()?;
    let width = img.width();
    let height = img.height();

    let thumb_rgb = if width <= THUMB_MAX_DIM && height <= THUMB_MAX_DIM {
        img.to_rgb8()
    } else {
        img.resize(THUMB_MAX_DIM, THUMB_MAX_DIM, FilterType::Triangle)
            .to_rgb8()
    };

    let mut thumb_jpeg = Vec::with_capacity(8192);
    let mut encoder = JpegEncoder::new_with_quality(&mut thumb_jpeg, THUMB_JPEG_QUALITY);
    if encoder
        .encode(
            thumb_rgb.as_raw(),
            thumb_rgb.width(),
            thumb_rgb.height(),
            ExtendedColorType::Rgb8,
        )
        .is_err()
    {
        return None;
    }

    let sample = img.resize_exact(48, 48, FilterType::Triangle).to_rgb8();
    let seed_hex = extract_seed_from_rgb48(sample.as_raw());

    Some(ProcessedCover {
        thumb_jpeg,
        width,
        height,
        seed_hex,
    })
}

fn ensure_art_files_on_disk(
    base: &Path,
    art_hash: &str,
    ext: &str,
    raw_bytes: &[u8],
) -> Option<(u32, u32, Option<String>)> {
    ensure_cover_subdirs(base);
    let raw_target = raw_path(base, art_hash, ext);
    if !raw_target.is_file() {
        let _ = fs::write(&raw_target, raw_bytes);
    }

    let t_target = thumb_path(base, art_hash);
    let processed = process_cover_image(raw_bytes);
    if let Some(ref p) = processed {
        if !t_target.is_file() {
            let _ = fs::write(&t_target, &p.thumb_jpeg);
        }
        return Some((p.width, p.height, p.seed_hex.clone()));
    }

    None
}

fn ensure_thumb_from_raw(base: &Path, art_hash: &str, preferred_ext: Option<&str>) -> Option<(u32, u32, Option<String>)> {
    let raw_file = find_raw_file(base, art_hash, preferred_ext)?;
    let raw_bytes = fs::read(&raw_file).ok()?;
    let processed = process_cover_image(&raw_bytes)?;
    let _ = fs::create_dir_all(base.join("thumb"));
    let _ = fs::write(thumb_path(base, art_hash), &processed.thumb_jpeg);
    Some((processed.width, processed.height, processed.seed_hex))
}

fn select_cover_path_for_tier(
    base: &Path,
    art_hash: &str,
    raw_ext: Option<&str>,
    size: CoverSize,
    use_upscaled: bool,
) -> Option<(PathBuf, bool)> {
    match size {
        CoverSize::Stage => {
            if use_upscaled && let Some(sr) = find_sr_file(base, art_hash) {
                touch_file_mtime_if_stale(&sr);
                return Some((sr, true));
            }
            let raw = find_raw_file(base, art_hash, raw_ext)?;
            touch_file_mtime_if_stale(&raw);
            Some((raw, false))
        }
        CoverSize::Full => {
            let raw = find_raw_file(base, art_hash, raw_ext)?;
            touch_file_mtime_if_stale(&raw);
            Some((raw, false))
        }
        CoverSize::Thumb => {
            let thumb = thumb_path(base, art_hash);
            if thumb.is_file() {
                return Some((thumb, false));
            }
            if let Some(raw) = find_raw_file(base, art_hash, raw_ext) {
                if ensure_thumb_from_raw(base, art_hash, raw_ext).is_some() && thumb.is_file() {
                    return Some((thumb, false));
                }
                return Some((raw, false));
            }
            None
        }
    }
}

fn get_cached_track_in_mem(
    state: &CoverState,
    track_path: &str,
    file_size: i64,
    mtime: i64,
) -> Option<CachedTrackEntry> {
    let guard = state.track_index.read().ok()?;
    let entry = guard.get(track_path)?;
    if entry.file_size == file_size && entry.mtime == mtime {
        Some(entry.clone())
    } else {
        None
    }
}

fn put_cached_track_in_mem(state: &CoverState, track_path: String, entry: CachedTrackEntry) {
    if let Ok(mut guard) = state.track_index.write() {
        guard.insert(track_path, entry);
    }
}

fn get_cached_meta_in_mem(state: &CoverState, art_hash: &str) -> Option<CachedArtMeta> {
    state.art_meta.read().ok()?.get(art_hash).cloned()
}

fn put_cached_meta_in_mem(state: &CoverState, art_hash: String, meta: CachedArtMeta) {
    if let Ok(mut guard) = state.art_meta.write() {
        guard.insert(art_hash, meta);
    }
}

async fn load_or_extract_track_index(
    track_path: &str,
    base_dir: &Path,
    state: &CoverState,
    db: Option<&DB>,
) -> AnyResult<CachedTrackEntry> {
    let (file_size, mtime) = file_signature(track_path);

    if let Some(mem_entry) = get_cached_track_in_mem(state, track_path, file_size, mtime) {
        if let Some(ref hash) = mem_entry.art_hash {
            if find_raw_file(base_dir, hash, mem_entry.raw_ext.as_deref()).is_some()
                || thumb_path(base_dir, hash).is_file()
            {
                return Ok(mem_entry);
            }
        } else {
            return Ok(mem_entry);
        }
    }

    if let Some(database) = db
        && let Ok(Some(db_row)) = database.get_cover_track_index(track_path).await
        && db_row.file_size == file_size
        && db_row.mtime == mtime
    {
        let valid_disk = match db_row.art_hash.as_deref() {
            None => true,
            Some(hash) => {
                find_raw_file(base_dir, hash, db_row.raw_ext.as_deref()).is_some()
                    || thumb_path(base_dir, hash).is_file()
            }
        };
        if valid_disk {
            let entry = CachedTrackEntry {
                file_size: db_row.file_size,
                mtime: db_row.mtime,
                art_hash: db_row.art_hash,
                raw_ext: db_row.raw_ext,
            };
            put_cached_track_in_mem(state, track_path.to_string(), entry.clone());
            return Ok(entry);
        }
    }

    let _permit = state
        .semaphore
        .acquire()
        .await
        .map_err(|e| anyhow!("Cover semaphore closed: {}", e))?;

    let path_owned = track_path.to_string();
    let dir_owned = base_dir.to_path_buf();
    let extracted = run_on_cover_pool(move || {
        let (ext, bytes) = extract_cover_bytes_for_track(&path_owned)?;
        let art_hash = fnv1a_128_bytes(&bytes);
        let meta = ensure_art_files_on_disk(&dir_owned, &art_hash, &ext, &bytes);
        Some((art_hash, ext, meta))
    })
    .await?;

    let (art_hash, raw_ext, extracted_meta) = match extracted {
        Some((hash, ext, meta)) => (Some(hash), Some(ext), meta),
        None => (None, None, None),
    };

    let entry = CachedTrackEntry {
        file_size,
        mtime,
        art_hash: art_hash.clone(),
        raw_ext: raw_ext.clone(),
    };
    put_cached_track_in_mem(state, track_path.to_string(), entry.clone());

    if let Some(database) = db {
        let _ = database
            .upsert_cover_track_index(&CoverTrackIndexRow {
                track_path: track_path.to_string(),
                file_size,
                mtime,
                art_hash: art_hash.clone(),
                raw_ext: raw_ext.clone(),
            })
            .await;

        if let (Some(hash), Some((w, h, seed))) = (art_hash, extracted_meta) {
            let cached_meta = CachedArtMeta {
                width: Some(w),
                height: Some(h),
                seed_hex: seed.clone(),
            };
            put_cached_meta_in_mem(state, hash.clone(), cached_meta);
            let _ = database
                .upsert_cover_art_meta(&CoverArtMetaRow {
                    art_hash: hash,
                    width: Some(i64::from(w)),
                    height: Some(i64::from(h)),
                    seed_hex: seed,
                })
                .await;
        }
    } else if let (Some(hash), Some((w, h, seed))) = (art_hash, extracted_meta) {
        put_cached_meta_in_mem(
            state,
            hash,
            CachedArtMeta {
                width: Some(w),
                height: Some(h),
                seed_hex: seed,
            },
        );
    }

    Ok(entry)
}

async fn resolve_art_meta(
    art_hash: &str,
    raw_ext: Option<&str>,
    base_dir: &Path,
    state: &CoverState,
    db: Option<&DB>,
) -> CachedArtMeta {
    if let Some(mem) = get_cached_meta_in_mem(state, art_hash) {
        return mem;
    }

    if let Some(database) = db
        && let Ok(Some(row)) = database.get_cover_art_meta(art_hash).await
    {
        let meta = CachedArtMeta {
            width: row.width.and_then(|v| u32::try_from(v).ok()),
            height: row.height.and_then(|v| u32::try_from(v).ok()),
            seed_hex: row.seed_hex,
        };
        put_cached_meta_in_mem(state, art_hash.to_string(), meta.clone());
        return meta;
    }

    let hash_owned = art_hash.to_string();
    let ext_owned = raw_ext.map(ToString::to_string);
    let dir_owned = base_dir.to_path_buf();

    if let Ok(Some((w, h, seed))) = run_on_cover_pool(move || {
        ensure_thumb_from_raw(&dir_owned, &hash_owned, ext_owned.as_deref())
    })
    .await
    {
        let meta = CachedArtMeta {
            width: Some(w),
            height: Some(h),
            seed_hex: seed.clone(),
        };
        put_cached_meta_in_mem(state, art_hash.to_string(), meta.clone());
        if let Some(database) = db {
            let _ = database
                .upsert_cover_art_meta(&CoverArtMetaRow {
                    art_hash: art_hash.to_string(),
                    width: Some(i64::from(w)),
                    height: Some(i64::from(h)),
                    seed_hex: seed,
                })
                .await;
        }
        return meta;
    }

    CachedArtMeta {
        width: None,
        height: None,
        seed_hex: None,
    }
}

async fn resolve_cover_info(
    track_path: &str,
    size: CoverSize,
    use_upscaled: bool,
    base_dir: &Path,
    state: &CoverState,
    db: Option<&DB>,
) -> AnyResult<Option<CoverInfo>> {
    let entry = load_or_extract_track_index(track_path, base_dir, state, db).await?;
    let Some(art_hash) = entry.art_hash else {
        return Ok(None);
    };

    let raw_ext = entry.raw_ext.clone();
    let dir_owned = base_dir.to_path_buf();
    let hash_owned = art_hash.clone();
    let ext_owned = raw_ext.clone();
    let selected = run_on_cover_pool(move || {
        select_cover_path_for_tier(&dir_owned, &hash_owned, ext_owned.as_deref(), size, use_upscaled)
    })
    .await?;

    let Some((file_path, is_upscaled)) = selected else {
        return Ok(None);
    };

    let meta = resolve_art_meta(&art_hash, raw_ext.as_deref(), base_dir, state, db).await;

    let Some(path_str) = file_path.to_str().map(ToString::to_string) else {
        return Ok(None);
    };

    Ok(Some(CoverInfo {
        path: path_str,
        art_hash,
        seed_hex: meta.seed_hex,
        width: meta.width,
        height: meta.height,
        is_upscaled,
    }))
}

#[tauri::command]
pub async fn get_cover(
    path: String,
    size: Option<String>,
    config_manager: State<'_, ConfigManager>,
    cover_state: State<'_, CoverState>,
    db_state: State<'_, DBState>,
) -> AnyResult<Option<CoverInfo>> {
    let use_upscaled = config_manager
        .get()
        .map(|c| c.ui_cover_upscaling)
        .unwrap_or(true);
    let cover_size = CoverSize::from_opt(size.as_deref());
    let dir = get_covers_cache_dir();
    let db = db_state.db();
    resolve_cover_info(&path, cover_size, use_upscaled, &dir, &cover_state, Some(&db)).await
}

#[tauri::command]
pub async fn precache_covers(
    paths: Vec<String>,
    cover_state: State<'_, CoverState>,
    db_state: State<'_, DBState>,
) -> AnyResult<usize> {
    let dir = get_covers_cache_dir();
    let unique_paths: Vec<String> = {
        let mut seen = HashSet::with_capacity(paths.len());
        paths
            .into_iter()
            .filter(|p| seen.insert(p.clone()))
            .collect()
    };

    let dir_clone = dir.clone();
    let results = run_on_cover_pool(move || {
        unique_paths
            .into_par_iter()
            .map(|track_path| {
                let (file_size, mtime) = file_signature(&track_path);
                let Some((ext, bytes)) = extract_cover_bytes_for_track(&track_path) else {
                    return (
                        track_path,
                        file_size,
                        mtime,
                        None::<String>,
                        None::<String>,
                        None::<(u32, u32, Option<String>)>,
                    );
                };
                let art_hash = fnv1a_128_bytes(&bytes);
                let meta = ensure_art_files_on_disk(&dir_clone, &art_hash, &ext, &bytes);
                (track_path, file_size, mtime, Some(art_hash), Some(ext), meta)
            })
            .collect::<Vec<_>>()
    })
    .await?;

    let db = db_state.db();
    let mut cached_count = 0usize;
    for (track_path, file_size, mtime, art_hash, raw_ext, meta) in results {
        if art_hash.is_some() {
            cached_count += 1;
        }
        put_cached_track_in_mem(
            &cover_state,
            track_path.clone(),
            CachedTrackEntry {
                file_size,
                mtime,
                art_hash: art_hash.clone(),
                raw_ext: raw_ext.clone(),
            },
        );
        let _ = db
            .upsert_cover_track_index(&CoverTrackIndexRow {
                track_path,
                file_size,
                mtime,
                art_hash: art_hash.clone(),
                raw_ext,
            })
            .await;
        if let (Some(hash), Some((w, h, seed))) = (art_hash, meta) {
            put_cached_meta_in_mem(
                &cover_state,
                hash.clone(),
                CachedArtMeta {
                    width: Some(w),
                    height: Some(h),
                    seed_hex: seed.clone(),
                },
            );
            let _ = db
                .upsert_cover_art_meta(&CoverArtMetaRow {
                    art_hash: hash,
                    width: Some(i64::from(w)),
                    height: Some(i64::from(h)),
                    seed_hex: seed,
                })
                .await;
        }
    }

    Ok(cached_count)
}

#[tauri::command]
pub async fn get_upscaled_cover(
    path: String,
    cover_state: State<'_, CoverState>,
    db_state: State<'_, DBState>,
) -> AnyResult<Option<String>> {
    let dir = get_covers_cache_dir();
    let db = db_state.db();
    let entry = load_or_extract_track_index(&path, &dir, &cover_state, Some(&db)).await?;
    let Some(art_hash) = entry.art_hash else {
        return Ok(None);
    };
    let found = run_on_cover_pool(move || {
        let sr = find_sr_file(&dir, &art_hash)?;
        touch_file_mtime_if_stale(&sr);
        sr.to_str().map(ToString::to_string)
    })
    .await?;
    Ok(found)
}

fn percent_decode_utf8(input: &str) -> Result<String, anyhow::Error> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i + 2 >= bytes.len() {
                return Err(anyhow!("Invalid percent-encoding"));
            }
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3])?;
            let val = u8::from_str_radix(hex, 16)?;
            out.push(val);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    Ok(String::from_utf8(out)?)
}

fn save_upscaled_bytes_to_dir(
    dir: &Path,
    art_hash: &str,
    ext: &str,
    bytes: &[u8],
) -> AnyResult<PathBuf> {
    let norm_ext = match ext.to_ascii_lowercase().as_str() {
        "webp" => "webp",
        "png" => "png",
        _ => return Err(anyhow!("Unsupported upscaled cover extension: {}", ext).into()),
    };
    ensure_cover_subdirs(dir);
    let target = dir.join("sr_v1").join(format!("{}.{}", art_hash, norm_ext));
    fs::write(&target, bytes)?;
    Ok(target)
}

#[tauri::command]
pub async fn save_upscaled_cover(
    request: Request<'_>,
    cover_state: State<'_, CoverState>,
    db_state: State<'_, DBState>,
) -> AnyResult<String> {
    let headers = request.headers();
    let encoded_path = headers
        .get("x-track-path")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| anyhow!("Missing x-track-path header"))?;
    let track_path = percent_decode_utf8(encoded_path)?;
    let ext = headers
        .get("x-ext")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| anyhow!("Missing x-ext header"))?
        .to_string();

    let bytes = match request.body() {
        InvokeBody::Raw(raw) => raw.clone(),
        InvokeBody::Json(_) => return Err(anyhow!("Expected binary cover payload").into()),
    };

    let dir = get_covers_cache_dir();
    let db = db_state.db();
    let entry = load_or_extract_track_index(&track_path, &dir, &cover_state, Some(&db)).await?;
    let art_hash = entry
        .art_hash
        .ok_or_else(|| anyhow!("Track has no cover art to upscale"))?;

    let saved = run_on_cover_pool(move || save_upscaled_bytes_to_dir(&dir, &art_hash, &ext, &bytes))
        .await??;

    saved
        .to_str()
        .map(ToString::to_string)
        .ok_or_else(|| anyhow!("Non-UTF8 cache path").into())
}

fn clear_dir_files_recursive(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            clear_dir_files_recursive(&path);
        } else if path.is_file() {
            let _ = fs::remove_file(path);
        }
    }
}

#[tauri::command]
pub async fn clear_cover_cache(
    cover_state: State<'_, CoverState>,
    db_state: State<'_, DBState>,
) -> AnyResult<()> {
    if let Ok(mut guard) = cover_state.track_index.write() {
        guard.clear();
    }
    if let Ok(mut guard) = cover_state.art_meta.write() {
        guard.clear();
    }
    db_state.db().clear_cover_index().await?;

    let dir = get_covers_cache_dir();
    run_on_cover_pool(move || {
        clear_dir_files_recursive(&dir);
    })
    .await?;

    Ok(())
}

#[derive(Debug)]
struct PruneCandidate {
    path: PathBuf,
    size: u64,
    mtime: SystemTime,
}

fn collect_unpinned_candidates(
    subdir: &Path,
    pinned_hashes: &HashSet<String>,
) -> (u64, Vec<PruneCandidate>) {
    let mut total_size = 0u64;
    let mut candidates = Vec::new();
    let Ok(entries) = fs::read_dir(subdir) else {
        return (0, candidates);
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let size = meta.len();
        total_size += size;
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("");
        if pinned_hashes.contains(stem) {
            continue;
        }
        let mtime = meta.modified().unwrap_or(UNIX_EPOCH);
        candidates.push(PruneCandidate { path, size, mtime });
    }

    candidates.sort_by_key(|c| c.mtime);
    (total_size, candidates)
}

fn prune_covers_dir_with_pins(
    base: &Path,
    pinned_hashes: &HashSet<String>,
    max_full_bytes: u64,
    max_thumb_bytes: u64,
) -> usize {
    let mut removed = 0usize;

    // Clean legacy flat files in cache/covers/
    if let Ok(entries) = fs::read_dir(base) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() && fs::remove_file(&path).is_ok() {
                removed += 1;
            }
        }
    }

    let (sr_size, sr_candidates) = collect_unpinned_candidates(&base.join("sr_v1"), pinned_hashes);
    let (raw_size, raw_candidates) = collect_unpinned_candidates(&base.join("raw"), pinned_hashes);
    let mut combined = sr_size + raw_size;

    if combined > max_full_bytes {
        for cand in sr_candidates.into_iter().chain(raw_candidates) {
            if combined <= max_full_bytes {
                break;
            }
            if fs::remove_file(&cand.path).is_ok() {
                combined = combined.saturating_sub(cand.size);
                removed += 1;
            }
        }
    }

    let (mut thumb_size, thumb_candidates) =
        collect_unpinned_candidates(&base.join("thumb"), pinned_hashes);
    if thumb_size > max_thumb_bytes {
        for cand in thumb_candidates {
            if thumb_size <= max_thumb_bytes {
                break;
            }
            if fs::remove_file(&cand.path).is_ok() {
                thumb_size = thumb_size.saturating_sub(cand.size);
                removed += 1;
            }
        }
    }

    removed
}

/**
 * Module in charge of assisting the UI with cover retrieval
 */
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::<R>::new("cover")
        .invoke_handler(tauri::generate_handler![
            get_cover,
            precache_covers,
            get_upscaled_cover,
            save_upscaled_cover,
            clear_cover_cache
        ])
        .setup(|app_handle, _api| {
            app_handle.manage(CoverState::default());

            let handle = app_handle.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_secs(10)).await;
                let Some(db_state) = handle.try_state::<DBState>() else {
                    return;
                };
                let pinned = match db_state.db().get_pinned_art_hashes().await {
                    Ok(set) => set,
                    Err(err) => {
                        warn!("[CoverPruner] Failed to load pinned hashes: {}", err);
                        return;
                    }
                };
                let dir = get_covers_cache_dir();
                if let Ok(removed) = run_on_cover_pool(move || {
                    prune_covers_dir_with_pins(
                        &dir,
                        &pinned,
                        FULL_CACHE_CAP_BYTES,
                        THUMB_CACHE_CAP_BYTES,
                    )
                })
                .await
                    && removed > 0
                {
                    info!("[CoverPruner] Evicted {} stale cover files", removed);
                }
            });

            Ok(())
        })
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{DynamicImage, Rgb, RgbImage};

    fn make_solid_png(r: u8, g: u8, b: u8, width: u32, height: u32) -> Vec<u8> {
        let img = RgbImage::from_pixel(width, height, Rgb([r, g, b]));
        let dyn_img = DynamicImage::ImageRgb8(img);
        let mut out = Vec::new();
        dyn_img
            .write_to(&mut std::io::Cursor::new(&mut out), image::ImageFormat::Png)
            .expect("encode test png");
        out
    }

    #[tokio::test]
    async fn content_addressed_covers_deduplicate_album_art_and_generate_thumbs() {
        let test_dir = std::env::temp_dir().join(format!(
            "vibe_off_tiered_cover_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&test_dir);
        let album_dir = test_dir.join("album");
        fs::create_dir_all(&album_dir).unwrap();

        let png_bytes = make_solid_png(40, 140, 230, 600, 600);
        fs::write(album_dir.join("cover.png"), &png_bytes).unwrap();
        let track1 = album_dir.join("01.mp3");
        let track2 = album_dir.join("02.mp3");
        let no_cover_dir = test_dir.join("empty");
        fs::create_dir_all(&no_cover_dir).unwrap();
        let track3 = no_cover_dir.join("03.mp3");
        fs::write(&track1, b"fake1").unwrap();
        fs::write(&track2, b"fake2").unwrap();
        fs::write(&track3, b"fake3").unwrap();

        let cache_dir = test_dir.join("cache");
        let state = CoverState::default();

        let info1 = resolve_cover_info(
            track1.to_str().unwrap(),
            CoverSize::Thumb,
            false,
            &cache_dir,
            &state,
            None,
        )
        .await
        .unwrap()
        .expect("track 1 should resolve thumb");

        let info2 = resolve_cover_info(
            track2.to_str().unwrap(),
            CoverSize::Thumb,
            false,
            &cache_dir,
            &state,
            None,
        )
        .await
        .unwrap()
        .expect("track 2 should resolve thumb");

        assert_eq!(info1.art_hash, info2.art_hash);
        assert_eq!(info1.path, info2.path);
        assert!(info1.path.ends_with(".jpg"));
        assert_eq!(info1.width, Some(600));
        assert_eq!(info1.height, Some(600));
        assert!(info1.seed_hex.is_some());

        // Full tier points to raw PNG
        let full1 = resolve_cover_info(
            track1.to_str().unwrap(),
            CoverSize::Full,
            false,
            &cache_dir,
            &state,
            None,
        )
        .await
        .unwrap()
        .expect("full tier");
        assert!(full1.path.contains("raw"));
        assert!(full1.path.ends_with(".png"));

        // Save upscaled sr_v1 and resolve Stage tier
        let saved_sr = save_upscaled_bytes_to_dir(&cache_dir, &info1.art_hash, "webp", b"RIFFwebp")
            .expect("save sr_v1");
        let stage = resolve_cover_info(
            track2.to_str().unwrap(),
            CoverSize::Stage,
            true,
            &cache_dir,
            &state,
            None,
        )
        .await
        .unwrap()
        .expect("stage tier");
        assert!(stage.is_upscaled);
        assert_eq!(PathBuf::from(stage.path), saved_sr);

        // Negative cache for track without cover
        let missing = resolve_cover_info(
            track3.to_str().unwrap(),
            CoverSize::Thumb,
            false,
            &cache_dir,
            &state,
            None,
        )
        .await
        .unwrap();
        assert!(missing.is_none());
        let cached_neg = state
            .track_index
            .read()
            .unwrap()
            .get(track3.to_str().unwrap())
            .cloned()
            .expect("negative entry cached in memory");
        assert!(cached_neg.art_hash.is_none());

        let _ = fs::remove_dir_all(&test_dir);
    }

    #[test]
    fn lru_pruner_respects_pinned_hashes_and_evicts_sr_before_raw() {
        let test_dir = std::env::temp_dir().join(format!(
            "vibe_off_prune_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&test_dir);
        ensure_cover_subdirs(&test_dir);

        // Legacy flat file
        fs::write(test_dir.join("legacy.jpg"), vec![1u8; 16]).unwrap();

        let pinned_hash = "pinnedhash";
        let unpinned_hash = "unpinnedhash";
        fs::write(test_dir.join("sr_v1").join(format!("{}.webp", pinned_hash)), vec![2u8; 100]).unwrap();
        fs::write(test_dir.join("sr_v1").join(format!("{}.webp", unpinned_hash)), vec![3u8; 100]).unwrap();
        fs::write(test_dir.join("raw").join(format!("{}.jpg", unpinned_hash)), vec![4u8; 100]).unwrap();
        fs::write(test_dir.join("thumb").join(format!("{}.jpg", unpinned_hash)), vec![5u8; 50]).unwrap();

        let mut pinned = HashSet::new();
        pinned.insert(pinned_hash.to_string());

        let removed = prune_covers_dir_with_pins(&test_dir, &pinned, 200, 1024);
        assert_eq!(removed, 2); // legacy.jpg + unpinned sr_v1
        assert!(test_dir.join("sr_v1").join(format!("{}.webp", pinned_hash)).is_file());
        assert!(!test_dir.join("sr_v1").join(format!("{}.webp", unpinned_hash)).is_file());
        assert!(test_dir.join("raw").join(format!("{}.jpg", unpinned_hash)).is_file());
        assert!(test_dir.join("thumb").join(format!("{}.jpg", unpinned_hash)).is_file());

        let _ = fs::remove_dir_all(&test_dir);
    }
}
