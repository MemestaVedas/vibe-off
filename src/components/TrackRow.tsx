import { useSortable } from '@dnd-kit/sortable';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import type React from 'react';

import type { Track } from '../generated/typings';
import useCover from '../hooks/useCover';
import useFormattedDuration from '../hooks/useFormattedDuration';
import useMetadataDisplayMode from '../hooks/useMetadataDisplayMode';
import {
  formatTrackAlbum,
  formatTrackArtists,
  formatTrackTitle,
} from '../lib/display-name';
import Icon from './Icon';
import PlayingIndicator from './PlayingIndicator';
import TrackHeartButton from './TrackHeartButton';

export type TrackRowEvents = {
  onTrackSelect: (
    event: React.MouseEvent,
    trackID: string,
    trackIndex: number,
  ) => void;
  onContextMenu: (
    event: React.MouseEvent,
    trackID: string,
    trackIndex: number,
  ) => void;
  onPlaybackStart: (trackID: string) => void;
};

type Props = {
  selected: boolean;
  hasSelectedAbove?: boolean;
  track: Track;
  index: number;
  isPlaying?: boolean;
  draggable?: boolean;
  simplified?: boolean;
  compact?: boolean;
  showArtistInTitle?: boolean;
  style?: React.CSSProperties;
} & TrackRowEvents;

function RowThumbnail({ track }: { track: Track }) {
  const coverUrl = useCover(track);
  return (
    <span {...stylex.props(cellStyles.thumbWrap)} aria-hidden="true">
      {coverUrl != null ? (
        <img
          src={coverUrl}
          alt=""
          draggable={false}
          {...stylex.props(cellStyles.thumbImg)}
        />
      ) : (
        <Icon name="musicalNotes" size={16} />
      )}
    </span>
  );
}

export default function TrackRow(props: Props) {
  const {
    track,
    index,
    selected,
    isPlaying,
    draggable,
    onTrackSelect,
    onContextMenu,
    onPlaybackStart,
  } = props;

  const { t } = useLingui();
  const displayMode = useMetadataDisplayMode();
  const duration = useFormattedDuration(track.duration);
  const displayTitle = formatTrackTitle(track, displayMode);
  const displayArtists = formatTrackArtists(track, displayMode);
  const displayAlbum = track.album ? formatTrackAlbum(track, displayMode) : '—';
  const qualityBadge = track.is_hires
    ? t`HI-RES`
    : track.is_lossless
      ? t`LOSSLESS`
      : null;

  // Drag-and-Drop for playlists
  const {
    attributes,
    listeners,
    setNodeRef,
    isDragging, // is this item being dragged around
    isOver, // is this item being dragged over by another item
    activeIndex,
    overIndex,
  } = useSortable({
    id: props.track.id,
    disabled: !draggable,
    data: {
      type: 'playlist-track',
      index,
    },
  });

  const isSelectedWithSelectedAbove =
    selected && props.hasSelectedAbove === true;
  const isDropIndicatorVisible = isOver && !isDragging;
  const isDropAbove = isOver && overIndex < activeIndex;
  const isDropBelow = isOver && overIndex > activeIndex;

  return (
    // oxlint-disable-next-line jsx_a11y/click-events-have-key-events - given by ...listeners
    <li
      onDoubleClick={() => onPlaybackStart(track.id)}
      onMouseDown={(e) => onTrackSelect(e, track.id, index)}
      onClick={(e) => onTrackSelect(e, track.id, index)}
      onContextMenu={(e) => onContextMenu(e, track.id, index)}
      data-is-playing={isPlaying === true}
      data-track-id={track.id}
      // dnd-related props:
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      // accessibility
      aria-disabled="false" // required
      aria-selected={selected}
      role="option" // technically already given by attributes, but that'll make the linter happy
      // styles (opaque/tonal rows only — no backdrop-filter or noise for 60 fps scrolling)
      {...stylex.props(
        trackStyles.track,
        props.simplified === true
          ? trackStyles.trackSimplified
          : trackStyles.trackGrid,
        isPlaying && trackStyles.trackPlaying,
        selected && trackStyles.trackSelected,
        isSelectedWithSelectedAbove && trackStyles.selectedWithSelectedAbove,
        isDragging && trackStyles.isDragging,
        isDropIndicatorVisible && trackStyles.isDraggedOver,
        isDropAbove && trackStyles.isDraggedOverAbove,
        isDropBelow && trackStyles.isDraggedOverBelow,
        stylex.defaultMarker(),
      )}
      style={props.style}
    >
      <div
        {...stylex.props(
          cellStyles.cell,
          cellStyles.trackPlaying,
          isPlaying && cellStyles.trackIndexPlaying,
        )}
      >
        {isPlaying ? (
          <PlayingIndicator />
        ) : (
          <span {...stylex.props(cellStyles.trackIndex)}>{index + 1}</span>
        )}
      </div>
      <div {...stylex.props(cellStyles.cell, cellStyles.title)}>
        {props.simplified !== true && props.compact !== true && (
          <RowThumbnail track={track} />
        )}
        <span
          {...stylex.props(
            cellStyles.titleText,
            isPlaying && cellStyles.titleTextPlaying,
          )}
        >
          {displayTitle}
        </span>
        {qualityBadge != null && (
          <span
            title={track.format_label || undefined}
            {...stylex.props(
              cellStyles.qualityBadge,
              isPlaying && cellStyles.qualityBadgePlaying,
            )}
          >
            {qualityBadge}
          </span>
        )}
        {props.showArtistInTitle === true && track.artists.length > 0 && (
          <span {...stylex.props(cellStyles.artistInTitle)}>
            {'— '}
            {displayArtists}
          </span>
        )}
      </div>
      <div
        {...stylex.props(
          cellStyles.cell,
          cellStyles.duration,
          props.simplified === true && cellStyles.rightAligned,
        )}
      >
        <TrackHeartButton trackId={track.id} />
        <span>{duration}</span>
      </div>
      {props.simplified !== true && (
        <>
          <div {...stylex.props(cellStyles.cell, cellStyles.artist)}>
            {displayArtists}
          </div>
          <div {...stylex.props(cellStyles.cell, cellStyles.album)}>
            {displayAlbum}
          </div>
          <div {...stylex.props(cellStyles.cell, cellStyles.genre)}>
            {track.genres.join(', ')}
          </div>
        </>
      )}
    </li>
  );
}

const trackStyles = stylex.create({
  track: {
    position: 'relative',
    display: 'grid',
    alignItems: 'center',
    maxWidth: '100%',
    borderRadius: 'var(--radius-md)',
    borderTopWidth: '1px',
    borderTopStyle: 'solid',
    borderTopColor: 'transparent',
    borderBottomWidth: '1px',
    borderBottomStyle: 'solid',
    borderBottomColor: 'transparent',
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontVariationSettings: {
      default: '"ROND" 20, "GRAD" 0',
      ':hover': '"ROND" 20, "GRAD" 35',
    },
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
    transitionTimingFunction: 'var(--motion-spring-effects-fast)',
  },
  trackGrid: {
    gridTemplateColumns: {
      default:
        '44px minmax(220px, 2fr) 72px minmax(140px, 1.15fr) minmax(150px, 1.25fr) minmax(90px, 0.85fr)',
      '@media (max-width: 1020px)':
        '44px minmax(180px, 2fr) 64px minmax(120px, 1.1fr) minmax(120px, 1.2fr)',
    },
  },
  trackSimplified: {
    gridTemplateColumns: '44px minmax(0, 1fr) 72px',
  },
  trackPlaying: {
    backgroundColor: {
      default: 'var(--tint-row-playing-bg)',
      ':hover': 'var(--tint-row-playing-bg)',
    },
    color: 'var(--tint-row-playing-fg)',
    fontVariationSettings: '"ROND" 25, "GRAD" 45',
  },
  trackSelected: {
    backgroundColor: {
      default: 'var(--md-sys-color-primary-container)',
      ':hover': 'var(--md-sys-color-primary-container)',
    },
    color: 'var(--md-sys-color-on-primary-container)',
  },
  selectedWithSelectedAbove: {
    borderTopColor:
      'color-mix(in srgb, var(--md-sys-color-on-primary-container) 18%, transparent)',
  },
  isDragging: {
    opacity: 0.5,
  },
  isDraggedOver: {
    '::after': {
      pointerEvents: 'none',
      position: 'absolute',
      zIndex: 1,
      display: 'block',
      width: '100%',
      content: '""',
      height: '2px',
      backgroundColor: 'var(--md-sys-color-primary)',
    },
  },
  isDraggedOverAbove: {
    '::after': {
      top: '-1px',
    },
  },
  isDraggedOverBelow: {
    '::after': {
      bottom: '-1px',
    },
  },
});

const cellStyles = stylex.create({
  cell: {
    paddingInline: '6px',
    cursor: 'default',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
  },
  trackPlaying: {
    minWidth: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  trackIndexPlaying: {
    color: 'var(--tint-row-playing-fg)',
  },
  trackIndex: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontVariantNumeric: 'tabular-nums',
  },
  title: {
    minWidth: 0,
    display: 'flex',
    alignItems: 'center',
    columnGap: '10px',
  },
  thumbWrap: {
    width: '32px',
    height: '32px',
    borderRadius: '6px',
    overflow: 'hidden',
    flexShrink: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'var(--md-sys-color-surface-container-high)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
  },
  titleText: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontWeight: 500,
  },
  titleTextPlaying: {
    color: 'var(--tint-row-playing-fg)',
    fontWeight: 620,
  },
  qualityBadge: {
    flexShrink: 0,
    paddingBlock: '1px',
    paddingInline: '6px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-primary) 16%, transparent)',
    color: 'var(--md-sys-color-primary)',
    fontSize: '10px',
    lineHeight: '14px',
    fontWeight: 700,
    letterSpacing: '0.04em',
  },
  qualityBadgePlaying: {
    backgroundColor:
      'color-mix(in srgb, var(--tint-row-playing-fg) 18%, transparent)',
    color: 'var(--tint-row-playing-fg)',
  },
  artistInTitle: {
    color: 'var(--md-sys-color-on-surface-variant)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    flexShrink: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  duration: {
    minWidth: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: '4px',
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  artist: {
    minWidth: 0,
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  album: {
    minWidth: 0,
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  genre: {
    minWidth: 0,
    color: 'var(--md-sys-color-on-surface-variant)',
    display: {
      default: 'block',
      '@media (max-width: 1020px)': 'none',
    },
  },
  rightAligned: {
    textAlign: 'right',
    paddingRight: '8px',
  },
});
