import { Switch } from '@base-ui/react/switch';
import { Trans, useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import type React from 'react';
import { useMemo } from 'react';

import type { Track } from '../generated/typings';
import { usePlayerState } from '../hooks/usePlayer';
import player from '../lib/player';
import { isOffVocalTitle } from '../lib/track-identity';
import QueueEmpty from './QueueEmpty';
import QueueList from './QueueList';

type Props = {
  queue: Track[];
  queueCursor: number | null;
};

export default function Queue(props: Props) {
  const { queue, queueCursor } = props;
  const { t } = useLingui();
  const excludeOffVocal = usePlayerState((state) => state.excludeOffVocal);

  const upcomingTracks = useMemo(() => {
    if (queueCursor == null) {
      return [];
    }
    return queue.slice(queueCursor + 1);
  }, [queue, queueCursor]);

  const hiddenOffVocalCount = useMemo(() => {
    if (!excludeOffVocal) return 0;
    return upcomingTracks.filter((track) => isOffVocalTitle(track.title))
      .length;
  }, [upcomingTracks, excludeOffVocal]);

  const visibleCount = upcomingTracks.length - hiddenOffVocalCount;

  let content: React.ReactNode;
  if (queueCursor == null || visibleCount === 0) {
    content = <QueueEmpty />;
  } else {
    content = (
      <QueueList
        queue={queue}
        queueCursor={queueCursor}
        excludeOffVocal={excludeOffVocal}
      />
    );
  }

  return (
    <div {...stylex.props(styles.queue)}>
      <div {...stylex.props(styles.filterBar)}>
        <div {...stylex.props(styles.filterText)}>
          <span {...stylex.props(styles.filterLabel)}>
            <Trans>Exclude off-vocal</Trans>
          </span>
          {hiddenOffVocalCount > 0 && (
            <span {...stylex.props(styles.filterHint)}>
              {t`${hiddenOffVocalCount} hidden`}
            </span>
          )}
        </div>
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
      {content}
    </div>
  );
}

const styles = stylex.create({
  queue: {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minHeight: 0,
    backgroundColor: 'transparent',
    textOverflow: 'ellipsis',
    overflowX: 'hidden',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    textAlign: 'left',
  },
  filterBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '8px',
    flexShrink: 0,
    paddingBlock: '6px',
    paddingInline: '12px',
    marginBottom: '8px',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--md-sys-color-surface-container)',
  },
  filterText: {
    display: 'flex',
    alignItems: 'baseline',
    columnGap: '8px',
    minWidth: 0,
  },
  filterLabel: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    color: 'var(--md-sys-color-on-surface)',
  },
  filterHint: {
    fontSize: 'var(--md-sys-typescale-label-small-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  switchRoot: {
    position: 'relative',
    display: 'inline-flex',
    alignItems: 'center',
    width: '36px',
    height: '20px',
    padding: '2px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'var(--md-sys-color-surface-container-highest)',
    cursor: 'pointer',
    flexShrink: 0,
    transitionProperty: 'background-color',
    transitionDuration: '140ms',
  },
  switchRootChecked: {
    backgroundColor: 'var(--md-sys-color-primary)',
  },
  switchThumb: {
    display: 'block',
    width: '16px',
    height: '16px',
    borderRadius: '50%',
    backgroundColor: 'var(--md-sys-color-on-surface-variant)',
    transform: 'translateX(0)',
    transitionProperty: 'transform, background-color',
    transitionDuration: '140ms',
  },
  switchThumbChecked: {
    backgroundColor: 'var(--md-sys-color-on-primary)',
    transform: 'translateX(16px)',
  },
});
