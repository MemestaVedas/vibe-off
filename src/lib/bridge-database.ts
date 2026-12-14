import { invoke } from '@tauri-apps/api/core';
import { info } from '@tauri-apps/plugin-log';

import type {
  AppCacheEntry,
  AppCacheEntryInput,
  FavouriteArtist,
  FavouriteTrack,
  PlaybackSession,
  PlaybackSessionInput,
  Playlist,
  ScanResult,
  Track,
  TrackGroup,
  TrackLyrics,
} from '../generated/typings';

export interface DatabaseBridgeInterface {
  getAllTracks(): Promise<Array<Track>>;
  getTracks(trackIDs: Array<string>): Promise<Array<Track>>;
  searchTracks(query: string, limit?: number): Promise<Array<Track>>;
  updateTrack(track: Track): Promise<Track>;
  removeTracks(trackIDs: Array<string>): Promise<Array<Track>>;
  importTracks(
    importPaths: Array<string>,
    refresh?: boolean,
  ): Promise<ScanResult>;
  cancelScan(): Promise<void>;
  getTrackLyrics(trackID: string): Promise<TrackLyrics | null>;
  getAllArtists(): Promise<Array<string>>;
  getArtistTracks(artist: string): Promise<Array<TrackGroup>>;
  hasCompilations(): Promise<boolean>;
  getCompilationAlbums(): Promise<Array<TrackGroup>>;
  getAllPlaylists(): Promise<Array<Playlist>>;
  getPlaylist(id: string): Promise<Playlist>;
  createPlaylist(name: string, ids: Array<string>): Promise<Playlist>;
  renamePlaylist(id: string, name: string): Promise<Playlist>;
  setPlaylistTracks(id: string, tracks: Array<string>): Promise<Playlist>;
  exportPlaylist(id: string): Promise<void>;
  deletePlaylist(id: string): Promise<void>;
  getFavouriteTracks(): Promise<Array<FavouriteTrack>>;
  toggleFavouriteTrack(trackID: string): Promise<boolean>;
  getFavouriteArtists(): Promise<Array<FavouriteArtist>>;
  toggleFavouriteArtist(artistName: string): Promise<boolean>;
  markArtistCached(artistName: string): Promise<void>;
  getAppCache(): Promise<Array<AppCacheEntry>>;
  upsertAppCacheBatch(entries: Array<AppCacheEntryInput>): Promise<void>;
  clearAppCache(): Promise<void>;
  getPlaybackSession(): Promise<PlaybackSession | null>;
  savePlaybackSession(session: PlaybackSessionInput): Promise<void>;
  reset(): Promise<string | null>;
}

/**
 * Bridge for the UI to communicate with the backend and manipulate the Database.
 * Grouped here so they're easier to mock in E2E tests.
 */
class DatabaseBridge implements DatabaseBridgeInterface {
  // ---------------------------------------------------------------------------
  // Library read/write actions
  // ---------------------------------------------------------------------------

  @LogExecutionTime
  async getAllTracks(): Promise<Array<Track>> {
    return invoke<Array<Track>>('plugin:database|get_all_tracks');
  }

  @LogExecutionTime
  async getTracks(trackIDs: Array<string>): Promise<Array<Track>> {
    return invoke('plugin:database|get_tracks', {
      ids: trackIDs,
    });
  }

  @LogExecutionTime
  async searchTracks(query: string, limit = 100): Promise<Array<Track>> {
    return invoke('plugin:database|search_tracks', {
      query,
      limit,
    });
  }

  @LogExecutionTime
  async updateTrack(track: Track): Promise<Track> {
    return invoke('plugin:database|update_track', {
      track,
    });
  }

  @LogExecutionTime
  async removeTracks(trackIDs: Array<string>): Promise<Array<Track>> {
    return invoke('plugin:database|remove_tracks', {
      ids: trackIDs,
    });
  }

  @LogExecutionTime
  async importTracks(
    importPaths: Array<string>,
    refresh = false,
  ): Promise<ScanResult> {
    return invoke('plugin:database|scan_library', {
      importPaths,
      refresh,
    });
  }

  @LogExecutionTime
  async cancelScan(): Promise<void> {
    return invoke('plugin:database|cancel_scan');
  }

  @LogExecutionTime
  async getTrackLyrics(trackID: string): Promise<TrackLyrics | null> {
    return invoke('plugin:database|get_track_lyrics', {
      trackId: trackID,
    });
  }

  @LogExecutionTime
  async getAllArtists(): Promise<Array<string>> {
    return invoke('plugin:database|get_artists');
  }

  @LogExecutionTime
  async getArtistTracks(artist: string): Promise<Array<TrackGroup>> {
    return invoke('plugin:database|get_artist_tracks', { artist });
  }

  @LogExecutionTime
  async hasCompilations(): Promise<boolean> {
    return invoke('plugin:database|has_compilations');
  }

  @LogExecutionTime
  async getCompilationAlbums(): Promise<Array<TrackGroup>> {
    return invoke('plugin:database|get_compilation_albums');
  }

  // ---------------------------------------------------------------------------
  // Playlists read/write actions
  // ---------------------------------------------------------------------------

  @LogExecutionTime
  async getAllPlaylists(): Promise<Array<Playlist>> {
    return invoke('plugin:database|get_all_playlists');
  }

  @LogExecutionTime
  async getPlaylist(id: string): Promise<Playlist> {
    return invoke('plugin:database|get_playlist', {
      id,
    });
  }

  @LogExecutionTime
  async createPlaylist(name: string, ids: Array<string>): Promise<Playlist> {
    return invoke('plugin:database|create_playlist', {
      name,
      ids,
    });
  }

  @LogExecutionTime
  async renamePlaylist(id: string, name: string): Promise<Playlist> {
    return invoke('plugin:database|rename_playlist', {
      id,
      name,
    });
  }

  @LogExecutionTime
  async setPlaylistTracks(
    id: string,
    tracks: Array<string>,
  ): Promise<Playlist> {
    return invoke('plugin:database|set_playlist_tracks', {
      id,
      tracks,
    });
  }

  @LogExecutionTime
  async exportPlaylist(id: string): Promise<void> {
    return invoke('plugin:database|export_playlist', {
      id,
    });
  }

  @LogExecutionTime
  async deletePlaylist(id: string): Promise<void> {
    return invoke('plugin:database|delete_playlist', {
      id,
    });
  }

  // ---------------------------------------------------------------------------
  // Favourites, App Cache & Playback Session
  // ---------------------------------------------------------------------------

  @LogExecutionTime
  async getFavouriteTracks(): Promise<Array<FavouriteTrack>> {
    return invoke('plugin:database|get_favourite_tracks');
  }

  @LogExecutionTime
  async toggleFavouriteTrack(trackID: string): Promise<boolean> {
    return invoke('plugin:database|toggle_favourite_track', {
      trackId: trackID,
    });
  }

  @LogExecutionTime
  async getFavouriteArtists(): Promise<Array<FavouriteArtist>> {
    return invoke('plugin:database|get_favourite_artists');
  }

  @LogExecutionTime
  async toggleFavouriteArtist(artistName: string): Promise<boolean> {
    return invoke('plugin:database|toggle_favourite_artist', {
      artistName,
    });
  }

  @LogExecutionTime
  async markArtistCached(artistName: string): Promise<void> {
    return invoke('plugin:database|mark_artist_cached', {
      artistName,
    });
  }

  @LogExecutionTime
  async getAppCache(): Promise<Array<AppCacheEntry>> {
    return invoke('plugin:database|get_app_cache');
  }

  @LogExecutionTime
  async upsertAppCacheBatch(entries: Array<AppCacheEntryInput>): Promise<void> {
    return invoke('plugin:database|upsert_app_cache_batch', {
      entries,
    });
  }

  @LogExecutionTime
  async clearAppCache(): Promise<void> {
    return invoke('plugin:database|clear_app_cache');
  }

  @LogExecutionTime
  async getPlaybackSession(): Promise<PlaybackSession | null> {
    return invoke('plugin:database|get_playback_session');
  }

  @LogExecutionTime
  async savePlaybackSession(session: PlaybackSessionInput): Promise<void> {
    return invoke('plugin:database|save_playback_session', {
      session,
    });
  }

  // ---------------------------------------------------------------------------
  // Common
  // ---------------------------------------------------------------------------
  @LogExecutionTime
  async reset(): Promise<string | null> {
    return invoke('plugin:database|reset');
  }
}

export default new DatabaseBridge();

/**
 * Helpers to compute the time it takes to execute a DatabaseBridge method.
 */
function LogExecutionTime<This, Args extends unknown[], Return>(
  originalMethod: (this: This, ...args: Args) => Promise<Return>,
  context: ClassMethodDecoratorContext<
    This,
    (this: This, ...args: Args) => Promise<Return>
  >,
) {
  return async function Decorator(this: This, ...args: Args): Promise<Return> {
    const startTime = Date.now();
    const result = await originalMethod.apply(this, args);
    info(
      `[DatabaseBridge] ${String(context.name)} (${Date.now() - startTime}ms)`,
    );
    return result;
  };
}
