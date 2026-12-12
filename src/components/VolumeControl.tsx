import { Slider } from '@base-ui/react/slider';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useCallback } from 'react';

import { usePlayerState } from '../hooks/usePlayer';
import player from '../lib/player';
import { logAndNotifyError } from '../lib/utils';
import { stopPropagation } from '../lib/utils-events';
import Icon, { type IconName } from './Icon';

// Volume easing - http://www.dr-lex.be/info-stuff/volumecontrols.html#about
const SMOOTHING_FACTOR = 2.5;

const smoothifyVolume = (value: number): number => value ** SMOOTHING_FACTOR;
const unsmoothifyVolume = (value: number): number =>
  value ** (1.0 / SMOOTHING_FACTOR);

const getVolumeIcon = (volume: number, muted: boolean): IconName => {
  if (muted) return 'volumeMute';
  if (volume === 0) return 'volumeOff';
  if (volume < 0.33) return 'volumeLow';
  if (volume < 0.67) return 'volumeMedium';
  return 'volumeHigh';
};

export default function VolumeControl() {
  const volume = usePlayerState((state) => state.volume);
  const muted = usePlayerState((state) => state.muted);
  const { t } = useLingui();

  const setPlayerVolume = useCallback((value: number) => {
    const smoothVolume = smoothifyVolume(value);
    void player.unmute();
    player.setVolume(smoothVolume); // Debounced save happens in player
  }, []);

  const muteLabel = muted ? t`Unmute` : t`Mute`;

  return (
    <div {...stylex.props(styles.container)}>
      <button
        type="button"
        onClick={() => {
          player.toggleMute().catch(logAndNotifyError);
        }}
        title={muteLabel}
        aria-label={muteLabel}
        aria-pressed={muted}
        {...stylex.props(styles.muteButton)}
      >
        <Icon
          name={getVolumeIcon(unsmoothifyVolume(volume), muted)}
          size={20}
        />
      </button>

      <Slider.Root
        value={unsmoothifyVolume(volume)}
        // prevent <- / -> keybinding conflicts with player seekbar when volume slider is focused
        onKeyDown={stopPropagation}
        onValueChange={setPlayerVolume}
        min={0}
        max={1}
        step={0.01}
        aria-label={t`Volume`}
      >
        <Slider.Control
          {...stylex.props(styles.sliderRoot, muted && styles.faded)}
        >
          <Slider.Track {...stylex.props(styles.sliderTrack)}>
            <Slider.Indicator {...stylex.props(styles.sliderRange)} />
          </Slider.Track>
          <Slider.Thumb
            aria-label={t`Volume`}
            {...stylex.props(styles.sliderThumb)}
          />
        </Slider.Control>
      </Slider.Root>
    </div>
  );
}

const styles = stylex.create({
  container: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '6px',
  },
  muteButton: {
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
  sliderRoot: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    userSelect: 'none',
    touchAction: 'none',
    width: '88px',
    height: '16px',
    cursor: 'pointer',
  },
  sliderTrack: {
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 22%, transparent)',
    position: 'relative',
    flexGrow: 1,
    borderRadius: 'var(--radius-pill)',
    height: '3px',
  },
  sliderRange: {
    position: 'absolute',
    height: '100%',
    backgroundImage:
      'linear-gradient(90deg, var(--md-sys-color-energy-start), var(--md-sys-color-energy-end))',
    borderRadius: 'var(--radius-pill)',
  },
  sliderThumb: {
    display: 'block',
    width: '4px',
    height: '14px',
    backgroundColor: 'var(--md-sys-color-energy-intersection)',
    boxShadow: '0 0 8px var(--md-sys-color-energy-wash)',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    cursor: 'pointer',
  },
  faded: {
    opacity: 0.45,
  },
});
