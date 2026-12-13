import { create } from 'zustand';

export type NowPlayingPanelTab = 'info' | 'lyrics' | 'queue';

type UIState = {
  panelOpen: boolean;
  panelTab: NowPlayingPanelTab;
  panelWidth: number;
  lyricsWhisperOpen: boolean;
  stageOpen: boolean;
  themeMode: 'dark' | 'light';
  appSeedColor: string;
  togglePanel: () => void;
  setPanelTab: (tab: NowPlayingPanelTab) => void;
  openPanelTab: (tab: NowPlayingPanelTab) => void;
  closePanel: () => void;
  setPanelWidth: (width: number) => void;
  toggleLyricsWhisper: () => void;
  openStage: () => void;
  closeStage: () => void;
  toggleStage: () => void;
  setThemeMode: (mode: 'dark' | 'light') => void;
  setAppSeedColor: (color: string) => void;
};

/**
 * Ephemeral UI layout & active-palette state (does not require persistence across restarts).
 */
const useUIStore = create<UIState>()((set) => ({
  panelOpen: false,
  panelTab: 'info',
  panelWidth: 320,
  lyricsWhisperOpen: false,
  stageOpen: false,
  themeMode: 'dark',
  appSeedColor: '#459ce7',
  togglePanel: () => set((state) => ({ panelOpen: !state.panelOpen })),
  setPanelTab: (tab) => set({ panelOpen: true, panelTab: tab }),
  openPanelTab: (tab) =>
    set((state) => {
      if (state.panelOpen && state.panelTab === tab) {
        return { panelOpen: false };
      }

      return { panelOpen: true, panelTab: tab };
    }),
  closePanel: () => set({ panelOpen: false }),
  setPanelWidth: (panelWidth) => set({ panelWidth }),
  toggleLyricsWhisper: () =>
    set((state) => ({ lyricsWhisperOpen: !state.lyricsWhisperOpen })),
  openStage: () => set({ stageOpen: true }),
  closeStage: () => set({ stageOpen: false }),
  toggleStage: () => set((state) => ({ stageOpen: !state.stageOpen })),
  setThemeMode: (themeMode) => set({ themeMode }),
  setAppSeedColor: (appSeedColor) => set({ appSeedColor }),
}));

export default useUIStore;
