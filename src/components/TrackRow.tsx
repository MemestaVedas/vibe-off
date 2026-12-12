import { useSortable } from '@dnd-kit/sortable';
import * as stylex from '@stylexjs/stylex';
import type React from 'react';

import type { Track } from '../generated/typings';
import useFormattedDuration from '../hooks/useFormattedDuration';
import PlayingIndicator from './PlayingIndicator';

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
  showArtistInTitle?: boolean;
  style?: React.CSSProperties;
} & TrackRowEvents;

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

  const duration = useFormattedDuration(track.duration);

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
        isPlaying && trackStyles.trackPlaying,
        selected && trackStyles.trackSelected,
        isSelectedWithSelectedAbove && trackStyles.selectedWithSelectedAbove,
        isDragging && trackStyles.isDragging,
        isDropIndicatorVisible && trackStyles.isDraggedOver,
        isDropAbove && trackStyles.isDraggedOverAbove,
        isDropBelow && trackStyles.isDraggedOverBelow,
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
        <span
          {...stylex.props(
            cellStyles.titleText,
            isPlaying && cellStyles.titleTextPlaying,
          )}
        >
          {track.title}
        </span>
        {props.showArtistInTitle === true && track.artists.length > 0 && (
          <span {...stylex.props(cellStyles.artistInTitle)}>
            {'— '}
            {track.artists.join(', ')}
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
        {duration}
      </div>
      {props.simplified !== true && (
        <>
          <div {...stylex.props(cellStyles.cell, cellStyles.artist)}>
            {track.artists.join(', ')}
          </div>
          <div {...stylex.props(cellStyles.cell, cellStyles.album)}>
            {track.album}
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
    display: 'flex',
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
    width: '44px',
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  trackIndexPlaying: {
    color: 'var(--md-sys-color-primary)',
  },
  trackIndex: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontVariantNumeric: 'tabular-nums',
  },
  title: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minWidth: 0,
    display: 'flex',
    alignItems: 'baseline',
    rowGap: '4px',
    columnGap: '6px',
  },
  titleText: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontWeight: 500,
  },
  titleTextPlaying: {
    color: 'var(--md-sys-color-primary)',
    fontWeight: 620,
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
    width: '7%',
    minWidth: '70px',
    flexShrink: 0,
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  artist: {
    width: '20%',
    flexShrink: 0,
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  album: {
    width: '20%',
    flexShrink: 0,
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  genre: {
    width: '20%',
    flexShrink: 0,
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  rightAligned: {
    textAlign: 'right',
    paddingRight: '8px',
  },
});
