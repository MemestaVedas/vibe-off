import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';

import useCover from '../hooks/useCover';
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
  const coverUrl = useCover(trackPlaying);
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
      <div {...stylex.props(styles.blurFeather)} aria-hidden="true" />
      <div {...stylex.props(styles.primaryFade)} aria-hidden="true" />
      <div {...stylex.props(styles.breathingBloom)} aria-hidden="true" />
      {coverUrl != null && (
        <img
          src={coverUrl}
          alt=""
          aria-hidden="true"
          draggable={false}
          {...stylex.props(styles.coverBleed)}
        />
      )}
      <div {...stylex.props(styles.readabilityScrim)} aria-hidden="true" />
      <div {...stylex.props(styles.noiseLayer)} aria-hidden="true" />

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

const barBreathe = stylex.keyframes({
  '0%': {
    opacity: 0.28,
    transform: 'scaleY(0.95)',
  },
  '50%': {
    opacity: 0.55,
    transform: 'scaleY(1.08)',
  },
  '100%': {
    opacity: 0.28,
    transform: 'scaleY(0.95)',
  },
});

const styles = stylex.create({
  playingBar: {
    position: 'relative',
    overflow: 'hidden',
    display: 'grid',
    gridTemplateColumns:
      'minmax(160px, 1fr) minmax(280px, 2fr) minmax(160px, 1fr)',
    alignItems: 'center',
    columnGap: '16px',
    width: '100%',
    height: '92px',
    paddingInline: '18px',
    paddingTop: '20px',
    paddingBottom: '10px',
    borderRadius: 0,
    backgroundColor: 'transparent',
  },
  blurFeather: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
    backdropFilter: 'blur(var(--surface-blur))',
    maskImage:
      'linear-gradient(to top, #000 0%, #000 45%, rgba(0, 0, 0, 0.58) 74%, transparent 100%)',
  },
  primaryFade: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
    backgroundImage:
      'linear-gradient(to top, var(--md-sys-color-primary) 0%, color-mix(in srgb, var(--md-sys-color-primary) 52%, var(--md-sys-color-primary-container)) 24%, color-mix(in srgb, var(--md-sys-color-primary) 18%, transparent) 56%, color-mix(in srgb, var(--md-sys-color-primary) 5%, transparent) 84%, transparent 100%)',
  },
  breathingBloom: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
    transformOrigin: 'bottom center',
    backgroundImage:
      'radial-gradient(65% 120% at 50% 105%, var(--md-sys-color-energy-start) 0%, var(--md-sys-color-energy-end) 48%, transparent 80%)',
    filter: 'blur(26px)',
    animationName: {
      default: barBreathe,
      '@media (prefers-reduced-motion: reduce)': 'none',
    },
    animationDuration: '6s',
    animationTimingFunction: 'ease-in-out',
    animationIterationCount: 'infinite',
  },
  coverBleed: {
    position: 'absolute',
    left: '-24px',
    top: '-36px',
    width: '340px',
    height: '180px',
    objectFit: 'cover',
    filter: 'blur(36px) saturate(1.4)',
    maskImage:
      'radial-gradient(ellipse 85% 95% at 14% 68%, rgba(0, 0, 0, 0.6) 0%, rgba(0, 0, 0, 0.2) 52%, transparent 86%)',
    pointerEvents: 'none',
    zIndex: 0,
  },
  readabilityScrim: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
    backgroundImage:
      'linear-gradient(to top, color-mix(in srgb, var(--md-sys-color-surface) 44%, transparent) 0%, color-mix(in srgb, var(--md-sys-color-surface) 22%, transparent) 50%, transparent 88%)',
  },
  noiseLayer: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
    backgroundImage: 'var(--noise-svg-url)',
    backgroundRepeat: 'repeat',
    opacity: 'var(--noise-opacity)',
    maskImage: 'linear-gradient(to top, #000 0%, #000 55%, transparent 100%)',
  },
  left: {
    position: 'relative',
    zIndex: 1,
    minWidth: 0,
  },
  center: {
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    rowGap: '4px',
    minWidth: 0,
  },
  right: {
    position: 'relative',
    zIndex: 1,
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
        'color-mix(in srgb, var(--md-sys-color-on-surface) 12%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface)',
    cursor: 'pointer',
    transform: {
      default: 'scale(1)',
      ':active': 'scale(0.92)',
    },
    transitionProperty: 'border-radius, background-color, color, transform',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  utilityButtonActive: {
    borderRadius: 'var(--radius-md)',
    backgroundColor: {
      default: 'var(--md-sys-color-primary-container)',
      ':hover': 'var(--md-sys-color-primary-container)',
    },
    color: 'var(--md-sys-color-on-primary-container)',
  },
});
