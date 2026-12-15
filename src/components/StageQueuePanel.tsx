import { Switch } from '@base-ui/react/switch';
import { DndContext, type DragEndEvent } from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Trans, useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useCallback, useId, useMemo, useState } from 'react';

import type { Track } from '../generated/typings';
import useDndSensors from '../hooks/useDnDSensors';
import { parseDuration } from '../hooks/useFormattedDuration';
import { useTrackListStatus } from '../hooks/useGlobalTrackListStatus';
import useMetadataDisplayMode from '../hooks/useMetadataDisplayMode';
import { usePlayerState } from '../hooks/usePlayer';
import {
  formatTrackAlbum,
  formatTrackArtists,
  formatTrackTitle,
} from '../lib/display-name';
import player from '../lib/player';
import { isOffVocalTitle } from '../lib/track-identity';
import Cover from './Cover';
import TrackListStatus from './TrackListStatus';

const INITIAL_QUEUE_SIZE = 30;
const DND_MODIFIERS = [restrictToVerticalAxis];

type ItemProps = {
  index: number;
  track: Track;
  queueCursor: number;
};

function StageQueueItem({ index, track, queueCursor }: ItemProps) {
  const { t } = useLingui();
  const displayMode = useMetadataDisplayMode();
  const displayTitle = formatTrackTitle(track, displayMode);
  const displayArtists = formatTrackArtists(track, displayMode);
  const displayAlbum = formatTrackAlbum(track, displayMode);
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({
      id: track.id,
      data: {
        type: 'stage-queue-track',
      },
    });

  const itemStyle = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const handlePlay = useCallback(() => {
    void player.startFromQueue(queueCursor + index + 1);
  }, [index, queueCursor]);

  const handleRemove = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      player.removeFromQueue(index);
    },
    [index],
  );

  return (
    <li
      ref={setNodeRef}
      style={itemStyle}
      {...attributes}
      {...listeners}
      {...stylex.props(styles.queueItem, stylex.defaultMarker())}
    >
      <button
        type="button"
        onClick={handlePlay}
        title={t`Play ${track.title}`}
        {...stylex.props(styles.itemPlayButton)}
      >
        <div {...stylex.props(styles.itemCover)}>
          <Cover track={track} iconSize={16} />
        </div>
        <div {...stylex.props(styles.itemInfo)}>
          <div {...stylex.props(styles.itemTitle)}>{displayTitle}</div>
          <div {...stylex.props(styles.itemMeta)}>
            {displayArtists}
            {displayAlbum ? ` · ${displayAlbum}` : ''}
          </div>
        </div>
        <span {...stylex.props(styles.itemDuration)}>
          {parseDuration(track.duration)}
        </span>
      </button>

      <button
        type="button"
        aria-label={t`Remove ${track.title} from queue`}
        title={t`Remove from queue`}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={handleRemove}
        {...stylex.props(styles.removeBtn)}
      >
        &times;
      </button>
    </li>
  );
}

type Props = {
  queue: Track[];
  queueCursor: number | null;
};

/**
 * Fullscreen stage "Up Next" queue panel styled in `on-primary` over the
 * `primary`-tinted blurred canvas, supporting click-to-play and drag-reorder.
 */
export default function StageQueuePanel({ queue, queueCursor }: Props) {
  const { t } = useLingui();
  const [queueSize, setQueueSize] = useState(INITIAL_QUEUE_SIZE);
  const excludeOffVocal = usePlayerState((state) => state.excludeOffVocal);
  const sensors = useDndSensors();
  const dndId = useId();

  const rawUpcoming = useMemo(() => {
    if (queueCursor == null) return [];
    return queue.slice(queueCursor + 1);
  }, [queue, queueCursor]);

  const hiddenOffVocalCount = useMemo(() => {
    if (!excludeOffVocal) return 0;
    return rawUpcoming.filter((track) => isOffVocalTitle(track.title)).length;
  }, [rawUpcoming, excludeOffVocal]);

  const incomingEntries = useMemo(() => {
    const mapped = rawUpcoming.map((track, relativeIndex) => ({
      track,
      relativeIndex,
    }));
    if (!excludeOffVocal) return mapped;
    return mapped.filter((entry) => !isOffVocalTitle(entry.track.title));
  }, [rawUpcoming, excludeOffVocal]);

  const shownEntries = useMemo(
    () => incomingEntries.slice(0, queueSize),
    [incomingEntries, queueSize],
  );
  const hiddenCount = incomingEntries.length - shownEntries.length;
  const incomingQueue = useMemo(
    () => incomingEntries.map((entry) => entry.track),
    [incomingEntries],
  );
  const status = useTrackListStatus(incomingQueue);

  const onDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (over == null || active.id === over.id) {
        return;
      }

      const activeIndex = queue.findIndex((track) => track.id === active.id);
      const overIndex = queue.findIndex((track) => track.id === over.id);
      if (activeIndex < 0 || overIndex < 0) {
        return;
      }

      const newQueue = [...queue];
      const movedTrack = newQueue.splice(activeIndex, 1)[0];
      newQueue.splice(overIndex, 0, movedTrack);
      player.setQueue(newQueue);
    },
    [queue],
  );

  const filterControls = (
    <div {...stylex.props(styles.filterRow)}>
      <span {...stylex.props(styles.filterLabel)}>
        <Trans>Exclude off-vocal</Trans>
        {hiddenOffVocalCount > 0 ? ` (${hiddenOffVocalCount})` : ''}
      </span>
      <Switch.Root
        checked={excludeOffVocal}
        onCheckedChange={(checked) => {
          void player.setExcludeOffVocal(checked);
        }}
        aria-label={t`Exclude off-vocal`}
        {...stylex.props(
          styles.switchRoot,
          excludeOffVocal && styles.switchRootChecked,
        )}
      >
        <Switch.Thumb
          {...stylex.props(
            styles.switchThumb,
            excludeOffVocal && styles.switchThumbChecked,
          )}
        />
      </Switch.Root>
    </div>
  );

  if (queueCursor == null || incomingEntries.length === 0) {
    return (
      <div {...stylex.props(styles.container)}>
        <div {...stylex.props(styles.headerBar)}>{filterControls}</div>
        <div {...stylex.props(styles.emptyState)}>
          <p {...stylex.props(styles.emptyTitle)}>
            <Trans>Queue is empty</Trans>
          </p>
          <p {...stylex.props(styles.emptyHint)}>
            {hiddenOffVocalCount > 0
              ? t`All upcoming tracks are off-vocal and currently hidden.`
              : t`Play an album, playlist, or add songs to see what comes next.`}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div {...stylex.props(styles.container)}>
      <div {...stylex.props(styles.headerBar)}>
        <span {...stylex.props(styles.statusText)}>
          <TrackListStatus {...status} />
        </span>
        <div {...stylex.props(styles.headerActions)}>
          {filterControls}
          <button
            type="button"
            onClick={() => player.clearQueue()}
            {...stylex.props(styles.clearBtn)}
          >
            <Trans>Clear queue</Trans>
          </button>
        </div>
      </div>

      <DndContext
        onDragEnd={onDragEnd}
        id={dndId}
        modifiers={DND_MODIFIERS}
        sensors={sensors}
      >
        <ul {...stylex.props(styles.list)}>
          <SortableContext
            items={shownEntries.map((entry) => entry.track.id)}
            strategy={verticalListSortingStrategy}
          >
            {shownEntries.map((entry) => (
              <StageQueueItem
                key={`stage-queue-${entry.track.id}-${entry.relativeIndex}`}
                index={entry.relativeIndex}
                track={entry.track}
                queueCursor={queueCursor}
              />
            ))}
          </SortableContext>

          {hiddenCount > 0 && (
            <li {...stylex.props(styles.seeMoreWrap)}>
              <button
                type="button"
                onClick={() =>
                  setQueueSize((prev) =>
                    Math.min(prev + INITIAL_QUEUE_SIZE, incomingEntries.length),
                  )
                }
                {...stylex.props(styles.seeMoreBtn)}
              >
                <Trans>See more</Trans> ({hiddenCount})
              </button>
            </li>
          )}
        </ul>
      </DndContext>
    </div>
  );
}

const styles = stylex.create({
  container: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    minHeight: 0,
    rowGap: '10px',
  },
  headerBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '12px',
    flexShrink: 0,
    paddingBlock: '8px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-lg)',
    backgroundColor: 'var(--stage-surface-card, rgba(255, 255, 255, 0.14))',
    backdropFilter: 'blur(20px)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--stage-border-tint, rgba(255, 255, 255, 0.18)) 55%, transparent)',
    boxShadow:
      'inset 0 1px 0 var(--stage-border-tint, rgba(255, 255, 255, 0.18))',
  },
  statusText: {
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    color:
      'var(--stage-fg-muted, color-mix(in srgb, var(--md-sys-color-on-primary) 82%, transparent))',
  },
  headerActions: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '12px',
  },
  filterRow: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
  },
  filterLabel: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
  },
  switchRoot: {
    position: 'relative',
    display: 'inline-flex',
    alignItems: 'center',
    width: '34px',
    height: '18px',
    padding: '2px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor:
      'var(--stage-pill-bg, color-mix(in srgb, var(--md-sys-color-on-primary) 22%, transparent))',
    cursor: 'pointer',
    flexShrink: 0,
  },
  switchRootChecked: {
    backgroundColor: 'var(--stage-fg, var(--md-sys-color-on-primary))',
  },
  switchThumb: {
    display: 'block',
    width: '14px',
    height: '14px',
    borderRadius: '50%',
    backgroundColor: 'var(--stage-fg, var(--md-sys-color-on-primary))',
    transform: 'translateX(0)',
    transitionProperty: 'transform, background-color',
    transitionDuration: '140ms',
  },
  switchThumbChecked: {
    backgroundColor: 'var(--md-sys-color-primary)',
    transform: 'translateX(16px)',
  },
  clearBtn: {
    minHeight: '30px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'var(--stage-pill-bg, color-mix(in srgb, var(--md-sys-color-on-primary) 14%, transparent))',
      ':hover':
        'var(--stage-pill-bg-hover, color-mix(in srgb, var(--md-sys-color-on-primary) 24%, transparent))',
    },
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 650,
    cursor: 'pointer',
    transitionProperty: 'background-color, transform',
    transitionDuration: 'var(--motion-duration-effects-fast)',
    transform: {
      default: 'scale(1)',
      ':active': 'scale(0.95)',
    },
  },
  list: {
    flexGrow: 1,
    minHeight: 0,
    overflowY: 'auto',
    scrollbarWidth: 'none',
    listStyle: 'none',
    margin: 0,
    padding: 0,
    paddingTop: '8px',
    paddingBottom: '28px',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '6px',
    maskImage:
      'linear-gradient(to bottom, transparent 0%, #000 4%, #000 92%, transparent 100%)',
  },
  queueItem: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
    paddingInlineEnd: '6px',
    borderRadius: 'var(--radius-lg)',
    backgroundColor: {
      default: 'var(--stage-surface-card, rgba(255, 255, 255, 0.14))',
      ':hover': 'var(--stage-surface-card-hover, rgba(255, 255, 255, 0.22))',
    },
    backdropFilter: 'blur(20px)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--stage-border-tint, rgba(255, 255, 255, 0.18)) 55%, transparent)',
    boxShadow:
      'inset 0 1px 0 var(--stage-border-tint, rgba(255, 255, 255, 0.18))',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  itemPlayButton: {
    flexGrow: 1,
    minWidth: 0,
    display: 'flex',
    alignItems: 'center',
    columnGap: '12px',
    paddingBlock: '8px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-lg)',
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
    textAlign: 'left',
    cursor: 'pointer',
  },
  itemCover: {
    width: '40px',
    height: '40px',
    borderRadius: 'var(--radius-sm)',
    overflow: 'hidden',
    flexShrink: 0,
    backgroundColor:
      'var(--stage-pill-bg, color-mix(in srgb, var(--md-sys-color-on-primary) 14%, transparent))',
  },
  itemInfo: {
    flexGrow: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: '2px',
  },
  itemTitle: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-title-medium-size)',
    fontWeight: 650,
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  itemMeta: {
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color:
      'var(--stage-fg-muted, color-mix(in srgb, var(--md-sys-color-on-primary) 72%, transparent))',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  itemDuration: {
    flexShrink: 0,
    fontVariantNumeric: 'tabular-nums',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    color:
      'var(--stage-fg-muted, color-mix(in srgb, var(--md-sys-color-on-primary) 70%, transparent))',
  },
  removeBtn: {
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '32px',
    height: '32px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'var(--stage-pill-bg-hover, color-mix(in srgb, var(--md-sys-color-on-primary) 18%, transparent))',
    },
    color:
      'var(--stage-fg-muted, color-mix(in srgb, var(--md-sys-color-on-primary) 78%, transparent))',
    fontSize: '18px',
    cursor: 'pointer',
    opacity: {
      default: 0.55,
      [stylex.when.ancestor(':hover')]: 1,
      ':focus-visible': 1,
    },
    transitionProperty: 'opacity, background-color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  seeMoreWrap: {
    display: 'flex',
    justifyContent: 'center',
    paddingTop: '8px',
  },
  seeMoreBtn: {
    minHeight: '34px',
    paddingInline: '16px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'var(--stage-pill-bg, color-mix(in srgb, var(--md-sys-color-on-primary) 14%, transparent))',
      ':hover':
        'var(--stage-pill-bg-hover, color-mix(in srgb, var(--md-sys-color-on-primary) 24%, transparent))',
    },
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  emptyState: {
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    rowGap: '8px',
    padding: '24px',
  },
  emptyTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'var(--md-sys-typescale-title-large-size)',
    fontWeight: 650,
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
  },
  emptyHint: {
    margin: 0,
    maxWidth: '320px',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color:
      'var(--stage-fg-muted, color-mix(in srgb, var(--md-sys-color-on-primary) 72%, transparent))',
  },
});
