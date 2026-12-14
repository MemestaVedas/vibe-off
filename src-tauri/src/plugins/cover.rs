use std::fs;
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::time::UNIX_EPOCH;

use anyhow::anyhow;
use base64::prelude::{BASE64_STANDARD, Engine as _};
use lofty::file::TaggedFileExt;
use lofty::picture::{MimeType, PictureType};
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Runtime, State};

use crate::libs::error::AnyResult;
use crate::libs::utils::scan_dir;
use crate::plugins::config::{ConfigManager, get_cache_dir};

const SUPPORTED_COVER_EXTENSIONS: [&str; 5] = ["png", "jpg", "jpeg", "bmp", "gif"];
const SUPPORTED_COVER_NAMES: [&str; 5] = ["album", "albumart", "folder", "cover", "front"];

fn get_covers_cache_dir() -> PathBuf {
    let dir = get_cache_dir().join("covers");
    let _ = fs::create_dir_all(&dir);
    dir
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

fn fnv1a_128(input: &str) -> String {
    fnv1a_128_bytes(input.as_bytes())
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

fn find_cached_cover_in_dir(dir: &Path, cache_key: &str) -> Option<PathBuf> {
    for ext in ["png", "jpg", "webp", "bmp", "gif"] {
        let candidate = dir.join(format!("{}.{}", cache_key, ext));
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn find_cached_cover(cache_key: &str) -> Option<PathBuf> {
    let dir = get_covers_cache_dir();
    find_cached_cover_in_dir(&dir, cache_key)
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

fn resolve_cover(path: String, use_upscaled: bool) -> Option<String> {
    let key = cache_key_for_path(&path);
    let dir = get_covers_cache_dir();

    if use_upscaled && let Some(upscaled) = find_cached_upscaled_cover_in_dir(&dir, &key) {
        return upscaled.to_str().map(|s| s.to_string());
    }

    // 1. Try to get the Cover from the ID3 tag (or app-local cache)
    let raw = match get_cover_from_id3(path.clone()) {
        Some(cover_path) => Some(cover_path),
        // 2. Cover was not found, so let's fallback to scanning the directory
        // for a valid cover file (and mirroring to app-local cache)
        None => get_cover_from_filesystem(path),
    };

    if use_upscaled
        && raw.is_some()
        && let Some(upscaled) = find_cached_upscaled_cover_in_dir(&dir, &key)
    {
        return upscaled.to_str().map(|s| s.to_string());
    }

    raw
}

#[tauri::command]
pub async fn get_cover(
    path: String,
    config_manager: State<'_, ConfigManager>,
) -> AnyResult<Option<String>> {
    let use_upscaled = config_manager
        .get()
        .map(|c| c.ui_cover_upscaling)
        .unwrap_or(true);
    Ok(resolve_cover(path, use_upscaled))
}

#[tauri::command]
pub async fn precache_covers(
    paths: Vec<String>,
    config_manager: State<'_, ConfigManager>,
) -> AnyResult<usize> {
    let use_upscaled = config_manager
        .get()
        .map(|c| c.ui_cover_upscaling)
        .unwrap_or(true);
    let mut cached_count = 0usize;
    for path in paths {
        if resolve_cover(path, use_upscaled).is_some() {
            cached_count += 1;
        }
    }
    Ok(cached_count)
}

fn find_upscaled_by_art_key(dir: &Path, art_key: &str) -> Option<PathBuf> {
    for ext in ["webp", "png"] {
        let candidate = dir.join(format!("sr_v1_art_{}.{}", art_key, ext));
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn find_cached_upscaled_cover_in_dir(dir: &Path, cache_key: &str) -> Option<PathBuf> {
    let ref_path = dir.join(format!("sr_v1_{}.ref", cache_key));
    if ref_path.is_file()
        && let Ok(art_key_raw) = fs::read_to_string(&ref_path)
    {
        let art_key = art_key_raw.trim();
        if !art_key.is_empty()
            && let Some(shared) = find_upscaled_by_art_key(dir, art_key)
        {
            return Some(shared);
        }
    }

    for ext in ["webp", "png"] {
        let candidate = dir.join(format!("sr_v1_{}.{}", cache_key, ext));
        if candidate.is_file() {
            return Some(candidate);
        }
    }

    if let Some(raw_path) = find_cached_cover_in_dir(dir, cache_key)
        && let Ok(raw_bytes) = fs::read(&raw_path)
    {
        let art_key = fnv1a_128_bytes(&raw_bytes);
        if let Some(shared) = find_upscaled_by_art_key(dir, &art_key) {
            let _ = fs::write(&ref_path, &art_key);
            return Some(shared);
        }
    }

    None
}

fn save_upscaled_cover_to_dir(
    dir: &Path,
    cache_key: &str,
    ext: &str,
    data_base64: &str,
) -> AnyResult<PathBuf> {
    let norm_ext = match ext.to_ascii_lowercase().as_str() {
        "webp" => "webp",
        "png" => "png",
        _ => return Err(anyhow!("Unsupported upscaled cover extension: {}", ext).into()),
    };

    let bytes = BASE64_STANDARD
        .decode(data_base64)
        .map_err(|err| anyhow!("Invalid base64 cover payload: {}", err))?;

    let _ = fs::create_dir_all(dir);

    if let Some(raw_path) = find_cached_cover_in_dir(dir, cache_key)
        && let Ok(raw_bytes) = fs::read(&raw_path)
    {
        let art_key = fnv1a_128_bytes(&raw_bytes);
        let shared_target = dir.join(format!("sr_v1_art_{}.{}", art_key, norm_ext));
        fs::write(&shared_target, bytes)?;
        let _ = fs::write(dir.join(format!("sr_v1_{}.ref", cache_key)), &art_key);
        return Ok(shared_target);
    }

    let target = dir.join(format!("sr_v1_{}.{}", cache_key, norm_ext));
    fs::write(&target, bytes)?;
    Ok(target)
}

#[tauri::command]
pub async fn get_upscaled_cover(path: String) -> AnyResult<Option<String>> {
    let key = cache_key_for_path(&path);
    let dir = get_covers_cache_dir();
    Ok(find_cached_upscaled_cover_in_dir(&dir, &key).and_then(|p| p.to_str().map(|s| s.to_string())))
}

#[tauri::command]
pub async fn save_upscaled_cover(
    path: String,
    ext: String,
    data_base64: String,
) -> AnyResult<String> {
    let key = cache_key_for_path(&path);
    let dir = get_covers_cache_dir();
    let target = save_upscaled_cover_to_dir(&dir, &key, &ext, &data_base64)?;
    target
        .to_str()
        .map(|s| s.to_string())
        .ok_or_else(|| anyhow!("Non-UTF8 cache path").into())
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
            get_upscaled_cover,
            save_upscaled_cover,
            clear_cover_cache
        ])
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upscaled_cover_cache_roundtrip_and_ext_validation() {
        let test_dir = std::env::temp_dir().join(format!(
            "vibe_off_cover_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&test_dir);

        let key = "abc123";
        assert!(find_cached_upscaled_cover_in_dir(&test_dir, key).is_none());

        let invalid = save_upscaled_cover_to_dir(&test_dir, key, "exe", "AAAA");
        assert!(invalid.is_err());

        let payload = BASE64_STANDARD.encode(b"RIFFfakewebp");
        let saved = save_upscaled_cover_to_dir(&test_dir, key, "webp", &payload)
            .expect("should save valid webp payload");
        assert!(saved.is_file());

        let found = find_cached_upscaled_cover_in_dir(&test_dir, key)
            .expect("should find cached upscaled cover");
        assert_eq!(found, saved);

        let _ = fs::remove_dir_all(&test_dir);
    }

    #[test]
    fn upscaled_cover_shares_hd_asset_across_same_album_art_bytes() {
        let test_dir = std::env::temp_dir().join(format!(
            "vibe_off_cover_dedup_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&test_dir);
        fs::create_dir_all(&test_dir).expect("create temp test dir");

        let track1_key = "track_one_key";
        let track2_key = "track_two_key";
        let raw_cover_bytes = b"identical-album-cover-bytes";

        fs::write(test_dir.join(format!("{}.jpg", track1_key)), raw_cover_bytes)
            .expect("write raw cover for track 1");
        fs::write(test_dir.join(format!("{}.jpg", track2_key)), raw_cover_bytes)
            .expect("write raw cover for track 2");

        let hd_payload = BASE64_STANDARD.encode(b"RIFFhdwebpdata");
        let saved = save_upscaled_cover_to_dir(&test_dir, track1_key, "webp", &hd_payload)
            .expect("should save shared art-key webp");

        let file_name = saved
            .file_name()
            .and_then(|n| n.to_str())
            .expect("utf8 filename");
        assert!(file_name.starts_with("sr_v1_art_"));
        assert!(test_dir.join(format!("sr_v1_{}.ref", track1_key)).is_file());

        let found_for_track2 = find_cached_upscaled_cover_in_dir(&test_dir, track2_key)
            .expect("track 2 should resolve to shared HD cover");
        assert_eq!(found_for_track2, saved);
        assert!(test_dir.join(format!("sr_v1_{}.ref", track2_key)).is_file());

        let _ = fs::remove_dir_all(&test_dir);
    }
}
