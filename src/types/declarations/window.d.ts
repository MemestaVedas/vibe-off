/// <reference types="vite-plus/client" />

import type { Config, Track } from '../../generated/typings';
import type { PlayerInstance } from '../../lib/player';

declare global {
  interface Window {
    __MUSEEKS_INITIAL_CONFIG: Config;
    __MUSEEKS_INITIAL_QUEUE: Array<Track> | null;
    __MUSEEKS_PLAYER: PlayerInstance;
  }
}
