import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { sendNotification } from '@tauri-apps/plugin-notification';
import { useEffect, useRef } from 'react';

import { usePlayerState } from '../hooks/usePlayer';
import usePlayingTrack from '../hooks/usePlayingTrack';
import ConfigBridge from '../lib/bridge-config';
import LyricsBridge from '../lib/bridge-lyrics';
import { getCover } from '../lib/cover';
import {
  preloadTrackCover,
  selectPreloadCandidates,
} from '../lib/cover-upscaler';
import {
  formatTrackAlbum,
  formatTrackArtists,
  formatTrackTitle,
  hasJapaneseText,
} from '../lib/display-name';
import { startLyricsPreloader } from '../lib/lyrics-preloader';
import player from '../lib/player';
import { allTracksQuery, configQuery } from '../lib/queries';
import { goToPlayingTrack } from '../lib/queue-origin';
import toastManager from '../lib/toast-manager';
import { logAndNotifyError } from '../lib/utils';

const AUDIO_ERRORS = {
  aborted: 'The video playback was aborted.',
  corrupt: 'The audio playback was aborted due to a corruption problem.',
  notFound:
    'The track file could not be found. It may be due to a file move or an unmounted partition.',
  unknown: 'An unknown error occurred.',
};

/**
 * Handle player events for notifications and error handling
 */
function PlayerEvents() {
  const queueOrigin = usePlayerState((state) => state.queueOrigin);
  const queue = usePlayerState((state) => state.queue);
  const queueCursor = usePlayerState((state) => state.queueCursor);
  const playingTrack = usePlayingTrack();
  const rqClient = useQueryClient();
  const { data: config } = useQuery(configQuery);
  const { data: allTracks = [] } = useQuery(allTracksQuery);
  const coverUpscalingEnabled = config?.ui_cover_upscaling ?? true;
  const networkEnabled = config?.lyrics_network_enabled ?? true;
  const romajiRunSignatureRef = useRef<string | null>(null);
  const navigate = useNavigate();

  const currentPath = playingTrack?.path ?? null;
  const nextCandidatePath = (() => {
    if (!coverUpscalingEnabled) return null;
    const candidates = selectPreloadCandidates(
      playingTrack,
      queue,
      queueCursor,
      1,
    );
    return candidates.find((c) => c.priority === 'low')?.path ?? null;
  })();

  useEffect(() => {
    return startLyricsPreloader();
  }, []);

  useEffect(() => {
    if (allTracks.length === 0) return;
    let missingCount = 0;
    for (const track of allTracks) {
      if (
        (hasJapaneseText(track.title) && !track.title_romaji.trim()) ||
        (hasJapaneseText(track.album) && !track.album_romaji.trim()) ||
        (hasJapaneseText(track.album_artist) &&
          !track.album_artist_romaji.trim()) ||
        track.artists.some(
          (a, idx) =>
            hasJapaneseText(a) && !track.artists_romaji?.[idx]?.trim(),
        )
      ) {
        missingCount += 1;
      }
    }
    if (missingCount === 0) return;

    const sig = `${allTracks.length}:${missingCount}:${networkEnabled ? 1 : 0}`;
    if (romajiRunSignatureRef.current === sig) return;
    romajiRunSignatureRef.current = sig;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        for (let pass = 0; pass < 25; pass += 1) {
          if (cancelled) return;
          const res = await LyricsBridge.enrichMetadataRomaji(
            networkEnabled,
            120,
          );
          if (cancelled) return;
          if (res.tracksUpdated > 0) {
            await rqClient.invalidateQueries({
              queryKey: allTracksQuery.queryKey,
            });
            const fresh = await rqClient.fetchQuery(allTracksQuery);
            if (!cancelled) {
              player.refreshTrackMetadata(fresh);
            }
          }
          if (res.remainingPending === 0 || res.uniqueResolved === 0) {
            break;
          }
          await new Promise<void>((resolve) => {
            window.setTimeout(resolve, 300);
          });
        }
      })().catch(() => undefined);
    }, 900);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [allTracks, networkEnabled, rqClient]);

  useEffect(() => {
    if (!coverUpscalingEnabled || !currentPath) {
      return;
    }

    let cancelled = false;
    let nextTimer: number | null = null;
    const currentTimer = window.setTimeout(() => {
      if (cancelled || document.visibilityState === 'hidden') return;
      void preloadTrackCover(currentPath, 'high').then(() => {
        if (cancelled || !nextCandidatePath) return;
        nextTimer = window.setTimeout(() => {
          if (cancelled || document.visibilityState === 'hidden') return;
          void preloadTrackCover(nextCandidatePath, 'low');
        }, 2500);
      });
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(currentTimer);
      if (nextTimer !== null) {
        window.clearTimeout(nextTimer);
      }
    };
  }, [currentPath, nextCandidatePath, coverUpscalingEnabled]);

  useEffect(() => {
    function handleAudioError(error: MediaError) {
      player.stop();

      switch (error.code) {
        case error.MEDIA_ERR_ABORTED:
          toastManager.add({ title: AUDIO_ERRORS.aborted, type: 'warning' });
          break;
        case error.MEDIA_ERR_DECODE:
          toastManager.add({ title: AUDIO_ERRORS.corrupt, type: 'danger' });
          break;
        case error.MEDIA_ERR_SRC_NOT_SUPPORTED:
          toastManager.add({ title: AUDIO_ERRORS.notFound, type: 'danger' });
          break;
        default:
          toastManager.add({ title: AUDIO_ERRORS.unknown, type: 'danger' });
          break;
      }
    }

    async function notifyTrackChange() {
      const track = player.getTrack();
      const isEnabled = await ConfigBridge.get('notifications');
      const isMinimized = await getCurrentWindow()
        .isMinimized()
        .catch(logAndNotifyError);
      const isFocused = await getCurrentWindow()
        .isFocused()
        .catch(logAndNotifyError);

      if (track == null || !isEnabled || isFocused || !isMinimized) {
        return;
      }

      const displayMode =
        (await ConfigBridge.get('metadata_display_mode')) ?? 'original_romaji';
      const cover = await getCover(track.path);

      sendNotification({
        title: formatTrackTitle(track, displayMode),
        body: `${formatTrackArtists(track, displayMode)}\n${formatTrackAlbum(track, displayMode)}`,
        silent: true,
        icon: cover ?? undefined,
        // TODO: onClick event https://github.com/tauri-apps/tauri/issues/3698
        // show + focus + unminimize
      });
    }

    async function onTrackEnded() {
      const isFocused = await getCurrentWindow().isFocused();

      // If follow track is enabled, switch to the right view + scroll to the track
      // Do not do it if the app is focused, as users could be interacting with the app
      if (
        (await ConfigBridge.get('audio_follow_playing_track')) &&
        !isFocused
      ) {
        goToPlayingTrack(queueOrigin, navigate);
      }
    }

    // Bind player events
    player.on('play', notifyTrackChange);
    player.on('error', handleAudioError);
    player.on('ended', onTrackEnded);

    return function cleanup() {
      player.off('play', notifyTrackChange);
      player.off('error', handleAudioError);
      player.off('ended', onTrackEnded);
    };
  }, [queueOrigin, navigate]);

  return null;
}

export default PlayerEvents;
