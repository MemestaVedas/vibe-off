import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useNavigate } from '@tanstack/react-router';
import {
  Menu,
  MenuItem,
  PredefinedMenuItem,
  Submenu,
} from '@tauri-apps/api/menu';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';
import { ask } from '@tauri-apps/plugin-dialog';
import { revealItemInDir } from '@tauri-apps/plugin-opener';
import type React from 'react';
import { useCallback, useMemo, useState } from 'react';

import LibraryAPI from '../api/LibraryAPI';
import PlaylistsAPI from '../api/PlaylistsAPI';
import type { Config, Playlist, Track } from '../generated/typings';
import useCover from '../hooks/useCover';
import useFormattedDuration from '../hooks/useFormattedDuration';
import useInvalidate from '../hooks/useInvalidate';
import useInView from '../hooks/useInView';
import useMetadataDisplayMode from '../hooks/useMetadataDisplayMode';
import usePlayingTrackID from '../hooks/usePlayingTrackID';
import BridgeDatabase from '../lib/bridge-database';
import {
  formatTrackAlbum,
  formatTrackArtists,
  formatTrackTitle,
} from '../lib/display-name';
import {
  encodeCollectionKey,
  getPrimaryArtist,
  getTrackFormatBadge,
} from '../lib/library-collections';
import player from '../lib/player';
import toastManager from '../lib/toast-manager';
import { logAndNotifyError } from '../lib/utils';
import { filterTracks, stripAccents } from '../lib/utils-library';
import type { QueueOrigin } from '../types/museeks';
import Icon from './Icon';
import PlayingIndicator from './PlayingIndicator';
import TrackHeartButton from './TrackHeartButton';

type Props = {
  tracks: Track[];
  queueOrigin: QueueOrigin;
  playlists: Playlist[];
  tracksDensity: Config['track_view_density'];
  showCover?: boolean;
  showAlbumColumn?: boolean;
  groupByDisc?: boolean;
  searchPlaceholder: string;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
};

function RowThumb({ track }: { track: Track }) {
  const { ref, inView } = useInView<HTMLDivElement>();
  const url = useCover(track, inView);
  if (url == null) {
    return (
      <div
        ref={ref}
        {...stylex.props(styles.rowThumbFallback)}
        aria-hidden="true"
      >
        <Icon name="musicalNotes" size={16} />
      </div>
    );
  }
  return (
    <div ref={ref} {...stylex.props(styles.rowThumb)}>
      <img
        src={url}
        alt=""
        draggable={false}
        {...stylex.props(styles.rowThumb)}
      />
    </div>
  );
}

type RowProps = {
  track: Track;
  displayIndex: number;
  selected: boolean;
  isPlaying: boolean;
  compact: boolean;
  showCover: boolean;
  showAlbumColumn: boolean;
  onSelect: (event: React.MouseEvent, trackId: string) => void;
  onPlay: (trackId: string) => void;
  onContextMenu: (event: React.MouseEvent, track: Track) => void;
  onOpenAlbum: (track: Track) => void;
};

function CollectionTrackRow({
  track,
  displayIndex,
  selected,
  isPlaying,
  compact,
  showCover,
  showAlbumColumn,
  onSelect,
  onPlay,
  onContextMenu,
  onOpenAlbum,
}: RowProps) {
  const { t } = useLingui();
  const displayMode = useMetadataDisplayMode();
  const duration = useFormattedDuration(track.duration);
  const badge = getTrackFormatBadge(track);
  const trackNo = track.track_no ?? displayIndex;
  const displayTitle = formatTrackTitle(track, displayMode);
  const displayArtists = formatTrackArtists(track, displayMode);
  const displayAlbum = formatTrackAlbum(track, displayMode);

  return (
    <li
      role="option"
      aria-selected={selected}
      data-is-playing={isPlaying}
      data-track-id={track.id}
      tabIndex={0}
      onClick={(event) => onSelect(event, track.id)}
      onDoubleClick={() => onPlay(track.id)}
      onContextMenu={(event) => onContextMenu(event, track)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          onPlay(track.id);
        }
      }}
      {...stylex.props(
        styles.row,
        compact && styles.rowCompact,
        isPlaying && styles.rowPlaying,
        selected && styles.rowSelected,
        stylex.defaultMarker(),
      )}
    >
      <div {...stylex.props(styles.colIndex)}>
        {isPlaying ? (
          <PlayingIndicator />
        ) : (
          <>
            <span {...stylex.props(styles.indexNum)}>{trackNo}</span>
            <button
              type="button"
              tabIndex={-1}
              aria-label={t`Play ${track.title}`}
              onClick={(event) => {
                event.stopPropagation();
                onPlay(track.id);
              }}
              {...stylex.props(styles.indexPlayBtn)}
            >
              <Icon name="play" size={12} />
            </button>
          </>
        )}
      </div>

      <div {...stylex.props(styles.colTitle)}>
        {showCover && (
          <div {...stylex.props(styles.rowThumbWrap)}>
            <RowThumb track={track} />
          </div>
        )}
        <div {...stylex.props(styles.titleStack)}>
          <div {...stylex.props(styles.titleLine)}>
            <span
              {...stylex.props(
                styles.trackTitle,
                isPlaying && styles.trackTitlePlaying,
              )}
            >
              {displayTitle}
            </span>
          </div>
          <div {...stylex.props(styles.artistLine)}>
            {badge != null && (
              <span {...stylex.props(styles.qualityBadge)}>{badge}</span>
            )}
            <span {...stylex.props(styles.artistText)}>{displayArtists}</span>
          </div>
        </div>
      </div>

      {showAlbumColumn && (
        <div {...stylex.props(styles.colAlbum)}>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onOpenAlbum(track);
            }}
            {...stylex.props(styles.albumLink)}
          >
            {displayAlbum}
          </button>
        </div>
      )}

      <div {...stylex.props(styles.colDuration)}>
        <TrackHeartButton trackId={track.id} />
        <span>{duration}</span>
      </div>
    </li>
  );
}

export default function CollectionTrackList({
  tracks,
  queueOrigin,
  playlists,
  tracksDensity,
  showCover = false,
  showAlbumColumn = false,
  groupByDisc = false,
  searchPlaceholder,
  searchInputRef,
}: Props) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const playingTrackId = usePlayingTrackID();
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const filteredTracks = useMemo(() => {
    const normalized = stripAccents(query.trim());
    return filterTracks(tracks, normalized);
  }, [tracks, query]);

  const discCount = useMemo(() => {
    const discs = new Set(tracks.map((track) => track.disk_no ?? 1));
    return discs.size;
  }, [tracks]);

  const showDiscHeaders = groupByDisc && discCount > 1;
  const compact = tracksDensity === 'compact';

  const handlePlay = useCallback(
    (trackId: string) => {
      void player.start(filteredTracks, trackId, queueOrigin);
    },
    [filteredTracks, queueOrigin],
  );

  const handleSelect = useCallback(
    (event: React.MouseEvent, trackId: string) => {
      if (event.ctrlKey || event.metaKey) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(trackId)) {
            next.delete(trackId);
          } else {
            next.add(trackId);
          }
          return next;
        });
        return;
      }
      setSelectedIds(new Set([trackId]));
    },
    [],
  );

  const handleOpenAlbum = useCallback(
    (track: Track) => {
      const owner = track.is_compilation
        ? '__compilation__'
        : getPrimaryArtist(track);
      const albumKey = `${owner}::${track.album.trim() || 'Unknown Album'}`;
      void navigate({
        to: '/albums/$albumID',
        params: { albumID: encodeCollectionKey(albumKey) },
      });
    },
    [navigate],
  );

  const handleContextMenu = useCallback(
    async (event: React.MouseEvent, track: Track) => {
      event.preventDefault();
      const targetIds = selectedIds.has(track.id)
        ? Array.from(selectedIds)
        : [track.id];
      setSelectedIds(new Set(targetIds));

      const playlistSubMenuItems = [
        MenuItem.new({
          text: t`Create new playlist...`,
          async action() {
            await PlaylistsAPI.create(t`New playlist`, targetIds);
            await invalidate();
          },
        }),
        PredefinedMenuItem.new({ item: 'Separator' }),
        ...(playlists.length === 0
          ? [MenuItem.new({ text: t`No playlists`, enabled: false })]
          : playlists.map((playlist) =>
              MenuItem.new({
                text: playlist.name,
                async action() {
                  await PlaylistsAPI.addTracks(playlist.id, targetIds);
                  toastManager.add({
                    title: t`${targetIds.length} track(s) were added to "${playlist.name}"`,
                    type: 'success',
                  });
                },
              }),
            )),
      ];

      const playlistSubMenu = await Promise.all(playlistSubMenuItems);
      const artistsAndAlbum = [...new Set([...track.artists, track.album])];
      const copyables = [...new Set([track.title, ...artistsAndAlbum])];

      const items = await Promise.all([
        MenuItem.new({
          text: plural(targetIds.length, {
            one: '# track selected',
            other: '# tracks selected',
          }),
          enabled: false,
        }),
        PredefinedMenuItem.new({ item: 'Separator' }),
        MenuItem.new({
          text: t`Add to queue`,
          async action() {
            player.addToQueue(await BridgeDatabase.getTracks(targetIds));
          },
        }),
        MenuItem.new({
          text: t`Play next`,
          async action() {
            player.addNextInQueue(await BridgeDatabase.getTracks(targetIds));
          },
        }),
        PredefinedMenuItem.new({ item: 'Separator' }),
        Submenu.new({
          text: t`Add to playlist`,
          items: playlistSubMenu,
        }),
        PredefinedMenuItem.new({ item: 'Separator' }),
        ...artistsAndAlbum.map((item) =>
          MenuItem.new({
            text: t`Search for "${item}"`,
            action: () => {
              LibraryAPI.search(item);
            },
          }),
        ),
        PredefinedMenuItem.new({ item: 'Separator' }),
        ...copyables.map((item) =>
          MenuItem.new({
            text: t`Copy "${item}"`,
            action: () => {
              writeText(item).catch(logAndNotifyError);
            },
          }),
        ),
        PredefinedMenuItem.new({ item: 'Separator' }),
        MenuItem.new({
          text: t`Edit track`,
          action: () => {
            void navigate({
              to: '/tracks/$trackID',
              params: { trackID: track.id },
            });
          },
        }),
        MenuItem.new({
          text: t`Show in file manager`,
          action: async () => {
            await revealItemInDir(track.path);
          },
        }),
        MenuItem.new({
          text: t`Remove from library`,
          action: async () => {
            const confirm = await ask(
              t`Are you sure you want to remove ${targetIds.length} track(s) from your library?`,
              {
                title: t`Remove tracks`,
                kind: 'warning',
                cancelLabel: t`Cancel`,
                okLabel: t`Remove`,
              },
            );
            if (confirm) {
              await LibraryAPI.removeTracks(targetIds);
              await invalidate();
            }
          },
        }),
      ]);

      const menu = await Menu.new({ items });
      await menu.popup().catch(logAndNotifyError);
    },
    [invalidate, navigate, playlists, selectedIds, t],
  );

  let previousDisc: number | null = null;

  return (
    <div {...stylex.props(styles.section)}>
      <div {...stylex.props(styles.columnHeader)}>
        <span {...stylex.props(styles.colIndex)}>#</span>
        <span {...stylex.props(styles.colTitleLabel)}>{t`Title`}</span>
        {showAlbumColumn && (
          <span {...stylex.props(styles.colAlbumLabel)}>{t`Album`}</span>
        )}
        <span
          {...stylex.props(styles.colDurationLabel)}
          title={t`Duration`}
          aria-label={t`Duration`}
        >
          <Icon name="clock" size={12} />
        </span>
      </div>

      <div {...stylex.props(styles.searchRow)}>
        <div {...stylex.props(styles.searchPill)}>
          <Icon name="search" size={16} />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setQuery('');
              }
            }}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            spellCheck={false}
            {...stylex.props(styles.searchInput)}
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={t`Clear search`}
              {...stylex.props(styles.clearBtn)}
            >
              &times;
            </button>
          )}
        </div>
      </div>

      {filteredTracks.length === 0 ? (
        <div {...stylex.props(styles.emptySearch)} role="status">
          {t`No tracks match your filter`}
        </div>
      ) : (
        <ul
          role="listbox"
          aria-label={t`Track list`}
          aria-multiselectable="true"
          {...stylex.props(styles.list)}
        >
          {filteredTracks.map((track, idx) => {
            const disc = track.disk_no ?? 1;
            const renderDiscDivider = showDiscHeaders && disc !== previousDisc;
            previousDisc = disc;

            return (
              <div key={track.id} {...stylex.props(styles.rowGroup)}>
                {renderDiscDivider && (
                  <li {...stylex.props(styles.discHeader)}>
                    <Icon name="disc" size={12} />
                    <span>{t`Disc ${disc}`}</span>
                  </li>
                )}
                <CollectionTrackRow
                  track={track}
                  displayIndex={idx + 1}
                  selected={selectedIds.has(track.id)}
                  isPlaying={playingTrackId === track.id}
                  compact={compact}
                  showCover={showCover}
                  showAlbumColumn={showAlbumColumn}
                  onSelect={handleSelect}
                  onPlay={handlePlay}
                  onContextMenu={(event, target) => {
                    void handleContextMenu(event, target);
                  }}
                  onOpenAlbum={handleOpenAlbum}
                />
              </div>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const styles = stylex.create({
  section: {
    display: 'flex',
    flexDirection: 'column',
    paddingInline: '24px',
    paddingBottom: '104px',
  },
  columnHeader: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '12px',
    paddingInline: '12px',
    paddingBottom: '8px',
    borderBottomWidth: '1px',
    borderBottomStyle: 'solid',
    borderBottomColor:
      'color-mix(in srgb, var(--hero-fg, var(--md-sys-color-outline-variant)) 14%, transparent)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 650,
    letterSpacing: '0.07em',
    textTransform: 'uppercase',
    color: 'var(--hero-fg-muted, var(--md-sys-color-on-surface-variant))',
  },
  searchRow: {
    paddingTop: '12px',
    paddingBottom: '12px',
  },
  searchPill: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '8px',
    width: 'min(320px, 100%)',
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
  list: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '4px',
    listStyle: 'none',
    margin: 0,
    padding: 0,
  },
  rowGroup: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '4px',
  },
  discHeader: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '6px',
    paddingTop: '10px',
    paddingBottom: '4px',
    paddingInline: '12px',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 700,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: 'var(--hero-fg-muted, var(--md-sys-color-on-surface-variant))',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '12px',
    minHeight: '50px',
    paddingBlock: '6px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-md)',
    backgroundColor: {
      default: 'var(--hero-row-bg, var(--md-sys-color-surface-container))',
      ':hover':
        'var(--hero-row-hover-bg, var(--md-sys-color-surface-container-high))',
    },
    color: 'var(--hero-fg, var(--md-sys-color-on-surface))',
    cursor: 'default',
    userSelect: 'none',
    outlineOffset: '2px',
    outlineWidth: {
      default: '0px',
      ':focus-visible': '2px',
    },
    outlineStyle: {
      default: 'none',
      ':focus-visible': 'solid',
    },
    outlineColor: {
      default: 'transparent',
      ':focus-visible': 'var(--md-sys-color-primary)',
    },
    fontVariationSettings: {
      default: '"ROND" 20, "GRAD" 0',
      ':hover': '"ROND" 20, "GRAD" 35',
    },
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  rowCompact: {
    minHeight: '40px',
    paddingBlock: '4px',
  },
  rowPlaying: {
    backgroundColor: {
      default:
        'var(--hero-row-playing-bg, var(--md-sys-color-secondary-container))',
      ':hover':
        'var(--hero-row-playing-bg, var(--md-sys-color-secondary-container))',
    },
    color:
      'var(--hero-row-playing-fg, var(--md-sys-color-on-secondary-container))',
    fontVariationSettings: '"ROND" 25, "GRAD" 45',
  },
  rowSelected: {
    backgroundColor: {
      default: 'var(--md-sys-color-primary-container)',
      ':hover': 'var(--md-sys-color-primary-container)',
    },
    color: 'var(--md-sys-color-on-primary-container)',
  },
  colIndex: {
    width: '32px',
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontVariantNumeric: 'tabular-nums',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    color: 'var(--hero-fg-muted, var(--md-sys-color-on-surface-variant))',
  },
  indexNum: {
    display: {
      default: 'inline',
      [stylex.when.ancestor(':hover')]: 'none',
    },
  },
  indexPlayBtn: {
    display: {
      default: 'none',
      [stylex.when.ancestor(':hover')]: 'inline-flex',
    },
    alignItems: 'center',
    justifyContent: 'center',
    width: '26px',
    height: '26px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--hero-fg, var(--md-sys-color-on-surface))',
    cursor: 'pointer',
    padding: 0,
  },
  colTitle: {
    flexGrow: 1,
    minWidth: 0,
    display: 'flex',
    alignItems: 'center',
    columnGap: '12px',
  },
  colTitleLabel: {
    flexGrow: 1,
    minWidth: 0,
  },
  rowThumbWrap: {
    width: '36px',
    height: '36px',
    borderRadius: 'var(--radius-sm)',
    overflow: 'hidden',
    flexShrink: 0,
    backgroundColor: 'var(--md-sys-color-surface-container-highest)',
  },
  rowThumb: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
  },
  rowThumbFallback: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'var(--hero-fg-muted, var(--md-sys-color-on-surface-variant))',
  },
  titleStack: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '2px',
    minWidth: 0,
    flexGrow: 1,
  },
  titleLine: {
    display: 'flex',
    alignItems: 'center',
    minWidth: 0,
  },
  trackTitle: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: '18px',
    fontWeight: 600,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  trackTitlePlaying: {
    color: 'var(--hero-accent, var(--md-sys-color-primary))',
    fontWeight: 700,
  },
  artistLine: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '6px',
    minWidth: 0,
  },
  qualityBadge: {
    flexShrink: 0,
    paddingBlock: '1px',
    paddingInline: '5px',
    borderRadius: '4px',
    backgroundColor:
      'var(--hero-chip-bg, var(--md-sys-color-surface-container-highest))',
    color: 'var(--hero-chip-fg, var(--md-sys-color-on-surface-variant))',
    fontFamily: 'var(--font-sans)',
    fontSize: '9px',
    lineHeight: '13px',
    fontWeight: 750,
    letterSpacing: '0.04em',
  },
  artistText: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: '16px',
    color: 'var(--hero-fg-muted, var(--md-sys-color-on-surface-variant))',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  colAlbum: {
    width: '26%',
    flexShrink: 0,
    minWidth: 0,
    display: {
      default: 'flex',
      '@media (max-width: 860px)': 'none',
    },
  },
  colAlbumLabel: {
    width: '26%',
    flexShrink: 0,
    display: {
      default: 'block',
      '@media (max-width: 860px)': 'none',
    },
  },
  albumLink: {
    borderWidth: 0,
    backgroundColor: 'transparent',
    padding: 0,
    color: {
      default: 'var(--hero-fg-muted, var(--md-sys-color-on-surface-variant))',
      ':hover': 'var(--hero-fg, var(--md-sys-color-on-surface))',
    },
    textDecorationLine: {
      default: 'none',
      ':hover': 'underline',
    },
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    textAlign: 'left',
  },
  colDuration: {
    width: '84px',
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: '6px',
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    color: 'var(--hero-fg-muted, var(--md-sys-color-on-surface-variant))',
  },
  colDurationLabel: {
    width: '84px',
    flexShrink: 0,
    display: 'flex',
    justifyContent: 'flex-end',
  },
  emptySearch: {
    paddingBlock: '32px',
    textAlign: 'center',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color: 'var(--hero-fg-muted, var(--md-sys-color-on-surface-variant))',
  },
});
