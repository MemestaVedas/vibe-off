import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';

import usePlayingTrack from '../hooks/usePlayingTrack';
import useUIStore from '../lib/ui-store';
import Icon from './Icon';
import PlayerControls from './PlayerControls';
import PlayingBarInfo from './PlayingBarInfo';
import TrackProgress from './TrackProgress';
import VolumeControl from './VolumeControl';

export default function PlayingBar() {
  const { t } = useLingui();
  const trackPlaying = usePlayingTrack();
  const panelOpen = useUIStore((state) => state.panelOpen);
  const panelTab = useUIStore((state) => state.panelTab);
  const openPanelTab = useUIStore((state) => state.openPanelTab);

  const isLyricsActive = panelOpen && panelTab === 'lyrics';
  const isQueueActive = panelOpen && panelTab === 'queue';

  return (
    <footer
      aria-label={t`Now playing bar`}
      {...stylex.props(styles.playingBar)}
    >
      <div {...stylex.props(styles.left)}>
        <PlayingBarInfo trackPlaying={trackPlaying} />
      </div>

      <div {...stylex.props(styles.center)}>
        <PlayerControls disabled={trackPlaying == null} />
        <TrackProgress trackPlaying={trackPlaying} />
      </div>

      <div {...stylex.props(styles.right)}>
        <button
          type="button"
          title={t`Lyrics`}
          aria-label={t`Lyrics`}
          aria-pressed={isLyricsActive}
          onClick={() => openPanelTab('lyrics')}
          {...stylex.props(
            styles.utilityButton,
            isLyricsActive && styles.utilityButtonActive,
          )}
        >
          <Icon name="microphone" size={20} />
        </button>

        <button
          type="button"
          title={t`Queue`}
          aria-label={t`Queue`}
          aria-pressed={isQueueActive}
          onClick={() => openPanelTab('queue')}
          {...stylex.props(
            styles.utilityButton,
            isQueueActive && styles.utilityButtonActive,
          )}
        >
          <Icon name="list" size={20} />
        </button>

        <VolumeControl />
      </div>
    </footer>
  );
}

const styles = stylex.create({
  playingBar: {
    display: 'grid',
    gridTemplateColumns:
      'minmax(160px, 1fr) minmax(280px, 2fr) minmax(160px, 1fr)',
    alignItems: 'center',
    columnGap: '16px',
    height: 'var(--shell-playingbar-height)',
    paddingInline: '14px',
    borderRadius: 'var(--radius-lg)',
    backgroundColor: 'var(--tint-bar-bg)',
    boxShadow: 'var(--elevation-1)',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--md-sys-motion-duration-tint)',
    transitionTimingFunction: 'linear',
  },
  left: {
    minWidth: 0,
  },
  center: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    rowGap: '4px',
    minWidth: 0,
  },
  right: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: '4px',
    minWidth: 0,
  },
  utilityButton: {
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
        'color-mix(in srgb, var(--md-sys-color-on-surface) 10%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--md-sys-motion-duration-hover)',
  },
  utilityButtonActive: {
    color: 'var(--tint-accent)',
  },
});
