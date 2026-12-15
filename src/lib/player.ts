import { convertFileSrc } from '@tauri-apps/api/core';
import EventEmitter from 'eventemitter3';
import debounce from 'lodash-es/debounce';

import type { Config, Repeat, Track } from '../generated/typings';
import type { QueueOrigin } from '../types/museeks';
import ConfigBridge from './bridge-config';
import { getCover } from './cover';
import { isOffVocalTitle } from './track-identity';
import { logAndNotifyError } from './utils';
import { shuffleTracks } from './utils-player';

interface PlayerOptions {
  playbackRate?: number;
  volume?: number;
  muted?: boolean;
  repeat?: Repeat;
  shuffle?: boolean;
  excludeOffVocal?: boolean;
}

/**
 * Player state that gets emitted on changes
 */
export interface PlayerState {
  queue: Track[];
  queueCursor: number | null;
  queueOrigin: QueueOrigin | null;
  repeat: Repeat;
  shuffle: boolean;
  excludeOffVocal: boolean;
  volume: number;
  muted: boolean;
  isPaused: boolean;
}

/**
 * Events emitted by the Player
 */
export interface PlayerEvents {
  // Playback events
  play: () => void;
  pause: () => void;
  stop: () => void;
  ended: () => void;
  error: (error: MediaError) => void;
  timeupdate: (currentTime: number) => void;
  loadstart: () => void;

  // State change event (for React hooks)
  stateChange: (state: PlayerState) => void;

  // Track change event
  trackChange: (track: Track | null) => void;
}

/**
 * Enhanced Player class that manages both audio playback and queue state.
 * Extends EventEmitter to notify React components of state changes.
 */
class Player extends EventEmitter<PlayerEvents> {
  private readonly audio: HTMLAudioElement;

  // Queue state
  private queue: Track[];
  private oldQueue: Track[]; // Backup for shuffle/unshuffle
  private queueCursor: number | null;
  private queueOrigin: QueueOrigin | null;

  // Playback modes
  private repeat: Repeat;
  private shuffle: boolean;
  private excludeOffVocal: boolean;

  // Cached state for useSyncExternalStore
  private state: PlayerState | null = null;
  private queueVersion = 0;

  constructor(options?: PlayerOptions) {
    super();

    const mergedOptions = {
      playbackRate: 1,
      volume: 1,
      muted: false,
      repeat: 'None' as Repeat,
      shuffle: false,
      excludeOffVocal: false,
      ...options,
    };

    this.audio = new Audio();
    this.queue = [];
    this.oldQueue = [];
    this.queueCursor = null;
    this.queueOrigin = null;
    this.repeat = mergedOptions.repeat;
    this.shuffle = mergedOptions.shuffle;
    this.excludeOffVocal = mergedOptions.excludeOffVocal;

    this.audio.defaultPlaybackRate = mergedOptions.playbackRate;
    this.audio.playbackRate = mergedOptions.playbackRate;
    this.audio.volume = mergedOptions.volume;
    this.audio.muted = mergedOptions.muted;

    this.setupAudioListeners();
    this.setupMediaSession();

    // Bind methods that are used as callbacks
    this.play = this.play.bind(this);
    this.pause = this.pause.bind(this);
    this.playPause = this.playPause.bind(this);
    this.previous = this.previous.bind(this);
    this.next = this.next.bind(this);
    this.stop = this.stop.bind(this);
    this.start = this.start.bind(this);
    this.startFromQueue = this.startFromQueue.bind(this);
    this.addToQueue = this.addToQueue.bind(this);
    this.addNextInQueue = this.addNextInQueue.bind(this);
    this.removeFromQueue = this.removeFromQueue.bind(this);
    this.clearQueue = this.clearQueue.bind(this);
    this.setQueue = this.setQueue.bind(this);
    this.toggleShuffle = this.toggleShuffle.bind(this);
    this.toggleRepeat = this.toggleRepeat.bind(this);
    this.toggleExcludeOffVocal = this.toggleExcludeOffVocal.bind(this);
    this.setExcludeOffVocal = this.setExcludeOffVocal.bind(this);
    this.setTrack = this.setTrack.bind(this);
    this.setCurrentTime = this.setCurrentTime.bind(this);
    this.setVolume = this.setVolume.bind(this);
    this.toggleMute = this.toggleMute.bind(this);
    this.unmute = this.unmute.bind(this);
    this.setPlaybackRate = this.setPlaybackRate.bind(this);
  }

  /**
   * Setup internal audio element event listeners
   */
  private setupAudioListeners() {
    this.audio.addEventListener('play', () => {
      this.emit('play');
      this.emitStateChange();
    });

    this.audio.addEventListener('pause', () => {
      this.emit('pause');
      this.emitStateChange();
    });

    this.audio.addEventListener('ended', async () => {
      this.emit('ended');
      // Auto-advance to next track
      await this.next();
    });

    this.audio.addEventListener('error', () => {
      if (this.audio.error) {
        this.emit('error', this.audio.error);
      }
    });

    this.audio.addEventListener('timeupdate', () => {
      this.emit('timeupdate', this.audio.currentTime);
    });

    this.audio.addEventListener('loadstart', () => {
      this.emit('loadstart');
    });

    // Emit volume changes
    this.audio.addEventListener('volumechange', () => {
      this.emitStateChange();
    });
  }

  /**
   * Setup MediaSession integration (for OS media controls, MPRIS, etc.)
   */
  private setupMediaSession() {
    if (!('mediaSession' in navigator)) {
      return;
    }

    // Update playback state when audio plays
    this.audio.addEventListener('play', () => {
      navigator.mediaSession.playbackState = 'playing';
    });

    // Update playback state when audio pauses
    this.audio.addEventListener('pause', () => {
      navigator.mediaSession.playbackState = 'paused';
    });

    // Sync metadata when track loads
    this.audio.addEventListener('loadstart', async () => {
      await this.syncMediaSession();
    });

    // Setup action handlers
    navigator.mediaSession.setActionHandler('play', () => {
      this.play().catch(logAndNotifyError);
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      this.pause();
    });
    navigator.mediaSession.setActionHandler('previoustrack', () => {
      this.previous().catch(logAndNotifyError);
    });
    navigator.mediaSession.setActionHandler('nexttrack', () => {
      this.next().catch(logAndNotifyError);
    });
  }

  /**
   * Sync current track metadata with MediaSession API
   */
  private async syncMediaSession() {
    if (!('mediaSession' in navigator) || !('MediaMetadata' in globalThis)) {
      return;
    }

    const track = this.getTrack();
    if (!track) {
      return;
    }

    const cover = await getCover(track.path);

    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artists.join(', '),
      album: track.album,
      artwork: cover ? [{ src: cover }] : undefined,
    });
  }

  /**
   * Emit state change event for React hooks
   */
  private emitStateChange() {
    // Invalidate cache when state changes
    this.state = null;
    this.emit('stateChange', this.getState());
  }

  /**
   * Get current player state snapshot with caching for useSyncExternalStore.
   * Returns the same reference when called multiple times without state changes.
   */
  getState(): PlayerState {
    // Return cached state if available
    if (this.state !== null) {
      return this.state;
    }

    // Create new state object
    this.state = {
      queue: [...this.queue],
      queueCursor: this.queueCursor,
      queueOrigin: this.queueOrigin,
      repeat: this.repeat,
      shuffle: this.shuffle,
      excludeOffVocal: this.excludeOffVocal,
      volume: this.audio.volume,
      muted: this.audio.muted,
      isPaused: this.audio.paused,
    };

    return this.state;
  }

  // ============================================================================
  // Playback controls
  // ============================================================================

  async play() {
    if (!this.audio.src) {
      throw new Error('Trying to play a track but no audio.src is defined');
    }

    await this.audio.play();
  }

  pause() {
    this.audio.pause();
  }

  stop() {
    this.audio.pause();

    this.queue = [];
    this.queueCursor = null;
    this.queueOrigin = null;
    this.queueVersion += 1;
    this.emit('stop');
    this.emitStateChange();
  }

  async playPause() {
    try {
      if (this.audio.paused && this.queue.length > 0) {
        await this.play();
      } else {
        this.pause();
      }
    } catch (error) {
      logAndNotifyError(error);
    }
  }

  /**
   * Jump to next track in queue
   */
  async next() {
    if (this.queueCursor === null || this.queue.length === 0) {
      return;
    }

    let newQueueCursor: number | null = null;

    if (this.repeat === 'One') {
      newQueueCursor = this.queueCursor;
    } else {
      const len = this.queue.length;
      for (let step = 1; step <= len; step++) {
        let candidate = this.queueCursor + step;
        if (candidate >= len) {
          if (this.repeat === 'All') {
            candidate = candidate % len;
          } else {
            break;
          }
        }
        const candidateTrack = this.queue[candidate];
        if (
          candidateTrack &&
          (!this.excludeOffVocal || !isOffVocalTitle(candidateTrack.title))
        ) {
          newQueueCursor = candidate;
          break;
        }
      }
    }

    const track =
      newQueueCursor !== null ? this.queue[newQueueCursor] : undefined;

    if (track !== undefined && newQueueCursor !== null) {
      this.queueCursor = newQueueCursor;
      await this.setTrack(track);
      await this.play();
    } else {
      this.stop();
    }
  }

  /**
   * Jump to previous track, or restart current track if > 5 seconds
   */
  async previous() {
    if (this.queueCursor === null || this.queue.length === 0) {
      return;
    }

    let newQueueCursor: number | null = null;

    // If track started less than 5 seconds ago, play the previous playable track
    if (this.audio.currentTime >= 5) {
      newQueueCursor = this.queueCursor;
    } else {
      for (let candidate = this.queueCursor - 1; candidate >= 0; candidate--) {
        const candidateTrack = this.queue[candidate];
        if (
          candidateTrack &&
          (!this.excludeOffVocal || !isOffVocalTitle(candidateTrack.title))
        ) {
          newQueueCursor = candidate;
          break;
        }
      }
    }

    const track =
      newQueueCursor !== null ? this.queue[newQueueCursor] : undefined;

    if (track !== undefined && newQueueCursor !== null) {
      this.queueCursor = newQueueCursor;
      await this.setTrack(track);
      await this.play();
    } else {
      this.stop();
    }
  }

  // ============================================================================
  // Queue management
  // ============================================================================

  /**
   * Start playing a new queue
   */
  async start(
    tracks: Track[],
    trackID: string | null,
    queueOrigin: QueueOrigin,
  ) {
    if (tracks.length === 0) {
      return;
    }

    const targetTrackID = trackID ?? tracks[0].id;
    const requestedIndex = tracks.findIndex((t) => t.id === targetTrackID);

    if (requestedIndex === -1) {
      return;
    }

    let effectiveTracks = tracks;
    if (tracks.length > 1 && this.excludeOffVocal) {
      if (trackID != null) {
        effectiveTracks = tracks.filter(
          (t) => t.id === targetTrackID || !isOffVocalTitle(t.title),
        );
      } else {
        const nonOffVocal = tracks.filter((t) => !isOffVocalTitle(t.title));
        effectiveTracks = nonOffVocal.length > 0 ? nonOffVocal : tracks;
      }
    }

    const finalTargetID =
      trackID != null ? targetTrackID : effectiveTracks[0].id;
    let queue = [...effectiveTracks];
    let queueCursor = queue.findIndex((t) => t.id === finalTargetID);
    if (queueCursor === -1) {
      queueCursor = 0;
    }
    const oldQueue = [...effectiveTracks];

    // Apply shuffle if enabled
    if (this.shuffle) {
      queue = shuffleTracks(queue, queueCursor);
      queueCursor = 0;
    }

    this.queue = queue;
    this.oldQueue = oldQueue;
    this.queueCursor = queueCursor;
    this.queueOrigin = queueOrigin;
    this.queueVersion += 1;

    const track = queue[queueCursor];
    await this.setTrack(track);
    await this.play().catch(logAndNotifyError);
  }

  /**
   * Start playing from a specific position in the current queue
   */
  async startFromQueue(index: number) {
    const track = this.queue[index];
    if (!track) {
      return;
    }

    this.queueCursor = index;
    await this.setTrack(track);
    await this.play();
  }

  /**
   * Add tracks to the end of the queue
   */
  addToQueue(tracks: Track[]) {
    const toAdd =
      tracks.length > 1 && this.excludeOffVocal
        ? tracks.filter((t) => !isOffVocalTitle(t.title))
        : tracks;
    if (toAdd.length === 0) {
      return;
    }

    this.queue = [...this.queue, ...toAdd];

    // If queue was empty, set cursor to 0
    if (this.queueCursor === null && toAdd.length > 0) {
      this.queueCursor = 0;
    }

    this.queueVersion += 1;
    this.emitStateChange();
  }

  /**
   * Add tracks after the currently playing track
   */
  addNextInQueue(tracks: Track[]) {
    const toAdd =
      tracks.length > 1 && this.excludeOffVocal
        ? tracks.filter((t) => !isOffVocalTitle(t.title))
        : tracks;
    if (toAdd.length === 0) {
      return;
    }

    if (this.queueCursor === null) {
      this.queue = [...toAdd];
      this.queueCursor = 0;
    } else {
      this.queue.splice(this.queueCursor + 1, 0, ...toAdd);
    }

    this.queueVersion += 1;
    this.emitStateChange();
  }

  /**
   * Remove a track from the queue
   */
  removeFromQueue(index: number) {
    if (this.queueCursor === null) {
      return;
    }

    // Convert relative index to absolute
    const absoluteIndex = this.queueCursor + index + 1;
    this.queue.splice(absoluteIndex, 1);
    this.queueVersion += 1;
    this.emitStateChange();
  }

  /**
   * Clear all tracks after the current one
   */
  clearQueue() {
    if (this.queueCursor === null) {
      return;
    }

    this.queue = this.queue.slice(0, this.queueCursor + 1);
    this.queueVersion += 1;
    this.emitStateChange();
  }

  /**
   * Set the entire queue (used for reordering)
   */
  setQueue(tracks: Track[]) {
    this.queue = tracks;
    this.queueVersion += 1;
    this.emitStateChange();
  }

  /**
   * Sync refreshed track metadata (e.g. background romaji enrichment) into
   * the active queue without disturbing playback or cursor position.
   */
  refreshTrackMetadata(updatedTracks: Track[]) {
    if (updatedTracks.length === 0 || this.queue.length === 0) {
      return;
    }

    const byId = new Map<string, Track>();
    for (const track of updatedTracks) {
      byId.set(track.id, track);
    }

    let changed = false;
    let activeChanged = false;
    const currentId =
      this.queueCursor != null
        ? (this.queue[this.queueCursor]?.id ?? null)
        : null;

    const remap = (list: Track[], checkActive: boolean): Track[] =>
      list.map((existing) => {
        const next = byId.get(existing.id);
        if (!next) return existing;
        const romajiChanged =
          existing.title_romaji !== next.title_romaji ||
          existing.album_romaji !== next.album_romaji ||
          existing.album_artist_romaji !== next.album_artist_romaji ||
          existing.artists_romaji.join('\0') !== next.artists_romaji.join('\0');
        const coreChanged =
          existing.title !== next.title ||
          existing.album !== next.album ||
          existing.album_artist !== next.album_artist ||
          existing.artists.join('\0') !== next.artists.join('\0');
        if (!romajiChanged && !coreChanged) {
          return existing;
        }
        changed = true;
        if (checkActive && existing.id === currentId) {
          activeChanged = true;
        }
        return { ...existing, ...next };
      });

    const nextQueue = remap(this.queue, true);
    const nextOldQueue = remap(this.oldQueue, false);

    if (!changed) {
      return;
    }

    this.queue = nextQueue;
    this.oldQueue = nextOldQueue;
    this.queueVersion += 1;
    this.emitStateChange();
    if (activeChanged) {
      this.emit('trackChange', this.getTrack());
    }
  }

  getQueueVersion(): number {
    return this.queueVersion;
  }

  /**
   * Get the current queue
   */
  getQueue(): Track[] {
    return [...this.queue];
  }

  /**
   * Get queue cursor
   */
  getQueueCursor(): number | null {
    return this.queueCursor;
  }

  /**
   * Get queue origin
   */
  getQueueOrigin(): QueueOrigin | null {
    return this.queueOrigin;
  }

  // ============================================================================
  // Shuffle & Repeat
  // ============================================================================

  /**
   * Toggle shuffle mode
   */
  async toggleShuffle() {
    const nextShuffleState = !this.shuffle;

    if (this.queueCursor === null) {
      this.shuffle = nextShuffleState;
      this.emitStateChange();
      await ConfigBridge.set('audio_shuffle', nextShuffleState);
      return;
    }

    const trackPlayingID = this.queue[this.queueCursor].id;

    if (nextShuffleState) {
      // Enable shuffle
      const newQueue = shuffleTracks([...this.queue], this.queueCursor);
      this.oldQueue = this.queue;
      this.queue = newQueue;
      this.queueCursor = 0;
    } else {
      // Disable shuffle - restore original order
      const currentTrackIndex = this.oldQueue.findIndex(
        (track) => track.id === trackPlayingID,
      );
      this.queue = [...this.oldQueue];
      this.queueCursor = currentTrackIndex;
    }

    this.shuffle = nextShuffleState;
    this.queueVersion += 1;
    this.emitStateChange();
    await ConfigBridge.set('audio_shuffle', nextShuffleState);
  }

  /**
   * Toggle repeat mode (cycles through None -> All -> One -> None)
   */
  async toggleRepeat() {
    let nextRepeatState: Repeat = 'None';

    // Cycle through modes
    switch (this.repeat) {
      case 'None':
        nextRepeatState = 'All';
        break;
      case 'All':
        nextRepeatState = 'One';
        break;
      case 'One':
        nextRepeatState = 'None';
        break;
    }

    this.repeat = nextRepeatState;
    this.emitStateChange();
    await ConfigBridge.set('audio_repeat', nextRepeatState);
  }

  /**
   * Toggle off-vocal queue filtering without altering or cutting off current playback
   */
  async toggleExcludeOffVocal() {
    await this.setExcludeOffVocal(!this.excludeOffVocal);
  }

  async setExcludeOffVocal(enabled: boolean) {
    this.excludeOffVocal = enabled;
    this.emitStateChange();
    await ConfigBridge.set('queue_exclude_off_vocal', enabled);
  }

  getExcludeOffVocal(): boolean {
    return this.excludeOffVocal;
  }

  /**
   * Get shuffle state
   */
  getShuffle(): boolean {
    return this.shuffle;
  }

  /**
   * Get repeat state
   */
  getRepeat(): Repeat {
    return this.repeat;
  }

  // ============================================================================
  // Track management
  // ============================================================================

  async setTrack(track: Track) {
    this.audio.src = convertFileSrc(track.path);

    this.emit('trackChange', track);
    this.emitStateChange();
  }

  /**
   * Restore saved queue, active track, and seek position without auto-playing.
   */
  restoreSession(tracks: Track[], cursor: number, positionSecs: number): void {
    if (tracks.length === 0) return;
    const clampedCursor = Math.max(0, Math.min(tracks.length - 1, cursor));
    const track = tracks[clampedCursor];
    if (!track) return;

    this.queue = [...tracks];
    this.oldQueue = [...tracks];
    this.queueCursor = clampedCursor;
    this.queueOrigin = { type: 'library' };
    this.queueVersion += 1;

    const safePos =
      Number.isFinite(positionSecs) && positionSecs > 0 ? positionSecs : 0;
    this.audio.src = convertFileSrc(track.path);

    if (safePos > 0) {
      const seekOnReady = () => {
        try {
          if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
            this.audio.currentTime = Math.min(safePos, this.audio.duration);
          } else {
            this.audio.currentTime = safePos;
          }
        } catch {
          // Ignore seek failures if audio cannot load yet
        }
      };
      this.audio.addEventListener('loadedmetadata', seekOnReady, {
        once: true,
      });
    }

    this.emit('trackChange', track);
    this.emitStateChange();
  }

  /**
   * Get the currently playing track (from queue at cursor position)
   */
  getTrack(): Track | null {
    if (this.queue.length > 0 && this.queueCursor !== null) {
      return this.queue[this.queueCursor];
    }
    return null;
  }

  // ============================================================================
  // Audio controls
  // ============================================================================

  setCurrentTime(time: number) {
    this.audio.currentTime = time;
  }

  getCurrentTime(): number {
    return this.audio.currentTime;
  }

  setVolume(volume: number) {
    this.audio.volume = volume;
    this.emitStateChange();
    this.saveVolumeDebounced(volume);
  }

  /**
   * Debounced volume save to avoid too many writes to config
   */
  private readonly saveVolumeDebounced = debounce((volume: number) => {
    void ConfigBridge.set('audio_volume', volume);
  }, 500);

  getVolume(): number {
    return this.audio.volume;
  }

  async toggleMute() {
    this.audio.muted = !this.audio.muted;
    this.emitStateChange();
    await ConfigBridge.set('audio_muted', this.audio.muted);
  }

  async unmute() {
    this.audio.muted = false;
    this.emitStateChange();
    await ConfigBridge.set('audio_muted', this.audio.muted);
  }

  isMuted(): boolean {
    return this.audio.muted;
  }

  isPaused(): boolean {
    return this.audio.paused;
  }

  async setPlaybackRate(rate: number) {
    // Validate range
    if (!Number.isNaN(rate) && rate >= 0.5 && rate <= 5) {
      this.audio.playbackRate = rate;
      this.audio.defaultPlaybackRate = rate;
      this.emitStateChange();
      await ConfigBridge.set('audio_playback_rate', rate);
    } else {
      this.audio.playbackRate = 1.0;
      this.audio.defaultPlaybackRate = 1.0;
      this.emitStateChange();
      await ConfigBridge.set('audio_playback_rate', null);
    }
  }

  getPlaybackRate(): number {
    return this.audio.playbackRate;
  }
}

export { Player };
export type PlayerInstance = InstanceType<typeof Player>;

function safeGetInitialConfig<K extends keyof Config>(
  key: K,
  fallback: Config[K],
): Config[K] {
  try {
    const val = ConfigBridge.getInitial(key);
    return val !== undefined ? val : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Create and export singleton player instance
 */
const playerInstance = new Player({
  volume: safeGetInitialConfig('audio_volume', 1),
  playbackRate: safeGetInitialConfig('audio_playback_rate', 1) ?? 1,
  muted: safeGetInitialConfig('audio_muted', false),
  repeat: safeGetInitialConfig('audio_repeat', 'None'),
  shuffle: safeGetInitialConfig('audio_shuffle', false),
  excludeOffVocal: safeGetInitialConfig('queue_exclude_off_vocal', false),
});

export default playerInstance;

// Expose for debugging
if (typeof window !== 'undefined') {
  window.__MUSEEKS_PLAYER = playerInstance;
}
