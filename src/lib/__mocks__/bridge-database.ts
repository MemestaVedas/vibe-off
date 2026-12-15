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
} from '../../generated/typings';
import type { DatabaseBridgeInterface } from '../bridge-database';

// Thank you Pixabay for the copyright-free tracks
const MOCK_TRACKS: Array<Track> = [
  {
    id: '0',
    title: 'Whiskey Blues',
    artists: ['Captain_Sleepy'],
    album: 'Another Album',
    duration: 300,
    album_artist: 'Captain_Sleepy',
    year: 2025,
    disk_no: 1,
    disk_of: 1,
    track_no: 1,
    track_of: 1,
    genres: ['rock', 'blues'],
    path: '/whiskey-blues.mp3',
    is_compilation: false,
    sample_rate: 44100,
    bit_depth: null,
    bitrate: 320,
    format_label: 'MP3 · 320 kbps',
    is_lossless: false,
    is_hires: false,
    isrc: null,
    lyrics: null,
    title_romaji: '',
    album_romaji: '',
    album_artist_romaji: '',
    artists_romaji: [],
  },
  {
    id: '1',
    title: 'Majestic Blues',
    artists: ['Desicomix07'],
    album: 'Pixabay',
    duration: 300,
    album_artist: 'Desicomix07',
    year: 2025,
    disk_no: 1,
    disk_of: 1,
    track_no: 1,
    track_of: 2,
    genres: ['blues'],
    path: '/majestic-blues.mp3',
    is_compilation: false,
    sample_rate: 44100,
    bit_depth: null,
    bitrate: 320,
    format_label: 'MP3 · 320 kbps',
    is_lossless: false,
    is_hires: false,
    isrc: null,
    lyrics: null,
    title_romaji: '',
    album_romaji: '',
    album_artist_romaji: '',
    artists_romaji: [],
  },
  {
    id: '2',
    title: 'Romantic Blues',
    artists: ['Jean-Paul-V'],
    album: 'Pixabay',
    duration: 300,
    album_artist: 'Jean-Paul-V',
    year: 2025,
    disk_no: 1,
    disk_of: 1,
    track_no: 2,
    track_of: 2,
    genres: ['blues'],
    path: '/romantic-blues.mp3',
    is_compilation: false,
    sample_rate: 44100,
    bit_depth: null,
    bitrate: 320,
    format_label: 'MP3 · 320 kbps',
    is_lossless: false,
    is_hires: false,
    isrc: null,
    lyrics: null,
    title_romaji: '',
    album_romaji: '',
    album_artist_romaji: '',
    artists_romaji: [],
  },
];

// Weirdly, when using a class property, accessing it is extremely slow. No idea why. May be a webkit issue.
let tracks: Array<Track> = [];

class DatabaseBridge implements DatabaseBridgeInterface {
  async getAllTracks(): Promise<Array<Track>> {
    return tracks;
  }

  async getTracks(trackIDs: Array<string>): Promise<Array<Track>> {
    return tracks.filter((track) => trackIDs.includes(track.id));
  }

  async searchTracks(query: string): Promise<Array<Track>> {
    const needle = query.trim().toLowerCase();

    if (needle === '') {
      return [];
    }

    return tracks.filter((track) =>
      [
        track.title,
        track.title_romaji,
        track.album,
        track.album_romaji,
        track.album_artist,
        track.album_artist_romaji,
        ...track.artists,
        ...(track.artists_romaji ?? []),
      ].some((value) => value.toLowerCase().includes(needle)),
    );
  }

  async updateTrack(_track: Track): Promise<Track> {
    return {} as Track;
  }

  async removeTracks(_trackIDs: Array<string>): Promise<Array<Track>> {
    return [];
  }

  async importTracks(
    _importPaths: Array<string>,
    _refresh = false,
  ): Promise<ScanResult> {
    tracks = MOCK_TRACKS;

    return {
      playlist_count: 0,
      track_count: 0,
      playlist_failures: 0,
      track_failures: 0,
    };
  }

  async cancelScan(): Promise<void> {
    return;
  }

  async getTrackLyrics(_trackID: string): Promise<TrackLyrics | null> {
    return null;
  }

  async getAllArtists(): Promise<Array<string>> {
    return [];
  }

  async getArtistTracks(_artist: string): Promise<Array<TrackGroup>> {
    return [];
  }

  async hasCompilations(): Promise<boolean> {
    return false;
  }

  async getCompilationAlbums(): Promise<Array<TrackGroup>> {
    return [];
  }

  async getAllPlaylists(): Promise<Array<Playlist>> {
    return [];
  }

  async getPlaylist(_id: string): Promise<Playlist> {
    return {
      id: '0',
      name: 'test playlist',
      tracks: [],
      import_path: null,
    };
  }

  async createPlaylist(_name: string, _ids: Array<string>): Promise<Playlist> {
    return this.getPlaylist('0');
  }

  async renamePlaylist(_id: string, _name: string): Promise<Playlist> {
    return this.getPlaylist('0');
  }

  async setPlaylistTracks(
    _id: string,
    _tracks: Array<string>,
  ): Promise<Playlist> {
    return this.getPlaylist('0');
  }

  async exportPlaylist(_id: string): Promise<void> {
    return;
  }

  async deletePlaylist(_id: string): Promise<void> {
    return;
  }

  async getFavouriteTracks(): Promise<Array<FavouriteTrack>> {
    return [];
  }

  async toggleFavouriteTrack(_trackID: string): Promise<boolean> {
    return true;
  }

  async getFavouriteArtists(): Promise<Array<FavouriteArtist>> {
    return [];
  }

  async toggleFavouriteArtist(_artistName: string): Promise<boolean> {
    return true;
  }

  async markArtistCached(_artistName: string): Promise<void> {
    return;
  }

  async getAppCache(): Promise<Array<AppCacheEntry>> {
    return [];
  }

  async upsertAppCacheBatch(
    _entries: Array<AppCacheEntryInput>,
  ): Promise<void> {
    return;
  }

  async clearAppCache(): Promise<void> {
    return;
  }

  async getPlaybackSession(): Promise<PlaybackSession | null> {
    return null;
  }

  async savePlaybackSession(_session: PlaybackSessionInput): Promise<void> {
    return;
  }

  async reset(): Promise<string | null> {
    return null;
  }
}

export default new DatabaseBridge();
