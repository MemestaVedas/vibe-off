import { t } from '@lingui/core/macro';
import { getVersion } from '@tauri-apps/api/app';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { info } from '@tauri-apps/plugin-log';
import * as semver from 'semver';

import type { Config } from '../generated/typings';
import { hydrateAppCache, restorePlaybackSession } from '../lib/app-cache';
import ConfigBridge from '../lib/bridge-config';
import SettingsBridge from '../lib/bridge-settings';
import { loadTranslation } from '../lib/i18n';
import player from '../lib/player';
import { allPlaylistsQuery, allTracksQuery } from '../lib/queries';
import queryClient from '../lib/query-client';
import { getTheme } from '../lib/themes';
import toastManager from '../lib/toast-manager';
import useUIStore from '../lib/ui-store';
import { logAndNotifyError } from '../lib/utils';
import LibraryAPI from './LibraryAPI';

export const DEFAULT_MAIN_COLOR = '#459ce7';

/**
 * THIS WHOLE MODULE IS DEPRECATED as it has organically grown into something weird
 * and should be merged somehow with BridgeSettings + a way to listen and react
 * to config changes and react to them.
 */

// Manual prevention of a useEffect being called twice (to avoid refreshing the
// library twice on startup in dev mode).
// Also, we useInvalidate, SettingsAPI.init would infinitely loop. It means
// something is fishy and need to be fixed "somewhere".
let did_init = false;

/**
 * Init all settings, then show the app
 */
async function init(): Promise<void> {
  if (did_init) return;

  did_init = true;

  // Blocking (the window should not be shown until theme & zoom are applied)
  const initialConfig =
    window.__MUSEEKS_INITIAL_CONFIG ?? (await ConfigBridge.getAll());
  const theme = await getCurrentWindow()
    .theme()
    .then((maybeTheme) => maybeTheme ?? 'light');

  const color = initialConfig.ui_accent_color ?? DEFAULT_MAIN_COLOR;
  applyThemeToUI(theme);
  applyUIMainColorToUI(color);
  applySmoothScrollToUI(initialConfig.ui_smooth_scrolling);
  applyReducedMotionToUI(initialConfig.ui_reduced_motion);
  await applyZoomToUI(initialConfig.ui_zoom);

  // Show the app immediately; hydrate caches and restore session non-blocking
  await SettingsBridge.showWindow();
  info('UI is ready!');

  void hydrateAppCache();
  checkForLibraryRefresh().catch(logAndNotifyError);
  checkForUpdate({ silentFail: true }).catch(logAndNotifyError);

  // Check if we should start a queue (maybe put that somewhere else)
  const initialQueue = window.__MUSEEKS_INITIAL_QUEUE;
  if (initialQueue !== null && initialQueue.length > 0) {
    info(
      `Starting queue from file associations (${initialQueue.length} tracks)`,
    );
    await player.start(initialQueue, initialQueue[0].id, {
      type: 'file_associations',
    });
  } else if (initialConfig.ui_remember_position) {
    restorePlaybackSession().catch(logAndNotifyError);
  }
}

const setLanguage = async (language: Config['language']): Promise<void> => {
  await loadTranslation(language);
  await ConfigBridge.set('language', language);
};

const setTheme = async (themeID: string): Promise<void> => {
  await ConfigBridge.set('theme', themeID);

  switch (themeID) {
    case '__system': {
      await getCurrentWindow().setTheme(null);
      break;
    }
    case 'light': {
      await getCurrentWindow().setTheme('light');
      break;
    }
    case 'dark': {
      await getCurrentWindow().setTheme('dark');
      break;
    }
  }

  const theme = (await getCurrentWindow().theme()) ?? 'light';

  applyThemeToUI(theme);
};

// Variables set inline by the last applied theme. A theme may define fewer
// variables than the previous one (the dark palette is the token file default),
// so the old inline values must be removed, or they would win over :root.
let appliedThemeVariables: string[] = [];

/**
 * Apply theme colors to  the BrowserWindow
 */
function applyThemeToUI(themeID: string): void {
  const theme = getTheme(themeID);

  // TODO think about variables validity?
  // TODO: update the window theme dynamically
  const root = document.documentElement;

  for (const property of appliedThemeVariables) {
    root.style.removeProperty(property);
  }

  appliedThemeVariables = Object.keys(theme.variables);

  Object.entries(theme.variables).forEach(([property, value]) => {
    root.style.setProperty(property, value);
  });

  useUIStore.getState().setThemeMode(theme.themeSource);
}

async function setTracksDensity(
  density: Config['track_view_density'],
): Promise<void> {
  await ConfigBridge.set('track_view_density', density);
}

const setUIMainColor = async (
  mainColor: Config['ui_accent_color'],
): Promise<void> => {
  await ConfigBridge.set('ui_accent_color', mainColor);
};

const applyUIMainColorToUI = (mainColor: Config['ui_accent_color']) => {
  document.documentElement.style.setProperty('--main-color', mainColor);
  useUIStore.getState().setAppSeedColor(mainColor ?? DEFAULT_MAIN_COLOR);
};

function applySmoothScrollToUI(smooth: boolean): void {
  document.documentElement.dataset.smoothScroll = smooth ? 'true' : 'false';
}

function applyReducedMotionToUI(reduced: boolean): void {
  document.documentElement.dataset.reducedMotion = reduced ? 'true' : 'false';
}

async function applyZoomToUI(zoom: number): Promise<void> {
  const clamped = Math.max(
    0.5,
    Math.min(2.0, Number.isFinite(zoom) ? zoom : 1),
  );
  useUIStore.getState().setZoom(clamped);
  try {
    await getCurrentWebview().setZoom(clamped);
  } catch {
    // Ignore outside Tauri webview (e.g. browser tests)
  }
}

async function setSmoothScrolling(smooth: boolean): Promise<void> {
  applySmoothScrollToUI(smooth);
  await ConfigBridge.set('ui_smooth_scrolling', smooth);
}

async function setReducedMotion(reduced: boolean): Promise<void> {
  applyReducedMotionToUI(reduced);
  await ConfigBridge.set('ui_reduced_motion', reduced);
}

async function setZoom(zoom: number): Promise<void> {
  const clamped = Math.round(Math.max(0.5, Math.min(2.0, zoom)) * 100) / 100;
  await applyZoomToUI(clamped);
  await ConfigBridge.set('ui_zoom', clamped);
}

/**
 * Check if a new release is available
 */
async function checkForUpdate(
  options: { silentFail?: boolean } = {},
): Promise<void> {
  const shouldCheck = await ConfigBridge.get('auto_update_checker');

  if (!shouldCheck) {
    return;
  }

  const currentVersion = await getVersion();

  try {
    const response = await fetch(
      'https://api.github.com/repos/MemestaVedas/vibe-off/releases',
    );

    if (!response.ok) {
      if (options.silentFail) {
        return;
      }

      throw new Error('Impossible to retrieve releases information.');
    }

    const releases: any = await response.json();

    // TODO Github API types?
    const newRelease = releases.find(
      (release: any) =>
        semver.valid(release.tag_name) !== null &&
        semver.gt(release.tag_name, currentVersion),
    );

    let message: string | undefined;
    if (newRelease) {
      message = t`vibe-off ${newRelease.tag_name} is available, check https://github.com/MemestaVedas/vibe-off/releases!`;
    } else if (!options.silentFail) {
      message = t`vibe-off ${currentVersion} is the latest version available.`;
    }

    if (message) {
      toastManager.add({ title: message, type: 'success' });
    }
  } catch (e) {
    logAndNotifyError(
      e,
      'An error occurred while checking updates.',
      true,
      options.silentFail,
    );
  }
}

/**
 * Toggle library refresh on startup
 */
async function toggleLibraryAutorefresh(value: boolean): Promise<void> {
  await ConfigBridge.set('library_autorefresh', value);
}

async function checkForLibraryRefresh(): Promise<void> {
  const autorefreshEnabled = ConfigBridge.getInitial('library_autorefresh');

  if (autorefreshEnabled) {
    await LibraryAPI.scan();
    await Promise.allSettled([
      queryClient.invalidateQueries({ queryKey: allTracksQuery.queryKey }),
      queryClient.invalidateQueries({ queryKey: allPlaylistsQuery.queryKey }),
    ]);
  }
}

/**
 * Toggle update check on startup
 */
async function toggleAutoUpdateChecker(value: boolean): Promise<void> {
  await ConfigBridge.set('auto_update_checker', value);
}

/**
 * Toggle native notifications display
 */
async function toggleDisplayNotifications(value: boolean): Promise<void> {
  await ConfigBridge.set('notifications', value);
}

/**
 * Toggle follow track on track change
 */
async function toggleFollowPlayingTrack(value: boolean): Promise<void> {
  await ConfigBridge.set('audio_follow_playing_track', value);
}

// Should we use something else to harmonize between zustand and non-store APIs?
const SettingsAPI = {
  init,
  setLanguage,
  setTheme,
  applyThemeToUI,
  setUIMainColor,
  applyUIMainColorToUI,
  setSmoothScrolling,
  setReducedMotion,
  setZoom,
  setTracksDensity,
  checkForUpdate,
  toggleLibraryAutorefresh,
  toggleAutoUpdateChecker,
  toggleDisplayNotifications,
  toggleFollowPlayingTrack,
};

export default SettingsAPI;
