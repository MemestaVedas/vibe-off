import { Menu } from '@base-ui/react/menu';
import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { ask } from '@tauri-apps/plugin-dialog';
import { useCallback, useMemo, useRef, useState } from 'react';

import PlaylistsAPI from '../api/PlaylistsAPI';
import CollectionHero, { type HeroChip } from '../components/CollectionHero';
import Icon from '../components/Icon';
import TrackList from '../components/TrackList';
import Link from '../elements/Link';
import View from '../elements/View';
import * as ViewMessage from '../elements/ViewMessage';
import type { Track } from '../generated/typings';
import useCover from '../hooks/useCover';
import useCoverPalette, { heroPaletteToStyle } from '../hooks/useCoverPalette';
import useGlobalTrackListStatus from '../hooks/useGlobalTrackListStatus';
import useInvalidate from '../hooks/useInvalidate';
import DatabaseBridge from '../lib/bridge-database';
import {
  formatCollectionDuration,
  getPrimaryArtist,
} from '../lib/library-collections';
import {
  type PlaylistPrecacheProgress,
  precachePlaylistLyrics,
} from '../lib/lyrics-preloader';
import player from '../lib/player';
import { allPlaylistsQuery, allTracksQuery, configQuery } from '../lib/queries';
import queryClient from '../lib/query-client';
import toastManager from '../lib/toast-manager';
import { filterTracks, stripAccents } from '../lib/utils-library';
import type { QueueOrigin } from '../types/museeks';

export const Route = createFileRoute('/playlists/$playlistID')({
  component: ViewPlaylistDetails,
  loader: async ({ params }) => {
    try {
      const [playlists, allTracks] = await Promise.all([
        queryClient.ensureQueryData(allPlaylistsQuery),
        queryClient.ensureQueryData(allTracksQuery),
      ]);

      const cachedPlaylist = playlists.find((p) => p.id === params.playlistID);
      if (cachedPlaylist) {
        const trackById = new Map(allTracks.map((t) => [t.id, t]));
        const playlistTracks = cachedPlaylist.tracks
          .map((id) => trackById.get(id))
          .filter((t): t is Track => t !== undefined);
        if (playlistTracks.length === cachedPlaylist.tracks.length) {
          return { playlist: cachedPlaylist, playlistTracks };
        }
      }

      const playlist = await DatabaseBridge.getPlaylist(params.playlistID);
      const playlistTracks = await DatabaseBridge.getTracks(playlist.tracks);

      return { playlist, playlistTracks };
    } catch (err) {
      if (err === 'Playlist not found') {
        throw redirect({ to: '/playlists' });
      }

      throw err;
    }
  },
});

function ViewPlaylistDetails() {
  const { playlist, playlistTracks } = Route.useLoaderData();
  const { playlistID } = Route.useParams();
  const { data: playlists = [] } = useQuery(allPlaylistsQuery);
  const config = useSuspenseQuery(configQuery).data;
  const { t } = useLingui();
  const navigate = useNavigate();
  const invalidate = useInvalidate();

  const [localQuery, setLocalQuery] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(playlist.name);
  const [precacheProgress, setPrecacheProgress] =
    useState<PlaylistPrecacheProgress | null>(null);
  const precacheAbortRef = useRef<AbortController | null>(null);

  const filteredTracks = useMemo(() => {
    const normalized = stripAccents(localQuery.trim());
    return filterTracks(playlistTracks, normalized);
  }, [playlistTracks, localQuery]);

  useGlobalTrackListStatus(filteredTracks);

  const coverTracks = useMemo(() => {
    const picks: Track[] = [];
    const seen = new Set<string>();
    for (const track of playlistTracks) {
      const key = `${getPrimaryArtist(track)}::${track.album}`;
      if (!seen.has(key)) {
        seen.add(key);
        picks.push(track);
      }
      if (picks.length >= 4) break;
    }
    if (picks.length === 0 && playlistTracks.length > 0) {
      picks.push(playlistTracks[0]);
    }
    return picks;
  }, [playlistTracks]);

  const primaryCover = useCover(coverTracks[0] ?? null);
  const { heroPalette } = useCoverPalette(primaryCover);
  const heroStyle = useMemo(
    () => heroPaletteToStyle(heroPalette),
    [heroPalette],
  );

  const totalDuration = useMemo(
    () => playlistTracks.reduce((acc, item) => acc + item.duration, 0),
    [playlistTracks],
  );

  const queueOrigin = useMemo(
    () => ({ type: 'playlist', playlistID }) satisfies QueueOrigin,
    [playlistID],
  );

  const handlePlay = useCallback(() => {
    if (filteredTracks.length === 0) return;
    void player.start(filteredTracks, filteredTracks[0].id, queueOrigin);
  }, [filteredTracks, queueOrigin]);

  const handleShuffle = useCallback(() => {
    if (filteredTracks.length === 0) return;
    const shuffled = [...filteredTracks].sort(() => Math.random() - 0.5);
    void player.start(shuffled, shuffled[0].id, queueOrigin);
  }, [filteredTracks, queueOrigin]);

  const onReorder = useCallback(
    async (tracks: Track[]) => {
      await PlaylistsAPI.reorderTracks(playlistID, tracks);
      await invalidate();
    },
    [invalidate, playlistID],
  );

  const handleRenameSubmit = useCallback(async () => {
    const trimmed = renameValue.trim();
    if (trimmed.length > 0 && trimmed !== playlist.name) {
      await PlaylistsAPI.rename(playlistID, trimmed);
      await invalidate();
    }
    setIsRenaming(false);
  }, [invalidate, playlist.name, playlistID, renameValue]);

  const handleDelete = useCallback(async () => {
    const confirmed = await ask(
      t`Are you sure you want to delete "${playlist.name}"?`,
      {
        title: t`Delete playlist`,
        kind: 'warning',
        cancelLabel: t`Cancel`,
        okLabel: t`Delete`,
      },
    );
    if (confirmed) {
      await PlaylistsAPI.remove(playlistID);
      await invalidate();
      void navigate({ to: '/playlists' });
    }
  }, [invalidate, navigate, playlist.name, playlistID, t]);

  const handlePrecacheLyrics = useCallback(async () => {
    if (playlistTracks.length === 0 || precacheProgress != null) return;
    const controller = new AbortController();
    precacheAbortRef.current = controller;
    setPrecacheProgress({
      completed: 0,
      total: playlistTracks.length,
      currentTitle: playlistTracks[0]?.title ?? '',
    });

    try {
      const summary = await precachePlaylistLyrics(
        playlistTracks,
        (progress) => setPrecacheProgress(progress),
        controller.signal,
      );
      if (summary.cancelled) {
        toastManager.add({
          title: t`Playlist lyrics caching cancelled`,
          type: 'warning',
        });
      } else {
        toastManager.add({
          title: t`Cached ${summary.lyricsCached}/${summary.total} lyrics (${summary.romajiCached} romaji, ${summary.translationCached} translations)`,
          type: 'success',
        });
      }
    } finally {
      precacheAbortRef.current = null;
      setPrecacheProgress(null);
    }
  }, [playlistTracks, precacheProgress, t]);

  const extraContextMenu = useMemo(
    () => [
      {
        label: t`Remove from playlist`,
        action: async (selectedTracks: Set<string>) => {
          await PlaylistsAPI.removeTracks(
            playlistID,
            Array.from(selectedTracks),
          );
          await invalidate();
        },
      },
    ],
    [playlistID, invalidate, t],
  );

  const chips: HeroChip[] = [
    {
      label: plural(playlistTracks.length, {
        one: '# song',
        other: '# songs',
      }),
      icon: 'musicalNotes',
    },
    ...(playlistTracks.length > 0
      ? [
          {
            label: formatCollectionDuration(totalDuration),
            icon: 'clock' as const,
          },
        ]
      : []),
  ];

  const extraActions = (
    <>
      <button
        type="button"
        title={t`Rename playlist`}
        aria-label={t`Rename playlist`}
        onClick={() => {
          setRenameValue(playlist.name);
          setIsRenaming(true);
        }}
        {...stylex.props(styles.iconCircle)}
      >
        <Icon name="edit" size={16} />
      </button>

      <button
        type="button"
        title={t`Delete playlist`}
        aria-label={t`Delete playlist`}
        onClick={() => {
          void handleDelete();
        }}
        {...stylex.props(styles.iconCircle)}
      >
        <Icon name="trash" size={16} />
      </button>

      <Menu.Root>
        <Menu.Trigger
          aria-label={t`More options`}
          title={t`More options`}
          {...stylex.props(styles.iconCircle)}
        >
          <Icon name="moreHorizontal" size={16} />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner
            side="bottom"
            align="start"
            sideOffset={6}
            {...stylex.props(styles.menuPositioner)}
          >
            <Menu.Popup {...stylex.props(styles.menuPopup)}>
              <Menu.Item
                disabled={playlistTracks.length === 0}
                onClick={() => player.addNextInQueue(playlistTracks)}
                {...stylex.props(styles.menuItem)}
              >
                {t`Play next`}
              </Menu.Item>
              <Menu.Item
                disabled={playlistTracks.length === 0}
                onClick={() => player.addToQueue(playlistTracks)}
                {...stylex.props(styles.menuItem)}
              >
                {t`Add to queue`}
              </Menu.Item>
              <Menu.Separator {...stylex.props(styles.menuSeparator)} />
              <Menu.Item
                onClick={() => {
                  void PlaylistsAPI.duplicate(playlistID).then(() =>
                    invalidate(),
                  );
                }}
                {...stylex.props(styles.menuItem)}
              >
                {t`Duplicate`}
              </Menu.Item>
              <Menu.Item
                onClick={() => {
                  void DatabaseBridge.exportPlaylist(playlistID);
                }}
                {...stylex.props(styles.menuItem)}
              >
                {t`Export`}
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </>
  );

  return (
    <View>
      <div style={heroStyle} {...stylex.props(styles.surface)}>
        <CollectionHero
          variant="standard"
          eyebrow={t`Playlist`}
          title={playlist.name}
          chips={chips}
          coverTracks={coverTracks}
          fallbackIcon="playlist"
          onBack={() => {
            void navigate({ to: '/playlists' });
          }}
          onPlay={handlePlay}
          onShuffle={handleShuffle}
          playDisabled={filteredTracks.length === 0}
          extraActions={extraActions}
          isRenaming={isRenaming}
          renameValue={renameValue}
          onRenameChange={setRenameValue}
          onRenameSubmit={() => {
            void handleRenameSubmit();
          }}
          onRenameCancel={() => setIsRenaming(false)}
        />

        {playlistTracks.length > 0 && (
          <div {...stylex.props(styles.filterBar)}>
            <div {...stylex.props(styles.searchPill)}>
              <Icon name="search" size={16} />
              <input
                type="text"
                value={localQuery}
                onChange={(event) => setLocalQuery(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    setLocalQuery('');
                  }
                }}
                placeholder={t`Search this playlist`}
                aria-label={t`Search this playlist`}
                spellCheck={false}
                {...stylex.props(styles.searchInput)}
              />
              {localQuery.length > 0 && (
                <button
                  type="button"
                  onClick={() => setLocalQuery('')}
                  aria-label={t`Clear search`}
                  {...stylex.props(styles.clearBtn)}
                >
                  &times;
                </button>
              )}
            </div>

            {precacheProgress == null ? (
              <button
                type="button"
                onClick={() => {
                  void handlePrecacheLyrics();
                }}
                {...stylex.props(styles.cachePillBtn)}
              >
                <Icon name="microphone" size={16} />
                <span>{t`Cache lyrics & JP`}</span>
              </button>
            ) : (
              <div {...stylex.props(styles.cacheProgressWrap)}>
                <span {...stylex.props(styles.cacheProgressText)}>
                  {t`Caching ${precacheProgress.completed} / ${precacheProgress.total}...`}
                </span>
                <button
                  type="button"
                  onClick={() => precacheAbortRef.current?.abort()}
                  {...stylex.props(styles.cacheCancelBtn)}
                >
                  {t`Cancel`}
                </button>
              </div>
            )}
          </div>
        )}

        <div {...stylex.props(styles.listWrap)}>
          {playlistTracks.length === 0 ? (
            <ViewMessage.Notice>
              <p>
                <Trans>Empty playlist</Trans>
              </p>
              <ViewMessage.Sub>
                <Trans>
                  You can add tracks from the{' '}
                  <Link linkOptions={{ to: '/library' }}>library view</Link>
                </Trans>
              </ViewMessage.Sub>
            </ViewMessage.Notice>
          ) : filteredTracks.length === 0 ? (
            <ViewMessage.Notice>
              <p>
                <Trans>Your search returned no results</Trans>
              </p>
            </ViewMessage.Notice>
          ) : (
            <TrackList
              layout="default"
              data={filteredTracks}
              tracksDensity={config.track_view_density}
              playlists={playlists}
              queueOrigin={queueOrigin}
              onReorder={onReorder}
              reorderable={localQuery.trim().length === 0}
              extraContextMenu={extraContextMenu}
            />
          )}
        </div>
      </div>
    </View>
  );
}

const styles = stylex.create({
  surface: {
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor:
      'var(--hero-bg, var(--md-sys-color-surface-container-low))',
    color: 'var(--hero-fg, var(--md-sys-color-on-surface))',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-ambient)',
  },
  filterBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '10px',
    paddingInline: '24px',
    paddingBottom: '8px',
    flexShrink: 0,
  },
  cachePillBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '6px',
    height: '32px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'var(--hero-action-bg, var(--md-sys-color-surface-container-high))',
      ':hover':
        'var(--hero-action-hover-bg, var(--md-sys-color-surface-container-highest))',
    },
    color: 'var(--hero-action-fg, var(--md-sys-color-on-surface))',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  cacheProgressWrap: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '8px',
    height: '32px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-surface-container-high)',
  },
  cacheProgressText: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--hero-fg, var(--md-sys-color-on-surface))',
  },
  cacheCancelBtn: {
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--md-sys-color-primary)',
    fontWeight: 650,
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    cursor: 'pointer',
    padding: 0,
  },
  searchPill: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '8px',
    width: 'min(300px, 100%)',
    height: '34px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor:
      'var(--hero-search-bg, var(--md-sys-color-surface-container-high))',
    color: 'var(--hero-fg-muted, var(--md-sys-color-on-surface-variant))',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: {
      default: 'transparent',
      ':focus-within': 'var(--md-sys-color-primary)',
    },
  },
  searchInput: {
    flexGrow: 1,
    minWidth: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--hero-fg, var(--md-sys-color-on-surface))',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    outlineStyle: 'none',
  },
  clearBtn: {
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--hero-fg-muted, var(--md-sys-color-on-surface-variant))',
    cursor: 'pointer',
    fontSize: '16px',
    lineHeight: 1,
    padding: 0,
  },
  listWrap: {
    flexGrow: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    paddingInline: '12px',
  },
  iconCircle: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '40px',
    height: '40px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'var(--hero-action-bg, var(--md-sys-color-surface-container-high))',
      ':hover':
        'var(--hero-action-hover-bg, var(--md-sys-color-surface-container-highest))',
    },
    color: 'var(--hero-action-fg, var(--md-sys-color-on-surface))',
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  menuPositioner: {
    zIndex: 60,
  },
  menuPopup: {
    minWidth: '180px',
    paddingBlock: '6px',
    paddingInline: '6px',
    borderRadius: 'var(--radius-lg)',
    backgroundColor: 'var(--surface-glass-high)',
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'var(--elevation-2), inset 0 1px 0 var(--surface-sheen)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 45%, transparent)',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '2px',
  },
  menuItem: {
    paddingBlock: '8px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-md)',
    color: 'var(--md-sys-color-on-surface)',
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 9%, transparent)',
      '[data-highlighted]':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 9%, transparent)',
    },
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    fontWeight: 500,
    cursor: 'pointer',
    outlineStyle: 'none',
  },
  menuSeparator: {
    height: '1px',
    marginBlock: '4px',
    marginInline: '6px',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 45%, transparent)',
  },
});
