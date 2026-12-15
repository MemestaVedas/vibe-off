-- Reset unedited romaji/translation caches and track display romaji polluted by earlier newline-stripping batches
DELETE FROM romaji_cache WHERE is_user_edited = 0;
DELETE FROM translation_cache WHERE is_user_edited = 0;
DELETE FROM metadata_romaji_cache WHERE source != 'manual';

UPDATE tracks
SET title_romaji = '',
    album_romaji = '',
    album_artist_romaji = '',
    artists_romaji = '[]';

INSERT INTO tracks_fts(tracks_fts) VALUES ('rebuild');
