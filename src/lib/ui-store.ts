import { create } from 'zustand';

export type NowPlayingPanelTab = 'info' | 'lyrics' | 'queue';

type UIState = {
  panelOpen: boolean;
  panelTab: NowPlayingPanelTab;
  togglePanel: () => void;
  setPanelTab: (tab: NowPlayingPanelTab) => void;
  openPanelTab: (tab: NowPlayingPanelTab) => void;
  closePanel: () => void;
};

/**
 * Ephemeral UI layout state (does not require persistence across restarts).
 */
const useUIStore = create<UIState>()((set) => ({
  panelOpen: false,
  panelTab: 'info',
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
}));

export default useUIStore;
