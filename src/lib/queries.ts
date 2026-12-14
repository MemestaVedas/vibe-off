import CastBridge from './bridge-cast';
import ConfigBridge from './bridge-config';
import DatabaseBridge from './bridge-database';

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
      ? DatabaseBridge.getTrackLyrics(trackID)
      : Promise.resolve(null),
  enabled: trackID != null,
  staleTime: 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
});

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
