import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';

import usePlayingTrack from '../hooks/usePlayingTrack';
import useUIStore from '../lib/ui-store';
import Icon from './Icon';
import PlayerControls from './PlayerControls';
import PlayingBarInfo from './PlayingBarInfo';
import TrackProgress, { PlayingTimeReadout } from './TrackProgress';
import VolumeControl from './VolumeControl';

export default function PlayingBar() {
  const { t } = useLingui();
  const trackPlaying = usePlayingTrack();
  const panelOpen = useUIStore((state) => state.panelOpen);
  const panelTab = useUIStore((state) => state.panelTab);
  const openPanelTab = useUIStore((state) => state.openPanelTab);
  const stageOpen = useUIStore((state) => state.stageOpen);
  const toggleStage = useUIStore((state) => state.toggleStage);

  const isLyricsActive = panelOpen && panelTab === 'lyrics';
  const isQueueActive = panelOpen && panelTab === 'queue';

  return (
    <footer
      aria-label={t`Now playing bar`}
      {...stylex.props(styles.playingBar)}
    >
      <TrackProgress trackPlaying={trackPlaying} variant="edge" />

      <div {...stylex.props(styles.left)}>
        <PlayingBarInfo trackPlaying={trackPlaying} />
      </div>

      <div {...stylex.props(styles.center)}>
        <PlayerControls disabled={trackPlaying == null} />
      </div>

      <div {...stylex.props(styles.right)}>
        <PlayingTimeReadout trackPlaying={trackPlaying} />
        <VolumeControl />

        <button
          type="button"
          title={t`Vocal Stage`}
          aria-label={t`Fullscreen Stage`}
          aria-pressed={stageOpen}
          onClick={toggleStage}
          {...stylex.props(
            styles.utilityButton,
            stageOpen && styles.utilityButtonActive,
          )}
        >
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
          </svg>
        </button>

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
      </div>
    </footer>
  );
}

const styles = stylex.create({
  playingBar: {
    position: 'relative',
    overflow: 'visible',
    display: 'grid',
    gridTemplateColumns: 'minmax(220px, 1fr) auto minmax(220px, 1fr)',
    alignItems: 'center',
    columnGap: '16px',
    width: '100%',
    height: '72px',
    paddingInline: '16px',
    paddingBlock: 0,
    borderRadius: 0,
    backgroundColor: 'var(--tint-bar-bg)',
    borderTopWidth: '1px',
    borderTopStyle: 'solid',
    borderTopColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 10%, transparent)',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-ambient)',
  },
  left: {
    minWidth: 0,
  },
  center: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
  },
  right: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: '6px',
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
        'color-mix(in srgb, var(--md-sys-color-on-surface) 12%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface)',
    cursor: 'pointer',
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  utilityButtonActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-primary-container)',
      ':hover': 'var(--md-sys-color-primary-container)',
    },
    color: 'var(--md-sys-color-on-primary-container)',
  },
});
