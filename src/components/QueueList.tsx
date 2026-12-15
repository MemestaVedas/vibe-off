import { DndContext, type DragEndEvent } from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { Trans } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useCallback, useId, useMemo, useState } from 'react';

import Button from '../elements/Button';
import type { Track } from '../generated/typings';
import useDndSensors from '../hooks/useDnDSensors';
import { useTrackListStatus } from '../hooks/useGlobalTrackListStatus';
import player from '../lib/player';
import { isOffVocalTitle } from '../lib/track-identity';
import QueueListItem from './QueueListItem';
import TrackListStatus from './TrackListStatus';

const INITIAL_QUEUE_SIZE = 20;
const DND_MODIFIERS = [restrictToVerticalAxis];

type Props = {
  queue: Track[];
  queueCursor: number;
  excludeOffVocal?: boolean;
};

export default function QueueList(props: Props) {
  const { queue, queueCursor, excludeOffVocal = false } = props;
  const [queueSize, setQueueSize] = useState(INITIAL_QUEUE_SIZE);

  // Preserve original relative index in `queue.slice(queueCursor + 1)` so
  // play/remove/reorder operate on the underlying queue even when off-vocal items are hidden.
  const incomingEntries = useMemo(() => {
    const upcoming = queue.slice(queueCursor + 1);
    const mapped = upcoming.map((track, relativeIndex) => ({
      track,
      relativeIndex,
    }));
    if (!excludeOffVocal) return mapped;
    return mapped.filter((entry) => !isOffVocalTitle(entry.track.title));
  }, [queue, queueCursor, excludeOffVocal]);

  const shownEntries = useMemo(
    () => incomingEntries.slice(0, queueSize),
    [incomingEntries, queueSize],
  );
  const hiddenEntries = useMemo(
    () => incomingEntries.slice(queueSize),
    [incomingEntries, queueSize],
  );
  const incomingTracks = useMemo(
    () => incomingEntries.map((entry) => entry.track),
    [incomingEntries],
  );

  const status = useTrackListStatus(incomingTracks);

  // Drag-and-Drop support for reordering the queue
  const sensors = useDndSensors();
  const dndId = useId();

  const onDragEnd = useCallback(
    (event: DragEndEvent) => {
      const {
        active, // dragged item
        over, // on which item it was dropped
      } = event;

      // The item was dropped either nowhere, or on the same item
      if (over == null || active.id === over.id) {
        return;
      }

      const activeIndex = queue.findIndex((track) => track.id === active.id);
      const overIndex = queue.findIndex((track) => track.id === over.id);

      const newQueue = [...queue];

      const movedTrack = newQueue.splice(activeIndex, 1)[0]; // Remove active track
      newQueue.splice(overIndex, 0, movedTrack); // Move it to where the user dropped it

      player.setQueue(newQueue);
    },
    [queue],
  );

  return (
    <DndContext
      onDragEnd={onDragEnd}
      id={dndId}
      modifiers={DND_MODIFIERS}
      sensors={sensors}
    >
      <div {...stylex.props(styles.queueHeader)}>
        <div {...stylex.props(styles.queueHeaderInfos)}>
          <TrackListStatus {...status} />
        </div>
        <Button bSize="small" onClick={() => player.clearQueue()}>
          <Trans>clear queue</Trans>
        </Button>
      </div>
      <ul {...stylex.props(styles.queueContent)}>
        <SortableContext
          items={shownEntries.map((entry) => entry.track.id)}
          strategy={verticalListSortingStrategy}
        >
          {shownEntries.map((entry) => (
            <QueueListItem
              key={`track-${entry.track.id}-${entry.relativeIndex}`}
              index={entry.relativeIndex}
              track={entry.track}
              queueCursor={props.queueCursor}
            />
          ))}
        </SortableContext>
        {hiddenEntries.length > 0 && (
          <Button
            block
            onClick={() =>
              setQueueSize(
                Math.min(
                  queueSize + INITIAL_QUEUE_SIZE,
                  incomingEntries.length,
                ),
              )
            }
          >
            <Trans>see more</Trans>
          </Button>
        )}
      </ul>
    </DndContext>
  );
}

const styles = stylex.create({
  queueHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexDirection: 'row-reverse',
    flexShrink: 0,
    paddingBlock: '8px',
    paddingInline: '12px',
    marginBottom: '8px',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--md-sys-color-surface-container-high)',
  },
  queueHeaderInfos: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  queueContent: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minHeight: 0,
    overflowY: 'auto',
    listStyle: 'none',
    padding: 0,
    margin: 0,
  },
});
