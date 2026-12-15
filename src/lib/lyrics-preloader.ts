import type { Config, Track } from '../generated/typings';
import ConfigBridge from './bridge-config';
import LyricsBridge from './bridge-lyrics';
import { detectLyricsLanguage, parseLyrics } from './lyrics-engine';
import playerInstance, { type PlayerInstance } from './player';
import { isOffVocalTitle } from './track-identity';

export interface PreloaderDeps {
  resolveLyrics: (
    trackId: string,
    allowNetwork?: boolean,
  ) => ReturnType<typeof LyricsBridge.resolveLyrics>;
  getRomaji: (
    contentHash: string,
    lines: string[],
    allowNetwork?: boolean,
  ) => ReturnType<typeof LyricsBridge.getRomaji>;
  getTranslation: (
    contentHash: string,
    originalLines: string[],
    targetLang?: string,
    allowNetwork?: boolean,
  ) => ReturnType<typeof LyricsBridge.getTranslation>;
  getConfig: () => Promise<Config>;
}

const DEFAULT_DEPS: PreloaderDeps = {
  resolveLyrics: (trackId, allowNetwork = true) =>
    LyricsBridge.resolveLyrics(trackId, allowNetwork),
  getRomaji: (contentHash, lines, allowNetwork = true) =>
    LyricsBridge.getRomaji(contentHash, lines, allowNetwork),
  getTranslation: (
    contentHash,
    originalLines,
    targetLang,
    allowNetwork = true,
  ) =>
    LyricsBridge.getTranslation(
      contentHash,
      originalLines,
      targetLang,
      allowNetwork,
    ),
  getConfig: () => ConfigBridge.getAll(),
};

const THRESHOLDS = [
  { maxSecs: 60, ratio: 0.25 },
  { maxSecs: 120, ratio: 0.5 },
  { maxSecs: 150, ratio: 0.75 },
] as const;

export function selectUpcomingPreloadTracks(
  queue: readonly Track[],
  queueCursor: number | null,
  excludeOffVocal: boolean,
): Track[] {
  if (queueCursor == null || queueCursor < 0 || queue.length === 0) {
    return [];
  }
  const upcoming: Track[] = [];
  for (let i = queueCursor + 1; i < queue.length && upcoming.length < 3; i++) {
    const candidate = queue[i];
    if (!candidate) continue;
    if (excludeOffVocal && isOffVocalTitle(candidate.title)) {
      continue;
    }
    upcoming.push(candidate);
  }
  return upcoming;
}

export function shouldPreloadSlot(
  slotIndex: number,
  elapsedSecs: number,
  currentDurationSecs: number,
): boolean {
  const rule = THRESHOLDS[slotIndex];
  if (!rule) return false;
  if (currentDurationSecs <= 0) {
    return elapsedSecs >= rule.maxSecs;
  }
  const threshold = Math.min(rule.maxSecs, currentDurationSecs * rule.ratio);
  return elapsedSecs >= threshold;
}

async function preloadSingleTrack(
  track: Track,
  signal: AbortSignal,
  deps: PreloaderDeps,
): Promise<{
  lyricsOk: boolean;
  romajiOk: boolean;
  translationOk: boolean;
}> {
  if (signal.aborted) {
    return { lyricsOk: false, romajiOk: false, translationOk: false };
  }

  const config = await deps.getConfig();
  if (signal.aborted || !config.lyrics_network_enabled) {
    return { lyricsOk: false, romajiOk: false, translationOk: false };
  }

  const resolved = await deps.resolveLyrics(track.id, true);
  if (signal.aborted || !resolved || !resolved.text.trim()) {
    return { lyricsOk: false, romajiOk: false, translationOk: false };
  }

  const parsed = parseLyrics(resolved.text, track.duration * 1000);
  const lines = parsed.lines.map((l) => l.text);
  const lang = detectLyricsLanguage(resolved.text, {
    title: track.title,
    artists: track.artists,
  });

  let romajiOk = false;
  let translationOk = false;

  if (lang === 'ja' && lines.some((l) => l.trim().length > 0)) {
    const tasks: Array<Promise<void>> = [];

    if (config.lyrics_cache_romaji) {
      tasks.push(
        deps
          .getRomaji(parsed.contentHash, lines, true)
          .then((res) => {
            if (!signal.aborted && res != null) {
              romajiOk = true;
            }
          })
          .catch(() => {}),
      );
    }

    if (config.lyrics_cache_translation) {
      tasks.push(
        deps
          .getTranslation(
            parsed.contentHash,
            lines,
            config.translation_target_lang,
            true,
          )
          .then((res) => {
            if (!signal.aborted && res != null) {
              translationOk = true;
            }
          })
          .catch(() => {}),
      );
    }

    await Promise.all(tasks);
  }

  return { lyricsOk: true, romajiOk, translationOk };
}

export class LyricsPreloader {
  private readonly activeJobs = new Map<string, AbortController>();
  private readonly completedIds = new Set<string>();
  private started = false;
  private readonly targetPlayer: Pick<
    PlayerInstance,
    'on' | 'off' | 'getState' | 'getTrack' | 'getCurrentTime'
  >;
  private readonly deps: PreloaderDeps;

  constructor(
    targetPlayer: Pick<
      PlayerInstance,
      'on' | 'off' | 'getState' | 'getTrack' | 'getCurrentTime'
    > = playerInstance,
    deps: PreloaderDeps = DEFAULT_DEPS,
  ) {
    this.targetPlayer = targetPlayer;
    this.deps = deps;
  }

  private readonly handleEvaluate = () => {
    this.evaluate();
  };

  start(): () => void {
    if (this.started) {
      return () => this.stop();
    }
    this.started = true;
    this.targetPlayer.on('timeupdate', this.handleEvaluate);
    this.targetPlayer.on('trackChange', this.handleEvaluate);
    this.targetPlayer.on('stateChange', this.handleEvaluate);
    this.evaluate();
    return () => this.stop();
  }

  stop(): void {
    if (!this.started) return;
    this.started = false;
    this.targetPlayer.off('timeupdate', this.handleEvaluate);
    this.targetPlayer.off('trackChange', this.handleEvaluate);
    this.targetPlayer.off('stateChange', this.handleEvaluate);
    for (const controller of this.activeJobs.values()) {
      controller.abort();
    }
    this.activeJobs.clear();
  }

  getActiveJobTrackIds(): string[] {
    return Array.from(this.activeJobs.keys());
  }

  evaluate(overrideElapsedSecs?: number): void {
    const state = this.targetPlayer.getState();
    const currentTrack = this.targetPlayer.getTrack();
    const upcoming = selectUpcomingPreloadTracks(
      state.queue,
      state.queueCursor,
      state.excludeOffVocal,
    );
    const upcomingIds = new Set(upcoming.map((t) => t.id));

    // Cancel any in-flight job for tracks no longer in the next three
    for (const [trackId, controller] of this.activeJobs.entries()) {
      if (!upcomingIds.has(trackId)) {
        controller.abort();
        this.activeJobs.delete(trackId);
      }
    }

    if (!currentTrack || upcoming.length === 0) {
      return;
    }

    const elapsedSecs =
      overrideElapsedSecs ?? this.targetPlayer.getCurrentTime();
    const durationSecs = currentTrack.duration;

    upcoming.forEach((track, slotIndex) => {
      if (this.completedIds.has(track.id) || this.activeJobs.has(track.id)) {
        return;
      }
      if (!shouldPreloadSlot(slotIndex, elapsedSecs, durationSecs)) {
        return;
      }

      const controller = new AbortController();
      this.activeJobs.set(track.id, controller);

      void preloadSingleTrack(track, controller.signal, this.deps)
        .then(() => {
          if (!controller.signal.aborted) {
            this.completedIds.add(track.id);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (this.activeJobs.get(track.id) === controller) {
            this.activeJobs.delete(track.id);
          }
        });
    });
  }
}

export function startLyricsPreloader(): () => void {
  const preloader = new LyricsPreloader();
  return preloader.start();
}

export interface PlaylistPrecacheProgress {
  completed: number;
  total: number;
  currentTitle: string;
}

export interface PlaylistPrecacheSummary {
  total: number;
  lyricsCached: number;
  romajiCached: number;
  translationCached: number;
  cancelled: boolean;
}

/**
 * Batch-caches lyrics, Japanese romaji, and Japanese translation for every track in a playlist.
 */
export async function precachePlaylistLyrics(
  tracks: Track[],
  onProgress?: (progress: PlaylistPrecacheProgress) => void,
  signal?: AbortSignal,
  deps: PreloaderDeps = DEFAULT_DEPS,
): Promise<PlaylistPrecacheSummary> {
  const uniqueTracks: Track[] = [];
  const seen = new Set<string>();
  for (const track of tracks) {
    if (!seen.has(track.id)) {
      seen.add(track.id);
      uniqueTracks.push(track);
    }
  }

  let completed = 0;
  let lyricsCached = 0;
  let romajiCached = 0;
  let translationCached = 0;
  let cursor = 0;
  const total = uniqueTracks.length;

  const worker = async () => {
    while (cursor < total) {
      if (signal?.aborted) return;
      const idx = cursor++;
      const track = uniqueTracks[idx];
      if (!track) continue;

      onProgress?.({
        completed,
        total,
        currentTitle: track.title,
      });

      try {
        const res = await preloadSingleTrack(
          track,
          signal ?? new AbortController().signal,
          deps,
        );
        if (res.lyricsOk) lyricsCached += 1;
        if (res.romajiOk) romajiCached += 1;
        if (res.translationOk) translationCached += 1;
      } catch {
        // Continue batch even if individual track fails
      } finally {
        completed += 1;
        onProgress?.({
          completed,
          total,
          currentTitle: track.title,
        });
      }
    }
  };

  const concurrency = Math.min(2, Math.max(1, total));
  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  return {
    total,
    lyricsCached,
    romajiCached,
    translationCached,
    cancelled: Boolean(signal?.aborted),
  };
}
