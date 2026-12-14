import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import type { LinkProps } from '@tanstack/react-router';
import { Menu, MenuItem, PredefinedMenuItem } from '@tauri-apps/api/menu';
import { useCallback, useMemo, useState } from 'react';

import LibraryAPI from '../api/LibraryAPI';
import PlaylistsAPI from '../api/PlaylistsAPI';
import useInvalidate from '../hooks/useInvalidate';
import DatabaseBridge from '../lib/bridge-database';
import {
  buildAlbums,
  buildArtists,
  buildFolders,
} from '../lib/library-collections';
import { allPlaylistsQuery, allTracksQuery } from '../lib/queries';
import useLibraryStore from '../lib/store';
import { logAndNotifyError } from '../lib/utils';
import Icon from './Icon';
import type { IconName } from './Icon';
import ProgressBar from './ProgressBar';
import TrackListStatus from './TrackListStatus';

type NavItemProps = {
  to: LinkProps['to'];
  params?: Record<string, string>;
  label: string;
  icon: IconName;
  count?: number;
  collapsed: boolean;
  onContextMenu?: (event: React.MouseEvent) => void;
};

function NavItem({
  to,
  params,
  label,
  icon,
  count,
  collapsed,
  onContextMenu,
}: NavItemProps) {
  return (
    <li {...stylex.props(styles.navItem)}>
      <Link
        to={to}
        params={params as never}
        title={label}
        aria-label={label}
        draggable={false}
        onContextMenu={onContextMenu}
        {...stylex.props(styles.navLink, collapsed && styles.navLinkCollapsed)}
      >
        <Icon name={icon} size={20} xstyle={styles.navIcon} />
        {!collapsed && <span {...stylex.props(styles.navLabel)}>{label}</span>}
        {!collapsed && count != null && (
          <span {...stylex.props(styles.navCount)}>{count}</span>
        )}
      </Link>
    </li>
  );
}

function WavyDivider({ collapsed }: { collapsed: boolean }) {
  if (collapsed) {
    return null;
  }

  return (
    <div {...stylex.props(styles.wavyDividerWrap)} aria-hidden="true">
      <svg
        viewBox="0 0 180 8"
        width="100%"
        height="8"
        preserveAspectRatio="none"
        {...stylex.props(styles.wavyDividerSvg)}
      >
        <path
          d="M0 4 Q7.5 1 15 4 T30 4 T45 4 T60 4 T75 4 T90 4 T105 4 T120 4 T135 4 T150 4 T165 4 T180 4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

/**
 * Left column of the desktop shell: sits flat on the canvas with live library
 * section counts and quick playlist navigation.
 */
export default function Sidebar() {
  const { t } = useLingui();
  const [collapsed, setCollapsed] = useState(false);
  const invalidate = useInvalidate();
  const navigate = useNavigate();

  const { data: tracks = [] } = useQuery(allTracksQuery);
  const { data: playlists = [] } = useQuery(allPlaylistsQuery);

  const counts = useMemo(() => {
    return {
      songs: tracks.length,
      albums: buildAlbums(tracks).length,
      artists: buildArtists(tracks).length,
      folders: buildFolders(tracks).length,
      playlists: playlists.length,
    };
  }, [tracks, playlists.length]);

  const handleCreatePlaylist = useCallback(async () => {
    const playlist = await PlaylistsAPI.create(t`New playlist`, [], false);
    if (playlist) {
      await invalidate();
      void navigate({
        to: '/playlists/$playlistID',
        params: { playlistID: playlist.id },
      });
    }
  }, [invalidate, navigate, t]);

  const handlePlaylistContextMenu = useCallback(
    async (event: React.MouseEvent, playlistID: string) => {
      event.preventDefault();
      const items = await Promise.all([
        MenuItem.new({
          text: t`Play`,
          action: () => {
            void PlaylistsAPI.play(playlistID);
          },
        }),
        MenuItem.new({
          text: t`Duplicate`,
          action: async () => {
            await PlaylistsAPI.duplicate(playlistID);
            await invalidate();
          },
        }),
        MenuItem.new({
          text: t`Export`,
          action: async () => {
            await DatabaseBridge.exportPlaylist(playlistID);
          },
        }),
        PredefinedMenuItem.new({ item: 'Separator' }),
        MenuItem.new({
          text: t`Delete`,
          action: async () => {
            await PlaylistsAPI.remove(playlistID);
            await invalidate();
          },
        }),
      ]);

      const menu = await Menu.new({ items });
      await menu.popup().catch(logAndNotifyError);
    },
    [invalidate, t],
  );

  return (
    <aside
      {...stylex.props(styles.sidebar, collapsed && styles.sidebarCollapsed)}
    >
      <div
        {...stylex.props(styles.sidebarHeader, collapsed && styles.centered)}
      >
        {!collapsed && (
          <span {...stylex.props(styles.sectionLabel)}>{t`Library`}</span>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          title={collapsed ? t`Expand` : t`Collapse`}
          aria-label={collapsed ? t`Expand` : t`Collapse`}
          aria-expanded={!collapsed}
          {...stylex.props(styles.collapseButton)}
        >
          <Icon name={collapsed ? 'chevronDown' : 'chevronUp'} size={16} />
        </button>
      </div>

      <nav aria-label={t`Main navigation`} {...stylex.props(styles.nav)}>
        <ul {...stylex.props(styles.navList)}>
          <NavItem
            to="/library"
            label={t`Songs`}
            icon="musicalNotes"
            count={counts.songs}
            collapsed={collapsed}
          />
          <NavItem
            to="/albums"
            label={t`Albums`}
            icon="disc"
            count={counts.albums}
            collapsed={collapsed}
          />
          <NavItem
            to="/artists"
            label={t`Artists`}
            icon="microphone"
            count={counts.artists}
            collapsed={collapsed}
          />
          <NavItem
            to="/folders"
            label={t`Folders`}
            icon="folder"
            count={counts.folders}
            collapsed={collapsed}
          />
          <NavItem
            to="/playlists"
            label={t`Playlists`}
            icon="playlist"
            count={counts.playlists}
            collapsed={collapsed}
          />
        </ul>

        <div {...stylex.props(styles.playlistsGroup)}>
          <WavyDivider collapsed={collapsed} />

          {!collapsed && (
            <div {...stylex.props(styles.playlistsHeader)}>
              <span {...stylex.props(styles.sectionLabel)}>{t`Playlists`}</span>
            </div>
          )}

          <ul {...stylex.props(styles.navList)}>
            <li {...stylex.props(styles.navItem)}>
              <button
                type="button"
                onClick={handleCreatePlaylist}
                title={t`New playlist`}
                aria-label={t`New playlist`}
                {...stylex.props(
                  styles.actionButton,
                  collapsed && styles.navLinkCollapsed,
                )}
              >
                <Icon name="plus" size={20} xstyle={styles.navIcon} />
                {!collapsed && (
                  <span
                    {...stylex.props(styles.navLabel)}
                  >{t`New playlist`}</span>
                )}
              </button>
            </li>

            {!collapsed &&
              playlists.map((playlist) => (
                <NavItem
                  key={playlist.id}
                  to="/playlists/$playlistID"
                  params={{ playlistID: playlist.id }}
                  label={playlist.name}
                  icon="list"
                  count={playlist.tracks.length}
                  collapsed={collapsed}
                  onContextMenu={(event) => {
                    void handlePlaylistContextMenu(event, playlist.id);
                  }}
                />
              ))}
          </ul>
        </div>
      </nav>

      <div {...stylex.props(styles.sidebarFooter)}>
        <WavyDivider collapsed={collapsed} />
        <SidebarStatus collapsed={collapsed} />
        <ul {...stylex.props(styles.navList)}>
          <NavItem
            to="/search"
            label={t`Search`}
            icon="search"
            collapsed={collapsed}
          />
          <NavItem
            to="/settings"
            label={t`Settings`}
            icon="settings"
            collapsed={collapsed}
          />
        </ul>
      </div>
    </aside>
  );
}

function SidebarStatus({ collapsed }: { collapsed: boolean }) {
  const refresh = useLibraryStore((state) => state.refresh);
  const refreshing = useLibraryStore((state) => state.refreshing);
  const status = useLibraryStore((state) => state.tracksStatus);
  const { t } = useLingui();

  if (collapsed) {
    return null;
  }

  const { current, total } = refresh;

  if (refreshing) {
    const isScanning = total === 0;
    const progress = total > 0 ? Math.round((current / total) * 100) : 100;

    return (
      <div {...stylex.props(styles.status)}>
        <div {...stylex.props(styles.scanRow)}>
          <div {...stylex.props(styles.scanProgressWrap)}>
            {isScanning ? (
              <span
                {...stylex.props(styles.statusText)}
              >{t`scanning tracks...`}</span>
            ) : (
              <ProgressBar
                progress={progress}
                label={total > 0 ? `${current} / ${total}` : ''}
              />
            )}
          </div>
          <button
            type="button"
            onClick={() => void LibraryAPI.cancelScan()}
            {...stylex.props(styles.cancelScanBtn)}
          >
            {t`Cancel`}
          </button>
        </div>
      </div>
    );
  }

  if (status != null) {
    return (
      <div {...stylex.props(styles.status)}>
        <TrackListStatus {...status} />
      </div>
    );
  }

  return null;
}

const styles = stylex.create({
  sidebar: {
    width: {
      default: 'var(--shell-sidebar-width)',
      '@media (max-width: 1100px)': 'var(--shell-sidebar-collapsed-width)',
    },
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    paddingTop: '48px',
    backgroundColor: 'transparent',
    overflow: 'hidden',
    transitionProperty: 'width',
    transitionDuration: 'var(--md-sys-motion-duration-medium)',
    transitionTimingFunction: 'var(--md-sys-motion-easing-emphasized)',
  },
  sidebarCollapsed: {
    width: 'var(--shell-sidebar-collapsed-width)',
  },
  sidebarHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: {
      default: 'space-between',
      '@media (max-width: 1100px)': 'center',
    },
    paddingBlock: '8px',
    paddingInline: {
      default: '12px',
      '@media (max-width: 1100px)': '0px',
    },
    flexShrink: 0,
  },
  sectionLabel: {
    display: {
      default: 'inline',
      '@media (max-width: 1100px)': 'none',
    },
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: 'var(--md-sys-typescale-label-medium-line-height)',
    fontWeight: 600,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: 'var(--md-sys-color-on-surface-variant)',
    paddingInlineStart: '4px',
  },
  centered: {
    justifyContent: 'center',
    paddingInline: 0,
  },
  collapseButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '28px',
    height: '28px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--md-sys-motion-duration-hover)',
  },
  nav: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minHeight: 0,
    overflowY: 'auto',
    paddingBlock: '4px',
    paddingInline: '6px',
  },
  navList: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '3px',
    margin: 0,
    padding: 0,
    listStyle: 'none',
  },
  navItem: {
    display: 'flex',
  },
  navIcon: {
    flexShrink: 0,
  },
  navLink: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: {
      default: 'flex-start',
      '@media (max-width: 1100px)': 'center',
    },
    columnGap: {
      default: '12px',
      '@media (max-width: 1100px)': '0px',
    },
    height: '38px',
    paddingInline: {
      default: '14px',
      '@media (max-width: 1100px)': '0px',
    },
    borderRadius: {
      default: 'var(--radius-md)',
      '[data-status="active"]': 'var(--radius-pill)',
    },
    color: {
      default: 'var(--md-sys-color-on-surface-variant)',
      ':hover': 'var(--md-sys-color-on-surface)',
      '[data-status="active"]': 'var(--md-sys-color-on-secondary-container)',
    },
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-surface-container-high) 65%, transparent)',
      '[data-status="active"]': 'var(--md-sys-color-secondary-container)',
    },
    boxShadow: {
      default: 'none',
      '[data-status="active"]': 'inset 0 1px 0 var(--surface-sheen)',
    },
    fontWeight: {
      default: 500,
      '[data-status="active"]': 600,
    },
    fontVariationSettings: {
      default: '"ROND" 20, "GRAD" 0',
      ':hover': '"ROND" 20, "GRAD" 35',
      '[data-status="active"]': '"ROND" 30, "GRAD" 45',
    },
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    textDecorationLine: 'none',
    whiteSpace: 'nowrap',
    flexGrow: 1,
    minWidth: 0,
    transitionProperty: 'border-radius, background-color, color',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  actionButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: {
      default: 'flex-start',
      '@media (max-width: 1100px)': 'center',
    },
    columnGap: {
      default: '12px',
      '@media (max-width: 1100px)': '0px',
    },
    height: '38px',
    paddingInline: {
      default: '14px',
      '@media (max-width: 1100px)': '0px',
    },
    borderWidth: 0,
    borderRadius: 'var(--radius-md)',
    color: {
      default: 'var(--md-sys-color-on-surface-variant)',
      ':hover': 'var(--md-sys-color-on-surface)',
    },
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-surface-container-high) 65%, transparent)',
    },
    fontFamily: 'var(--font-sans)',
    fontWeight: 500,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    whiteSpace: 'nowrap',
    flexGrow: 1,
    minWidth: 0,
    cursor: 'pointer',
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  navLinkCollapsed: {
    justifyContent: 'center',
    paddingInline: 0,
    columnGap: 0,
  },
  navLabel: {
    display: {
      default: 'inline',
      '@media (max-width: 1100px)': 'none',
    },
    flexGrow: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  navCount: {
    display: {
      default: 'inline',
      '@media (max-width: 1100px)': 'none',
    },
    flexShrink: 0,
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: 'var(--md-sys-typescale-label-medium-line-height)',
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--md-sys-color-on-surface-variant)',
    opacity: 0.78,
  },
  playlistsGroup: {
    marginTop: '8px',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '6px',
  },
  playlistsHeader: {
    display: {
      default: 'flex',
      '@media (max-width: 1100px)': 'none',
    },
    alignItems: 'center',
    paddingInline: '10px',
    paddingTop: '2px',
  },
  sidebarFooter: {
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: '8px',
    paddingTop: '8px',
    paddingBottom: '96px',
    paddingInline: '6px',
  },
  wavyDividerWrap: {
    display: {
      default: 'flex',
      '@media (max-width: 1100px)': 'none',
    },
    alignItems: 'center',
    paddingInline: '10px',
    paddingBlock: '2px',
    color:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 55%, transparent)',
  },
  wavyDividerSvg: {
    display: 'block',
    width: '100%',
    height: '8px',
  },
  status: {
    display: {
      default: 'block',
      '@media (max-width: 1100px)': 'none',
    },
    width: '100%',
    paddingInline: '8px',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  statusText: {
    display: 'block',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  scanRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '8px',
  },
  scanProgressWrap: {
    flexGrow: 1,
    minWidth: 0,
  },
  cancelScanBtn: {
    flexShrink: 0,
    minHeight: '28px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--md-sys-color-secondary-container)',
      ':hover': 'var(--md-sys-color-primary-container)',
    },
    color: 'var(--md-sys-color-on-secondary-container)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
});
