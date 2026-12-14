use std::fs;
use std::path::PathBuf;
use std::str::FromStr;
use std::time::UNIX_EPOCH;

use base64::prelude::{BASE64_STANDARD, Engine as _};
use lofty::file::TaggedFileExt;
use lofty::picture::{MimeType, PictureType};
use tauri::Runtime;
use tauri::plugin::{Builder, TauriPlugin};

use crate::libs::error::AnyResult;
use crate::libs::utils::scan_dir;
use crate::plugins::config::get_cache_dir;

const SUPPORTED_COVER_EXTENSIONS: [&str; 5] = ["png", "jpg", "jpeg", "bmp", "gif"];
const SUPPORTED_COVER_NAMES: [&str; 5] = ["album", "albumart", "folder", "cover", "front"];

fn get_covers_cache_dir() -> PathBuf {
    let dir = get_cache_dir().join("covers");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn fnv1a_128(input: &str) -> String {
    let mut hash: u128 = 0x6c62272e07bb0142_62b821756295c58d;
    let prime: u128 = 0x0000000001000000_000000000000013b;
    for byte in input.as_bytes() {
        hash ^= *byte as u128;
        hash = hash.wrapping_mul(prime);
    }
    format!("{:032x}", hash)
}

fn cache_key_for_path(path: &str) -> String {
    let meta = fs::metadata(path).ok();
    let len = meta.as_ref().map(|m| m.len()).unwrap_or(0);
    let mtime = meta
        .as_ref()
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);
    fnv1a_128(&format!("{}|{}|{}", path, len, mtime))
}

fn find_cached_cover(cache_key: &str) -> Option<PathBuf> {
    let dir = get_covers_cache_dir();
    for ext in ["png", "jpg", "webp", "bmp", "gif"] {
        let candidate = dir.join(format!("{}.{}", cache_key, ext));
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
        _ => return None,
    };

    Some((ext, cover.data().to_vec()))
}

fn write_cover_to_cache(cache_key: &str, ext: &str, bytes: &[u8]) -> Option<PathBuf> {
    let target = get_covers_cache_dir().join(format!("{}.{}", cache_key, ext));
    if fs::write(&target, bytes).is_ok() {
        Some(target)
    } else {
        None
    }
}

fn get_cover_from_id3(path: String) -> Option<String> {
    let key = cache_key_for_path(&path);
    if let Some(cached) = find_cached_cover(&key) {
        return cached.to_str().map(|s| s.to_string());
    }

    let (ext, data) = extract_embedded_cover_bytes(&path)?;
    if let Some(cached) = write_cover_to_cache(&key, ext, &data) {
        return cached.to_str().map(|s| s.to_string());
    }

    let cover_base64 = BASE64_STANDARD.encode(&data);
    Some(format!("data:{};base64,{}", ext, cover_base64))
}

fn get_cover_from_filesystem(path: String) -> Option<String> {
    let dir_path = PathBuf::from_str(&path).ok()?.parent()?.to_path_buf();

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

    let key = cache_key_for_path(&path);
    if let Some(cached) = find_cached_cover(&key) {
        return cached.to_str().map(|s| s.to_string());
    }

    if let (Some(ext), Ok(bytes)) = (
        found.extension().and_then(|s| s.to_str()),
        fs::read(&found),
    ) {
        let norm_ext = if ext.eq_ignore_ascii_case("jpeg") {
            "jpg"
        } else {
            ext
        };
        if let Some(cached) = write_cover_to_cache(&key, norm_ext, &bytes) {
            return cached.to_str().map(|s| s.to_string());
        }
    }

    found.to_str().map(|s| s.to_string())
}

#[tauri::command]
pub async fn get_cover(path: String) -> AnyResult<Option<String>> {
    // 1. Try to get the Cover from the ID3 tag (or app-local cache)
    match get_cover_from_id3(path.clone()) {
        Some(path) => Ok(Some(path)),
        // 2. Cover was not found, so let's fallback to scanning the directory
        // for a valid cover file (and mirroring to app-local cache)
        None => Ok(get_cover_from_filesystem(path)),
    }
}

#[tauri::command]
pub async fn precache_covers(paths: Vec<String>) -> AnyResult<usize> {
    let mut cached_count = 0usize;
    for path in paths {
        if get_cover(path).await?.is_some() {
            cached_count += 1;
        }
    }
    Ok(cached_count)
}

#[tauri::command]
pub async fn clear_cover_cache() -> AnyResult<()> {
    let dir = get_covers_cache_dir();
    if dir.exists() {
        for entry in fs::read_dir(&dir)? {
            let entry = entry?;
            let path = entry.path();
            if path.is_file() {
                let _ = fs::remove_file(path);
            }
        }
    }
    Ok(())
}

/**
 * Module in charge of assisting the UI with cover retrieval
 */
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::<R>::new("cover")
        .invoke_handler(tauri::generate_handler![
            get_cover,
            precache_covers,
            clear_cover_cache
        ])
        .build()
}
