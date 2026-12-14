import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, useRef } from 'react';

import SettingsAPI from '../api/SettingsAPI';
import { flushAppCacheAndSession } from '../lib/app-cache';
import player from '../lib/player';
import { isDev, preventNativeDefault } from '../lib/utils-events';

function onSystemThemeChange({ payload }: { payload: string }) {
  SettingsAPI.applyThemeToUI(payload);
}

/**
 * Handle app-level IPC Events, close-time cache/session flush, and cleanup.
 */
function AppEvents() {
  const isClosingRef = useRef(false);

  useEffect(() => {
    // Prevent drop events on the window
    window.addEventListener('dragover', preventNativeDefault, false);
    window.addEventListener('drop', preventNativeDefault, false);

    // Disable the default context menu on production builds
    if (!isDev()) {
      window.addEventListener('contextmenu', preventNativeDefault);
    }

    const appWindow = getCurrentWindow();

    const unlistenSystemThemeChange = appWindow.listen(
      'tauri://theme-changed',
      onSystemThemeChange,
    );

    const unlistenCloseRequested = appWindow.onCloseRequested(
      async (event) => {
        if (isClosingRef.current) {
          return;
        }
        isClosingRef.current = true;
        event.preventDefault();

        const sleep = new Promise<void>((resolve) => {
          setTimeout(resolve, 800);
        });
        await Promise.race([flushAppCacheAndSession(), sleep]);

        try {
          await appWindow.destroy();
        } catch {
          await appWindow.close();
        }
      },
    );

    const onPauseOrTrackChange = () => {
      void flushAppCacheAndSession();
    };
    player.on('pause', onPauseOrTrackChange);
    player.on('trackChange', onPauseOrTrackChange);

    const intervalId = window.setInterval(() => {
      if (!player.isPaused()) {
        void flushAppCacheAndSession();
      }
    }, 15_000);

    return function cleanup() {
      window.removeEventListener('dragover', preventNativeDefault, false);
      window.removeEventListener('drop', preventNativeDefault, false);

      if (!isDev()) {
        window.removeEventListener('contextmenu', preventNativeDefault);
      }

      player.off('pause', onPauseOrTrackChange);
      player.off('trackChange', onPauseOrTrackChange);
      window.clearInterval(intervalId);

      void unlistenSystemThemeChange.then((unlisten) => unlisten());
      void unlistenCloseRequested.then((unlisten) => unlisten());
    };
  }, []);

  return null;
}

export default AppEvents;
