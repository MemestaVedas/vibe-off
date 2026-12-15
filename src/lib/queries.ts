import CastBridge from './bridge-cast';
import ConfigBridge from './bridge-config';
import DatabaseBridge from './bridge-database';
import LyricsBridge from './bridge-lyrics';

export const allTracksQuery = {
  queryKey: ['all_tracks'],
  queryFn: () => DatabaseBridge.getAllTracks(),
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};

export const allPlaylistsQuery = {
  queryKey: ['all_playlists'],
  queryFn: () => DatabaseBridge.getAllPlaylists(),
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};

export const searchTracksQuery = (query: string) => ({
  queryKey: ['search_tracks', query],
  queryFn: () => DatabaseBridge.searchTracks(query),
  staleTime: 30_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
});

export const trackLyricsQuery = (trackID: string | null) => ({
  queryKey: ['track_lyrics', trackID],
  queryFn: () =>
    trackID != null
      ? LyricsBridge.resolveLyrics(trackID, true).then((res) =>
          res
            ? {
                source: res.source,
                text: res.text,
                synced: res.synced,
                provider: res.provider,
                format: res.format,
                contentHash: res.contentHash,
                isUserEdited: res.isUserEdited,
                fromCache: res.fromCache,
              }
            : DatabaseBridge.getTrackLyrics(trackID),
        )
      : Promise.resolve(null),
  enabled: trackID != null,
  staleTime: 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
});

export const trackRomajiQuery = (
  contentHash: string | null,
  lines: string[],
  enabled: boolean,
) => ({
  queryKey: ['track_romaji', contentHash],
  queryFn: () =>
    contentHash != null && lines.length > 0
      ? LyricsBridge.getRomaji(contentHash, lines, true)
      : Promise.resolve(null),
  enabled: enabled && contentHash != null && lines.length > 0,
  staleTime: 300_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
});

export const trackTranslationQuery = (
  contentHash: string | null,
  lines: string[],
  targetLang: string,
  enabled: boolean,
) => ({
  queryKey: ['track_translation', contentHash, targetLang],
  queryFn: () =>
    contentHash != null && lines.length > 0
      ? LyricsBridge.getTranslation(contentHash, lines, targetLang, true)
      : Promise.resolve(null),
  enabled: enabled && contentHash != null && lines.length > 0,
  staleTime: 300_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
});

export const lyricsCacheStatsQuery = {
  queryKey: ['lyrics_cache_stats'],
  queryFn: () => LyricsBridge.getCacheStats(),
  staleTime: 10_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};

export const disabledProvidersQuery = {
  queryKey: ['lyrics_disabled_providers'],
  queryFn: () => LyricsBridge.getDisabledProviders(),
  staleTime: 10_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};

export const castPacksQuery = {
  queryKey: ['cast_packs'],
  queryFn: () => CastBridge.listPacks(),
  staleTime: 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};

export const resolvedTrackCastQuery = (trackID: string | null) => ({
  queryKey: ['resolved_track_cast', trackID],
  queryFn: () =>
    trackID != null ? CastBridge.resolveTrack(trackID) : Promise.resolve(null),
  enabled: trackID != null,
  staleTime: 30_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
});

export const configQuery = {
  queryKey: ['config'],
  queryFn: () => ConfigBridge.getAll(),
  initialData: window.__MUSEEKS_INITIAL_CONFIG,
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};

export const favouriteTracksQuery = {
  queryKey: ['favourite_tracks'],
  queryFn: () => DatabaseBridge.getFavouriteTracks(),
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};

export const favouriteArtistsQuery = {
  queryKey: ['favourite_artists'],
  queryFn: () => DatabaseBridge.getFavouriteArtists(),
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};

export const unitFontProfilesQuery = {
  queryKey: ['unit_font_profiles'],
  queryFn: () => CastBridge.listUnitFontProfiles(),
  staleTime: 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};

export const compilationAlbumsQuery = {
  queryKey: ['compilation_albums'],
  queryFn: () => DatabaseBridge.getCompilationAlbums(),
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};
