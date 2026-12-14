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
    SettingsAPI.init(invalidate).catch(logAndNotifyError);
  }, [invalidate]);

  const location = useLocation();

  useEffect(() => {
    info(`Navigated to: ${location.pathname}`);
  }, [location]);

  return (
    <div {...stylex.props(styles.root)}>
      <IPCNavigationEvents />
      <IPCPlayerEvents />
      <AppEvents />
      <LibraryEvents />
      <PlayerEvents />
      <GlobalKeyBindings />

      <TitleBar />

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
        <PlayingBar />
      </div>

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
  bodyRow: {
    display: 'flex',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minHeight: 0,
    paddingInline: '8px',
    columnGap: '8px',
    position: 'relative',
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
    borderRadius: 'var(--radius-lg)',
    backgroundColor: 'var(--md-sys-color-surface-container-low)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 24%, transparent)',
    overflow: 'hidden',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-ambient)',
  },
  barWrap: {
    flexShrink: 0,
    padding: '8px',
  },
});
