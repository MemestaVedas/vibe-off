import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';

import { usePlayerState } from '../hooks/usePlayer';
import player from '../lib/player';
import ButtonRepeat from './ButtonRepeat';
import ButtonShuffle from './ButtonShuffle';
import Icon from './Icon';

type Props = {
  disabled?: boolean;
};

export default function PlayerControls({ disabled = false }: Props) {
  const isPaused = usePlayerState((state) => state.isPaused);
  const { t } = useLingui();

  const playPauseLabel = isPaused ? t`Play` : t`Pause`;

  return (
    <div {...stylex.props(styles.playerControls)}>
      <div {...stylex.props(styles.sideButton)}>
        <ButtonShuffle />
      </div>

      <button
        type="button"
        disabled={disabled}
        title={t`Previous`}
        aria-label={t`Previous`}
        onClick={() => {
          void player.previous();
        }}
        {...stylex.props(styles.transportButton, disabled && styles.disabled)}
      >
        <Icon name="skipBack" size={16} />
      </button>

      <button
        type="button"
        disabled={disabled}
        title={playPauseLabel}
        aria-label={playPauseLabel}
        onClick={() => {
          void player.playPause();
        }}
        {...stylex.props(
          styles.playPauseButton,
          !isPaused && styles.playPauseButtonPlaying,
          disabled && styles.disabled,
        )}
      >
        <Icon name={isPaused ? 'play' : 'pause'} size={20} />
      </button>

      <button
        type="button"
        disabled={disabled}
        title={t`Next`}
        aria-label={t`Next`}
        onClick={() => {
          void player.next();
        }}
        {...stylex.props(styles.transportButton, disabled && styles.disabled)}
      >
        <Icon name="skipForward" size={16} />
      </button>

      <div {...stylex.props(styles.sideButton)}>
        <ButtonRepeat />
      </div>
    </div>
  );
}

const styles = stylex.create({
  playerControls: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: '8px',
  },
  sideButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '32px',
    height: '32px',
  },
  transportButton: {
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
    color: 'var(--md-sys-color-on-surface)',
    cursor: 'pointer',
    transform: {
      default: 'scale(1)',
      ':active': 'scale(0.92)',
    },
    transitionProperty: 'background-color, color, transform',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  playPauseButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '40px',
    height: '40px',
    borderRadius: 'var(--radius-md)',
    borderWidth: 0,
    backgroundImage:
      'linear-gradient(135deg, var(--md-sys-color-energy-start), var(--md-sys-color-primary))',
    color: 'var(--md-sys-color-on-primary)',
    boxShadow: {
      default: 'var(--elevation-1), inset 0 1px 0 var(--surface-sheen)',
      ':hover':
        '0 0 18px var(--md-sys-color-energy-wash), var(--elevation-1), inset 0 1px 0 var(--surface-sheen)',
    },
    cursor: 'pointer',
    transform: {
      default: 'scale(1)',
      ':hover': 'scale(1.06)',
      ':active': 'scale(0.94)',
    },
    transitionProperty: 'border-radius, transform, opacity, box-shadow',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  playPauseButtonPlaying: {
    borderRadius: 'var(--radius-pill)',
  },
  disabled: {
    opacity: 0.38,
    cursor: 'default',
    pointerEvents: 'none',
  },
});
