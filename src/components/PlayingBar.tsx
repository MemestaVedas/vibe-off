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
  const lyricsWhisperOpen = useUIStore((state) => state.lyricsWhisperOpen);
  const toggleLyricsWhisper = useUIStore((state) => state.toggleLyricsWhisper);

  const isLyricsActive = panelOpen && panelTab === 'lyrics';
  const isQueueActive = panelOpen && panelTab === 'queue';
  const showWhisper = trackPlaying != null && !panelOpen && lyricsWhisperOpen;

  return (
    <div {...stylex.props(styles.dockWrap)}>
      {showWhisper && (
        <div
          role="region"
          aria-label={t`Lyrics preview`}
          {...stylex.props(styles.whisperPill)}
        >
          <span {...stylex.props(styles.whisperLabel)}>
            {trackPlaying.title}
          </span>
          <span {...stylex.props(styles.whisperSub)}>
            {t`No synced lyrics loaded yet`}
          </span>
          <button
            type="button"
            onClick={() => openPanelTab('lyrics')}
            {...stylex.props(styles.whisperAction)}
          >
            {t`Open Lyrics`}
          </button>
        </div>
      )}

      <footer
        aria-label={t`Now playing bar`}
        {...stylex.props(styles.playingBar)}
      >
        <div {...stylex.props(styles.auraWash)} aria-hidden="true" />
        {coverUrl != null && (
          <img
            src={coverUrl}
            alt=""
            aria-hidden="true"
            draggable={false}
            {...stylex.props(styles.coverBleed)}
          />
        )}
        <div {...stylex.props(styles.noiseLayer)} aria-hidden="true" />

        <div {...stylex.props(styles.left)}>
          <PlayingBarInfo trackPlaying={trackPlaying} />
        </div>

        <div {...stylex.props(styles.center)}>
          <PlayerControls disabled={trackPlaying == null} />
          <TrackProgress trackPlaying={trackPlaying} />
        </div>

        <div {...stylex.props(styles.right)}>
          {!panelOpen && trackPlaying != null && (
            <button
              type="button"
              title={t`Lyrics preview`}
              aria-label={t`Lyrics preview`}
              aria-pressed={lyricsWhisperOpen}
              onClick={toggleLyricsWhisper}
              {...stylex.props(
                styles.utilityButton,
                lyricsWhisperOpen && styles.utilityButtonActive,
              )}
            >
              <Icon name="globe" size={20} />
            </button>
          )}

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
    </div>
  );
}

const styles = stylex.create({
  dockWrap: {
    position: 'relative',
  },
  whisperPill: {
    position: 'absolute',
    left: '50%',
    bottom: 'calc(100% + 8px)',
    transform: 'translateX(-50%)',
    display: 'flex',
    alignItems: 'center',
    columnGap: '10px',
    paddingBlock: '6px',
    paddingInlineStart: '14px',
    paddingInlineEnd: '8px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--surface-glass-high)',
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'var(--elevation-2), inset 0 1px 0 var(--surface-sheen)',
    zIndex: 25,
    maxWidth: '90%',
    whiteSpace: 'nowrap',
  },
  whisperLabel: {
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    lineHeight: 'var(--md-sys-typescale-label-large-line-height)',
    fontWeight: 620,
    color: 'var(--md-sys-color-on-surface)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    maxWidth: '180px',
  },
  whisperSub: {
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  whisperAction: {
    height: '24px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'var(--md-sys-color-primary-container)',
    color: 'var(--md-sys-color-on-primary-container)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  playingBar: {
    position: 'relative',
    overflow: 'hidden',
    display: 'grid',
    gridTemplateColumns:
      'minmax(160px, 1fr) minmax(280px, 2fr) minmax(160px, 1fr)',
    alignItems: 'center',
    columnGap: '16px',
    height: 'var(--shell-playingbar-height)',
    paddingInline: '14px',
    borderRadius: 'var(--radius-lg)',
    backgroundColor: 'var(--surface-glass-high)',
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'var(--elevation-1), inset 0 1px 0 var(--surface-sheen)',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-ambient)',
    transitionTimingFunction: 'linear',
  },
  auraWash: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
    backgroundImage:
      'radial-gradient(45% 150% at 14% 50%, var(--md-sys-color-energy-wash) 0%, transparent 72%)',
  },
  coverBleed: {
    position: 'absolute',
    left: '-20px',
    top: '-48px',
    width: '320px',
    height: '180px',
    objectFit: 'cover',
    filter: 'blur(36px) saturate(1.4)',
    maskImage:
      'linear-gradient(90deg, rgba(0, 0, 0, 0.62) 0%, rgba(0, 0, 0, 0.24) 48%, transparent 82%)',
    pointerEvents: 'none',
    zIndex: 0,
  },
  noiseLayer: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
    backgroundImage: 'var(--noise-svg-url)',
    backgroundRepeat: 'repeat',
    opacity: 'var(--noise-opacity)',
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
        'color-mix(in srgb, var(--md-sys-color-on-surface) 10%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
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
