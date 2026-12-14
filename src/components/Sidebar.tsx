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
import {
  allPlaylistsQuery,
  allTracksQuery,
  favouriteTracksQuery,
} from '../lib/queries';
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
  icon: IconName | 'heart';
  count?: number;
  collapsed: boolean;
  onContextMenu?: (event: React.MouseEvent) => void;
};

function HeartIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...stylex.props(styles.navIcon)}
    >
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  );
}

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
        {icon === 'heart' ? (
          <HeartIcon size={18} />
        ) : (
          <Icon name={icon} size={16} xstyle={styles.navIcon} />
        )}
        {!collapsed && <span {...stylex.props(styles.navLabel)}>{label}</span>}
        {!collapsed && count != null && (
          <span {...stylex.props(styles.navCount)}>{count}</span>
        )}
      </Link>
    </li>
  );
}

/**
 * Sosu-style flat left sidebar over `--canvas` with collapsible Library and
 * Playlists sections, live counts, Liked link, and Settings footer.
 */
export default function Sidebar() {
  const { t } = useLingui();
  const [collapsed, setCollapsed] = useState(false);
  const [libraryExpanded, setLibraryExpanded] = useState(true);
  const [playlistsExpanded, setPlaylistsExpanded] = useState(true);
  const invalidate = useInvalidate();
  const navigate = useNavigate();

  const { data: tracks = [] } = useQuery(allTracksQuery);
  const { data: playlists = [] } = useQuery(allPlaylistsQuery);
  const { data: favouriteTracks = [] } = useQuery(favouriteTracksQuery);

  const collectionCounts = useMemo(
    () => ({
      songs: tracks.length,
      albums: buildAlbums(tracks).length,
      artists: buildArtists(tracks).length,
      folders: buildFolders(tracks).length,
    }),
    [tracks],
  );

  const likedCount = useMemo(() => {
    if (favouriteTracks.length === 0 || tracks.length === 0) {
      return 0;
    }
    const trackIdSet = new Set(tracks.map((tr) => tr.id));
    return favouriteTracks.filter((fav) => trackIdSet.has(fav.track_id)).length;
  }, [tracks, favouriteTracks]);

  const counts = {
    ...collectionCounts,
    playlists: playlists.length,
    liked: likedCount,
  };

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
      <nav aria-label={t`Main navigation`} {...stylex.props(styles.nav)}>
        <div
          {...stylex.props(
            styles.sectionHeaderRow,
            collapsed && styles.centered,
          )}
        >
          {!collapsed && (
            <button
              type="button"
              onClick={() => setLibraryExpanded((v) => !v)}
              aria-expanded={libraryExpanded}
              {...stylex.props(styles.sectionToggleBtn)}
            >
              <span {...stylex.props(styles.sectionTitleWrap)}>
                <Icon name="disc" size={16} />
                <span>{t`Library`}</span>
              </span>
              <Icon
                name={libraryExpanded ? 'chevronDown' : 'chevronUp'}
                size={12}
              />
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            title={collapsed ? t`Expand` : t`Collapse`}
            aria-label={collapsed ? t`Expand` : t`Collapse`}
            aria-expanded={!collapsed}
            {...stylex.props(styles.collapseButton)}
          >
            <Icon name={collapsed ? 'chevronDown' : 'chevronUp'} size={12} />
          </button>
        </div>

        {(libraryExpanded || collapsed) && (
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
            <NavItem
              to="/liked"
              label={t`Liked`}
              icon="heart"
              count={counts.liked > 0 ? counts.liked : undefined}
              collapsed={collapsed}
            />
          </ul>
        )}

        <div {...stylex.props(styles.playlistsGroup)}>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setPlaylistsExpanded((v) => !v)}
              aria-expanded={playlistsExpanded}
              {...stylex.props(styles.sectionToggleBtn)}
            >
              <span {...stylex.props(styles.sectionTitleWrap)}>
                <Icon name="playlist" size={16} />
                <span>{t`Playlists`}</span>
              </span>
              <Icon
                name={playlistsExpanded ? 'chevronDown' : 'chevronUp'}
                size={12}
              />
            </button>
          )}

          {(playlistsExpanded || collapsed) && (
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
                  <Icon name="plus" size={16} xstyle={styles.navIcon} />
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
          )}
        </div>
      </nav>

      <div {...stylex.props(styles.sidebarFooter)}>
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
    paddingTop: '4px',
    backgroundColor: 'transparent',
    overflow: 'hidden',
    transitionProperty: 'width',
    transitionDuration: 'var(--md-sys-motion-duration-medium)',
    transitionTimingFunction: 'var(--md-sys-motion-easing-emphasized)',
  },
  sidebarCollapsed: {
    width: 'var(--shell-sidebar-collapsed-width)',
  },
  sectionHeaderRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: {
      default: 'space-between',
      '@media (max-width: 1100px)': 'center',
    },
    paddingBlock: '4px',
    paddingInline: {
      default: '8px',
      '@media (max-width: 1100px)': '0px',
    },
    flexShrink: 0,
  },
  sectionToggleBtn: {
    display: {
      default: 'flex',
      '@media (max-width: 1100px)': 'none',
    },
    alignItems: 'center',
    justifyContent: 'space-between',
    flexGrow: 1,
    minWidth: 0,
    paddingBlock: '6px',
    paddingInline: '6px',
    borderRadius: 'var(--radius-sm)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    fontWeight: 620,
    cursor: 'pointer',
  },
  sectionTitleWrap: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
  },
  centered: {
    justifyContent: 'center',
    paddingInline: 0,
  },
  collapseButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '26px',
    height: '26px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
    flexShrink: 0,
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
    rowGap: '2px',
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
    height: '36px',
    paddingInline: {
      default: '12px',
      '@media (max-width: 1100px)': '0px',
    },
    borderRadius: 'var(--radius-md)',
    color: {
      default: 'var(--md-sys-color-on-surface-variant)',
      ':hover': 'var(--md-sys-color-on-surface)',
      '[data-status="active"]': 'var(--md-sys-color-on-secondary-container)',
    },
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container)',
      '[data-status="active"]': 'var(--md-sys-color-secondary-container)',
    },
    fontWeight: {
      default: 500,
      '[data-status="active"]': 620,
    },
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    textDecorationLine: 'none',
    whiteSpace: 'nowrap',
    flexGrow: 1,
    minWidth: 0,
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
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
    height: '36px',
    paddingInline: {
      default: '12px',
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
      ':hover': 'var(--md-sys-color-surface-container)',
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
    marginTop: '14px',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '4px',
  },
  sidebarFooter: {
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: '6px',
    paddingTop: '8px',
    paddingBottom: '6px',
    paddingInline: '6px',
    borderTopWidth: '1px',
    borderTopStyle: 'solid',
    borderTopColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 24%, transparent)',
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
