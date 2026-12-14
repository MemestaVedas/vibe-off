import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';

import { useLikedTracks } from '../hooks/useLikedTracks';

type Props = {
  trackId: string;
};

export default function TrackHeartButton({ trackId }: Props) {
  const { t } = useLingui();
  const { likedIds, toggleLike } = useLikedTracks();
  const isLiked = likedIds.has(trackId);

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        toggleLike(trackId);
      }}
      onMouseDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      title={isLiked ? t`Remove from Liked` : t`Add to Liked`}
      aria-label={isLiked ? t`Remove from Liked` : t`Add to Liked`}
      aria-pressed={isLiked}
      {...stylex.props(styles.btn, isLiked && styles.btnActive)}
    >
      <svg
        viewBox="0 0 24 24"
        width="14"
        height="14"
        fill={isLiked ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
      </svg>
    </button>
  );
}

const styles = stylex.create({
  btn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '24px',
    height: '24px',
    padding: 0,
    flexShrink: 0,
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 12%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    opacity: {
      default: 0.28,
      ':hover': 1,
      ':focus-visible': 1,
      [stylex.when.ancestor(':hover')]: 0.9,
    },
    cursor: 'pointer',
    transitionProperty: 'opacity, color, background-color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  btnActive: {
    opacity: 1,
    color: 'var(--md-sys-color-primary)',
  },
});
