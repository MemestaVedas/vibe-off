import { Slider } from '@base-ui/react/slider';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useCallback, useId, useState } from 'react';

import type { Track } from '../generated/typings';
import useFormattedDuration from '../hooks/useFormattedDuration';
import { usePlayerState } from '../hooks/usePlayer';
import usePlayingTrackCurrentTime from '../hooks/usePlayingTrackCurrentTime';
import player from '../lib/player';

type Props = {
  trackPlaying: Track | null;
};

export default function TrackProgress({ trackPlaying }: Props) {
  const { t } = useLingui();
  const isPaused = usePlayerState((state) => state.isPaused);
  const elapsed = usePlayingTrackCurrentTime();
  const patternId = useId();
  const gradientId = useId();

  const duration = trackPlaying?.duration ?? 0;
  const clampedElapsed = trackPlaying ? Math.min(duration, elapsed) : 0;

  const formattedElapsed = useFormattedDuration(
    trackPlaying ? clampedElapsed : 0,
  );
  const formattedDuration = useFormattedDuration(trackPlaying ? duration : 0);

  const jumpAudioTo = useCallback(
    (value: number) => {
      if (trackPlaying != null) {
        player.setCurrentTime(value);
      }
    },
    [trackPlaying],
  );

  const [tooltipTargetTime, setTooltipTargetTime] = useState<null | number>(
    null,
  );
  const [tooltipX, setTooltipX] = useState<null | number>(null);

  const showTooltip = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (trackPlaying == null) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0) return;

      const offsetX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const percent = (offsetX / rect.width) * 100;
      const time = (percent * trackPlaying.duration) / 100;

      setTooltipTargetTime(time);
      setTooltipX(percent);
    },
    [trackPlaying],
  );

  const hideTooltip = useCallback(() => {
    setTooltipTargetTime(null);
    setTooltipX(null);
  }, []);

  const tooltipContent = useFormattedDuration(tooltipTargetTime);
  const isWavy = trackPlaying != null && !isPaused;

  return (
    <div {...stylex.props(styles.row)}>
      <span {...stylex.props(styles.time)}>{formattedElapsed}</span>

      <Slider.Root
        min={0}
        max={duration > 0 ? duration : 1}
        step={1}
        value={clampedElapsed}
        disabled={trackPlaying == null}
        onValueChange={jumpAudioTo}
        aria-label={t`Track progress`}
        {...stylex.props(styles.sliderRoot)}
      >
        <Slider.Control
          {...stylex.props(
            styles.trackControl,
            trackPlaying == null && styles.disabled,
          )}
          onMouseMoveCapture={showTooltip}
          onMouseLeave={hideTooltip}
        >
          <Slider.Track {...stylex.props(styles.trackProgress)}>
            <div {...stylex.props(styles.trackLine)} />
            <Slider.Indicator {...stylex.props(styles.trackIndicator)}>
              {trackPlaying != null &&
                (isWavy ? (
                  <svg
                    {...stylex.props(styles.waveSvg)}
                    width="100%"
                    height="12"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient
                        id={gradientId}
                        x1="0%"
                        y1="0%"
                        x2="100%"
                        y2="0%"
                      >
                        <stop
                          offset="0%"
                          stopColor="var(--md-sys-color-energy-start)"
                        />
                        <stop
                          offset="100%"
                          stopColor="var(--md-sys-color-energy-end)"
                        />
                      </linearGradient>
                      <pattern
                        id={patternId}
                        width="20"
                        height="12"
                        patternUnits="userSpaceOnUse"
                      >
                        <path
                          d="M0 6 Q5 2 10 6 T20 6"
                          fill="none"
                          stroke={`url(#${gradientId})`}
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        />
                      </pattern>
                    </defs>
                    <rect
                      width="100%"
                      height="12"
                      fill={`url(#${patternId})`}
                    />
                  </svg>
                ) : (
                  <div {...stylex.props(styles.flatPlayed)} />
                ))}
            </Slider.Indicator>
            {tooltipX != null && (
              <div
                {...stylex.props(styles.progressTooltip)}
                style={{ left: `${tooltipX}%` }}
              >
                {tooltipContent}
              </div>
            )}
          </Slider.Track>
          <Slider.Thumb
            {...stylex.props(
              styles.thumb,
              trackPlaying == null && styles.thumbHidden,
            )}
          />
        </Slider.Control>
      </Slider.Root>

      <span {...stylex.props(styles.time)}>{formattedDuration}</span>
    </div>
  );
}

const waveSlide = stylex.keyframes({
  from: { transform: 'translateX(0px)' },
  to: { transform: 'translateX(-20px)' },
});

const styles = stylex.create({
  row: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '10px',
    width: '100%',
  },
  time: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: 'var(--md-sys-typescale-label-medium-line-height)',
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--md-sys-color-on-surface-variant)',
    flexShrink: 0,
    minWidth: '34px',
  },
  sliderRoot: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minWidth: 0,
  },
  trackControl: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    userSelect: 'none',
    touchAction: 'none',
    height: '16px',
    width: '100%',
    cursor: 'pointer',
  },
  disabled: {
    cursor: 'default',
    opacity: 0.45,
  },
  trackProgress: {
    display: 'flex',
    alignItems: 'center',
    position: 'relative',
    width: '100%',
    height: '100%',
  },
  trackLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: '3px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 22%, transparent)',
    pointerEvents: 'none',
  },
  trackIndicator: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    height: '100%',
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  flatPlayed: {
    width: '100%',
    height: '3px',
    borderRadius: 'var(--radius-pill)',
    backgroundImage:
      'linear-gradient(90deg, var(--md-sys-color-energy-start), var(--md-sys-color-energy-end))',
  },
  waveSvg: {
    display: 'block',
    flexShrink: 0,
    width: 'calc(100% + 20px)',
    height: '12px',
    animationName: {
      default: waveSlide,
      '@media (prefers-reduced-motion: reduce)': 'none',
    },
    animationDuration: '1.4s',
    animationTimingFunction: 'linear',
    animationIterationCount: 'infinite',
  },
  thumb: {
    width: '4px',
    height: '14px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-energy-intersection)',
    boxShadow: '0 0 8px var(--md-sys-color-energy-wash)',
    borderWidth: 0,
    cursor: 'pointer',
    transitionProperty: 'transform',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  thumbHidden: {
    opacity: 0,
    pointerEvents: 'none',
  },
  progressTooltip: {
    position: 'absolute',
    bottom: '22px',
    transform: 'translateX(-50%)',
    paddingBlock: '3px',
    paddingInline: '8px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--surface-glass-high)',
    backdropFilter: 'blur(var(--surface-blur))',
    color: 'var(--md-sys-color-on-surface)',
    boxShadow: 'var(--elevation-2), inset 0 1px 0 var(--surface-sheen)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: 'var(--md-sys-typescale-label-medium-line-height)',
    fontVariantNumeric: 'tabular-nums',
    pointerEvents: 'none',
    zIndex: 10,
    whiteSpace: 'nowrap',
  },
});
