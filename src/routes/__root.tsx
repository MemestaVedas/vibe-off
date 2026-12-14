import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { createRootRoute, Outlet, useLocation } from '@tanstack/react-router';
import { info } from '@tauri-apps/plugin-log';
import { useEffect } from 'react';

import SettingsAPI from '../api/SettingsAPI';
import AppEvents from '../components/AppEvents';
import DropzoneImport from '../components/DropzoneImport';
import { ErrorView, NotFoundView } from '../components/GlobalErrors';
import GlobalKeyBindings from '../components/GlobalKeyBindings';
import IPCNavigationEvents from '../components/IPCNavigationEvents';
import IPCPlayerEvents from '../components/IPCPlayerEvents';
import LibraryEvents from '../components/LibraryEvents';
import NowPlayingPanel from '../components/NowPlayingPanel';
import PlayerEvents from '../components/PlayerEvents';
import PlayingBar from '../components/PlayingBar';
import QuickSearchCurtain from '../components/QuickSearchCurtain';
import Sidebar from '../components/Sidebar';
import TitleBar from '../components/TitleBar';
import Toasts from '../components/Toasts';
import VocalStageOverlay from '../components/VocalStageOverlay';
import useDynamicTheme from '../hooks/useDynamicTheme';
import useInvalidate from '../hooks/useInvalidate';
import { configQuery } from '../lib/queries';
import queryClient from '../lib/query-client';
import { logAndNotifyError } from '../lib/utils';

type Search = {
  jump_to_playing_track?: boolean;
};

export const Route = createRootRoute({
  component: ViewRoot,
  errorComponent: ErrorView,
  notFoundComponent: NotFoundView,
  loader: () => queryClient.ensureQueryData(configQuery),
  validateSearch: (search): Search => {
    // Why circumvolutions here? If the key is defined, it will be added to the
    // fragment of the URL (after the #), which will prevent the default_view
    // plugin to navigate to the default view.
    const jump_to_playing_track = Boolean(search?.jump_to_playing_track);

    if (jump_to_playing_track === true) {
      return {
        jump_to_playing_track,
      };
    }

    return {};
  },
});

function ViewRoot() {
  const invalidate = useInvalidate();
  const { t } = useLingui();
  useDynamicTheme();

  useEffect(() => {
    // If the app imported tracks, we need to refresh route data, but it seems invalidate is not super stable
    SettingsAPI.init(invalidate).catch(logAndNotifyError);
  }, [invalidate]);

  // Log each navigation to the console for debug purposes
  const location = useLocation();

  useEffect(() => {
    info(`Navigated to: ${location.pathname}`);
  }, [location]);

  return (
    <div {...stylex.props(styles.root)}>
      <div {...stylex.props(styles.canvasAura)} aria-hidden="true" />
      <div {...stylex.props(styles.canvasNoise)} aria-hidden="true" />

      {/** Bunch of global event handlers */}
      <IPCNavigationEvents />
      <IPCPlayerEvents />
      <AppEvents />
      <LibraryEvents />
      <PlayerEvents />
      <GlobalKeyBindings />

      {/** The actual app: edge-to-edge progressive-blur shell on a living Borealis canvas */}
      <TitleBar />

      <div {...stylex.props(styles.shellLayer)}>
        <div {...stylex.props(styles.topEdgeBlurSoft)} aria-hidden="true" />
        <div {...stylex.props(styles.topEdgeBlurDeep)} aria-hidden="true" />

        <div {...stylex.props(styles.bodyRow)}>
          <Sidebar />

          <main
            aria-label={t`Application main content`}
            {...stylex.props(styles.mainContent)}
          >
            <Outlet />
          </main>

          <NowPlayingPanel />
        </div>

        <div {...stylex.props(styles.barWrap)}>
          <div
            {...stylex.props(styles.bottomEdgeBlurSoft)}
            aria-hidden="true"
          />
          <div
            {...stylex.props(styles.bottomEdgeBlurDeep)}
            aria-hidden="true"
          />
          <div {...stylex.props(styles.barInner)}>
            <PlayingBar />
          </div>
        </div>
      </div>

      {/** Out-of-the-flow UI bits */}
      <VocalStageOverlay />
      <QuickSearchCurtain />
      <Toasts />
      <DropzoneImport />
    </div>
  );
}

const styles = stylex.create({
  root: {
    position: 'relative',
    isolation: 'isolate',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    backgroundColor: 'var(--canvas)',
    color: 'var(--md-sys-color-on-surface)',
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--motion-duration-ambient)',
  },
  canvasAura: {
    position: 'absolute',
    inset: '-15%',
    pointerEvents: 'none',
    zIndex: 0,
    backgroundImage:
      'radial-gradient(60% 55% at 18% 12%, var(--md-sys-color-energy-wash) 0%, transparent 72%), radial-gradient(55% 50% at 84% 88%, color-mix(in srgb, var(--md-sys-color-tertiary-container) 34%, transparent) 0%, transparent 74%)',
    filter: 'blur(var(--surface-blur-strong))',
    transitionProperty: 'opacity',
    transitionDuration: 'var(--motion-duration-ambient)',
  },
  canvasNoise: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
    backgroundImage: 'var(--noise-svg-url)',
    backgroundRepeat: 'repeat',
    opacity: 'var(--noise-opacity)',
  },
  shellLayer: {
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    minHeight: 0,
    height: '100%',
  },
  topEdgeBlurSoft: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    height: '74px',
    zIndex: 45,
    pointerEvents: 'none',
    backdropFilter: 'blur(6px)',
    maskImage:
      'linear-gradient(to bottom, #000 0%, rgba(0, 0, 0, 0.72) 52%, rgba(0, 0, 0, 0.22) 80%, transparent 100%)',
  },
  topEdgeBlurDeep: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    height: '48px',
    zIndex: 45,
    pointerEvents: 'none',
    backdropFilter: 'blur(20px)',
    maskImage:
      'linear-gradient(to bottom, #000 0%, rgba(0, 0, 0, 0.78) 44%, transparent 100%)',
    backgroundImage:
      'linear-gradient(to bottom, color-mix(in srgb, var(--canvas) 70%, transparent) 0%, color-mix(in srgb, var(--canvas) 28%, transparent) 58%, transparent 100%)',
  },
  bodyRow: {
    display: 'flex',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minHeight: 0,
    height: '100%',
    position: 'relative',
    paddingInline: 0,
    paddingBottom: 0,
    columnGap: 0,
  },
  mainContent: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minWidth: 0,
    minHeight: 0,
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    borderRadius: 0,
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-surface-container-low) 84%, transparent)',
    borderLeftWidth: '1px',
    borderLeftStyle: 'solid',
    borderLeftColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 28%, transparent)',
    overflow: 'hidden',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-ambient)',
  },
  barWrap: {
    position: 'fixed',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 45,
    pointerEvents: 'none',
    paddingTop: '28px',
    paddingBottom: '12px',
    paddingInline: '12px',
  },
  bottomEdgeBlurSoft: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
    backdropFilter: 'blur(7px)',
    maskImage:
      'linear-gradient(to top, #000 0%, rgba(0, 0, 0, 0.75) 58%, rgba(0, 0, 0, 0.24) 84%, transparent 100%)',
  },
  bottomEdgeBlurDeep: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
    backdropFilter: 'blur(22px)',
    maskImage:
      'linear-gradient(to top, #000 0%, #000 44%, rgba(0, 0, 0, 0.45) 68%, transparent 92%)',
    backgroundImage:
      'linear-gradient(to top, color-mix(in srgb, var(--canvas) 84%, transparent) 0%, color-mix(in srgb, var(--canvas) 44%, transparent) 54%, transparent 100%)',
  },
  barInner: {
    position: 'relative',
    zIndex: 1,
    pointerEvents: 'auto',
  },
});
