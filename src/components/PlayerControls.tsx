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
        {...stylex.props(styles.playPauseButton, disabled && styles.disabled)}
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
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--md-sys-motion-duration-hover)',
  },
  playPauseButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '38px',
    height: '38px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'var(--tint-accent)',
    color: 'var(--tint-on-accent)',
    cursor: 'pointer',
    transitionProperty: 'transform, opacity, background-color',
    transitionDuration: 'var(--md-sys-motion-duration-hover)',
    ':hover': {
      transform: 'scale(1.04)',
    },
    ':active': {
      transform: 'scale(0.97)',
    },
  },
  disabled: {
    opacity: 0.38,
    cursor: 'default',
    pointerEvents: 'none',
  },
});
