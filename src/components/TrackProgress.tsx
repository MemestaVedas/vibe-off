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
  variant?: 'inline' | 'edge';
};

export function PlayingTimeReadout({
  trackPlaying,
}: {
  trackPlaying: Track | null;
}) {
  const elapsed = usePlayingTrackCurrentTime();
  const duration = trackPlaying?.duration ?? 0;
  const clampedElapsed = trackPlaying ? Math.min(duration, elapsed) : 0;
  const formattedElapsed = useFormattedDuration(
    trackPlaying ? clampedElapsed : 0,
  );
  const formattedDuration = useFormattedDuration(trackPlaying ? duration : 0);

  return (
    <span {...stylex.props(styles.timeReadout)}>
      {formattedElapsed} / {formattedDuration}
    </span>
  );
}

export default function TrackProgress({
  trackPlaying,
  variant = 'inline',
}: Props) {
  const { t } = useLingui();
  const isPaused = usePlayerState((state) => state.isPaused);
  const elapsed = usePlayingTrackCurrentTime();
  const patternId = useId();
  const isEdge = variant === 'edge';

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

  const slider = (
    <Slider.Root
      min={0}
      max={duration > 0 ? duration : 1}
      step={1}
      value={clampedElapsed}
      disabled={trackPlaying == null}
      onValueChange={jumpAudioTo}
      aria-label={t`Track progress`}
      {...stylex.props(styles.sliderRoot, isEdge && styles.sliderRootEdge)}
    >
      <Slider.Control
        {...stylex.props(
          styles.trackControl,
          isEdge && styles.trackControlEdge,
          trackPlaying == null && styles.disabled,
          isEdge && stylex.defaultMarker(),
        )}
        onMouseMoveCapture={showTooltip}
        onMouseLeave={hideTooltip}
      >
        <Slider.Track {...stylex.props(styles.trackProgress)}>
          <div
            {...stylex.props(styles.trackLine, isEdge && styles.trackLineEdge)}
          />
          <Slider.Indicator {...stylex.props(styles.trackIndicator)}>
            {trackPlaying != null &&
              (isWavy ? (
                <svg
                  {...stylex.props(styles.waveSvg)}
                  width="100%"
                  height="14"
                  aria-hidden="true"
                >
                  <defs>
                    <pattern
                      id={patternId}
                      width="20"
                      height="14"
                      patternUnits="userSpaceOnUse"
                    >
                      <path
                        d="M0 7 Q5 2.5 10 7 T20 7"
                        fill="none"
                        stroke="var(--md-sys-color-primary)"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                      />
                    </pattern>
                  </defs>
                  <rect width="100%" height="14" fill={`url(#${patternId})`} />
                </svg>
              ) : (
                <div
                  {...stylex.props(
                    styles.flatPlayed,
                    isEdge && styles.flatPlayedEdge,
                  )}
                />
              ))}
          </Slider.Indicator>
          {tooltipX != null && (
            <div
              {...stylex.props(
                styles.progressTooltip,
                isEdge && styles.progressTooltipEdge,
              )}
              style={{ left: `${tooltipX}%` }}
            >
              {tooltipContent}
            </div>
          )}
        </Slider.Track>
        <Slider.Thumb
          {...stylex.props(
            styles.thumb,
            isEdge && styles.thumbEdge,
            trackPlaying == null && styles.thumbHidden,
          )}
        />
      </Slider.Control>
    </Slider.Root>
  );

  if (isEdge) {
    return <div {...stylex.props(styles.edgeContainer)}>{slider}</div>;
  }

  return (
    <div {...stylex.props(styles.row)}>
      <span {...stylex.props(styles.time)}>{formattedElapsed}</span>
      {slider}
      <span {...stylex.props(styles.time)}>{formattedDuration}</span>
    </div>
  );
}

const waveSlide = stylex.keyframes({
  from: { transform: 'translateX(0px)' },
  to: { transform: 'translateX(-20px)' },
});

const styles = stylex.create({
  edgeContainer: {
    position: 'absolute',
    top: '-7px',
    left: 0,
    right: 0,
    zIndex: 6,
  },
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
  timeReadout: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: 'var(--md-sys-typescale-label-medium-line-height)',
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--md-sys-color-on-surface-variant)',
    flexShrink: 0,
    whiteSpace: 'nowrap',
    marginRight: '6px',
  },
  sliderRoot: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minWidth: 0,
  },
  sliderRootEdge: {
    width: '100%',
    display: 'block',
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
  trackControlEdge: {
    height: '14px',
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
  trackLineEdge: {
    height: '2.5px',
    borderRadius: 0,
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 14%, transparent)',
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
    backgroundColor: 'var(--md-sys-color-primary)',
  },
  flatPlayedEdge: {
    height: '2.5px',
    borderRadius: 0,
  },
  waveSvg: {
    display: 'block',
    flexShrink: 0,
    width: 'calc(100% + 20px)',
    height: '14px',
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
    height: '16px',
    borderRadius: '2px',
    backgroundColor: 'var(--md-sys-color-primary)',
    boxShadow: '0 0 8px var(--md-sys-color-energy-wash)',
    borderWidth: 0,
    cursor: 'pointer',
    transitionProperty: 'transform',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  thumbEdge: {
    width: '12px',
    height: '12px',
    borderRadius: '9999px',
    transform: {
      default: 'scale(0)',
      [stylex.when.ancestor(':hover')]: 'scale(1)',
      ':focus-visible': 'scale(1)',
    },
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
  progressTooltipEdge: {
    bottom: '16px',
  },
});
