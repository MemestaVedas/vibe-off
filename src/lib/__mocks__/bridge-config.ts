import type { Config } from '../../generated/typings';

export const MOCK_CONFIG: Config = {
  language: 'en',
  theme: 'light',
  ui_accent_color: null,
  audio_volume: 1.0,
  audio_playback_rate: 1.0,
  audio_follow_playing_track: false,
  audio_muted: false,
  audio_shuffle: false,
  audio_repeat: 'None',
  default_view: 'Library',
  library_sort_by: 'Artist',
  library_sort_order: 'Asc',
  library_folders: ['/home/user/music'],
  library_autorefresh: false,
  sleepblocker: false,
  auto_update_checker: true,
  notifications: false,
  track_view_density: 'normal',
  menu_bar_visible: false,
  quick_search_mic_enabled: true,
  quick_search_hint_seen: false,
  ui_smooth_scrolling: true,
  ui_remember_position: true,
  ui_zoom: 1.0,
  ui_cover_upscaling: true,
  queue_exclude_off_vocal: false,
  ui_reduced_motion: false,
  lyrics_network_enabled: true,
  lyrics_provider_order: ['lrclib', 'netease', 'fandom'],
  lyrics_disabled_providers: ['fandom'],
  lyrics_timeout_ms: 4000,
  lyrics_cache_lyrics: true,
  lyrics_cache_romaji: true,
  lyrics_cache_translation: true,
  lyrics_cache_max_mb: 100,
  lyrics_display_mode: 'original',
  translation_target_lang: 'en',
  translation_google_api_key: null,
  translation_custom_endpoint: null,
  romaji_endpoint: null,
  song_dna_musicbrainz_enabled: true,
  metadata_display_mode: 'original_romaji',
};

/**
 * Config Bridge for the UI to communicate with the backend.
 * Grouped here so they're easier to mock in E2E tests.
 */
const ConfigBridge = {
  config: {
    ...MOCK_CONFIG,
  },

  /**
   * Get the initial value of the config at the time of instantiation.
   * Should only be used when starting the app.
   */
  getInitial: (key: keyof typeof MOCK_CONFIG) => {
    return MOCK_CONFIG[key];
  },

  async getAll(): Promise<Config> {
    return this.config;
  },

  async getCacheDir(): Promise<string> {
    return '/tmp/vibe-off-cache';
  },

  async get<T extends keyof Config>(key: T): Promise<Config[T]> {
    const config = await this.getAll();
    return config[key];
  },

  async set<T extends keyof Config>(key: T, value: Config[T]): Promise<void> {
    this.config[key] = value;
    return;
  },
};

export default ConfigBridge;
