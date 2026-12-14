import { useCallback } from 'react';
import Keybinding from 'react-keybinding-component';

import SettingsAPI from '../api/SettingsAPI';
import ConfigBridge from '../lib/bridge-config';
import SettingsBridge from '../lib/bridge-settings';
import player from '../lib/player';
import useUIStore from '../lib/ui-store';
import { isCtrlKey } from '../lib/utils-events';

/**
 * Handle app-level keyboard shortcuts and navigation bindings.
 */
function GlobalKeyBindings() {
  const onKey = useCallback(async (e: KeyboardEvent) => {
    if (isCtrlKey(e)) {
      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        const next = Math.min(2.0, useUIStore.getState().zoom + 0.1);
        await SettingsAPI.setZoom(next);
        return;
      }
      if (e.key === '-') {
        e.preventDefault();
        const next = Math.max(0.5, useUIStore.getState().zoom - 0.1);
        await SettingsAPI.setZoom(next);
        return;
      }
      if (e.key === '0') {
        e.preventDefault();
        await SettingsAPI.setZoom(1.0);
        return;
      }
    }

    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      useUIStore.getState().openQuickSearch();
      return;
    }

    switch (e.key) {
      case ' ':
        e.preventDefault();
        e.stopPropagation();
        await player.playPause();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        e.stopPropagation();
        player.setCurrentTime(player.getCurrentTime() - 10);
        break;
      case 'ArrowRight':
        e.preventDefault();
        e.stopPropagation();
        player.setCurrentTime(player.getCurrentTime() + 10);
        break;
      case 'Alt': {
        const menuVisible = await ConfigBridge.get('menu_bar_visible');
        if (menuVisible) {
          await SettingsBridge.hideMenu();
        } else {
          await SettingsBridge.showMenu();
        }
        break;
      }
      default:
        break;
    }
  }, []);

  return <Keybinding onKey={onKey} preventInputConflict />;
}

export default GlobalKeyBindings;
