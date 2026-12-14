import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import type React from 'react';
import { useEffect, useState } from 'react';

import type { Track } from '../generated/typings';
import useCover from '../hooks/useCover';
import useProgressiveBlur from '../hooks/useProgressiveBlur';
import Icon, { type IconName } from './Icon';

export type HeroChip = {
  label: string;
  icon?: IconName;
};

type Props = {
  variant: 'standard' | 'artist';
  eyebrow: string;
  title: string;
  subtitle?: React.ReactNode;
  chips?: HeroChip[];
  summaryText?: string;
  coverTracks: Track[];
  fallbackIcon: IconName;
  onBack?: () => void;
  onPlay: () => void;
  onShuffle: () => void;
  playDisabled?: boolean;
  onSearchClick?: () => void;
  titleStyle?: React.CSSProperties;
  extraActions?: React.ReactNode;
  isRenaming?: boolean;
  renameValue?: string;
  onRenameChange?: (value: string) => void;
  onRenameSubmit?: () => void;
  onRenameCancel?: () => void;
};

function HeroMosaicTile({ track }: { track: Track }) {
  const url = useCover(track);
  if (url == null) {
    return (
      <div {...stylex.props(styles.mosaicFallback)} aria-hidden="true">
        <Icon name="musicalNotes" size={24} />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt=""
      draggable={false}
      {...stylex.props(styles.mosaicImg)}
    />
  );
}

export default function CollectionHero({
  variant,
  eyebrow,
  title,
  subtitle,
  chips,
  summaryText,
  coverTracks,
  fallbackIcon,
  onBack,
  onPlay,
  onShuffle,
  playDisabled = false,
  onSearchClick,
  titleStyle,
  extraActions,
  isRenaming = false,
  renameValue = '',
  onRenameChange,
  onRenameSubmit,
  onRenameCancel,
}: Props) {
  const { t } = useLingui();
  const primaryTrack = coverTracks[0] ?? null;
  const primaryCover = useCover(primaryTrack, true, 'full');
  const progressiveBlur = useProgressiveBlur(primaryCover);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLightboxOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  useEffect(() => {
    if (primaryCover == null) {
      setLightboxOpen(false);
    }
  }, [primaryCover]);

  const hasMosaic = variant === 'standard' && coverTracks.length >= 4;

  if (variant === 'artist') {
    return (
      <section {...stylex.props(styles.artistHero)}>
        {primaryCover != null && (
          <div {...stylex.props(styles.artistBackdropWrap)} aria-hidden="true">
            <img
              src={primaryCover}
              alt=""
              draggable={false}
              {...stylex.props(styles.artistBackdropImg)}
            />
            {progressiveBlur != null && (
              <>
                <img
                  src={progressiveBlur.softUrl}
                  alt=""
                  draggable={false}
                  {...stylex.props(styles.artistBackdropSoftBlur)}
                />
                <img
                  src={progressiveBlur.deepUrl}
                  alt=""
                  draggable={false}
                  {...stylex.props(styles.artistBackdropDeepBlur)}
                />
              </>
            )}
            <div {...stylex.props(styles.artistBackdropFadeLeft)} />
            <div {...stylex.props(styles.artistBackdropFadeBottom)} />
          </div>
        )}

        <div {...stylex.props(styles.artistContent)}>
          {onBack != null && (
            <button
              type="button"
              onClick={onBack}
              aria-label={t`Back`}
              title={t`Back`}
              {...stylex.props(styles.backButton)}
            >
              <Icon name="arrowLeft" size={16} />
              <span>{t`Artists`}</span>
            </button>
          )}

          <span {...stylex.props(styles.eyebrow)}>{eyebrow}</span>
          <h1 {...stylex.props(styles.artistTitle)} style={titleStyle}>
            {title}
          </h1>

          {summaryText != null && (
            <p {...stylex.props(styles.summaryText)}>{summaryText}</p>
          )}

          <div {...stylex.props(styles.actionRow)}>
            <button
              type="button"
              onClick={onPlay}
              disabled={playDisabled}
              {...stylex.props(styles.playPill)}
            >
              <Icon name="play" size={16} />
              <span>{t`Play`}</span>
            </button>

            <button
              type="button"
              onClick={onShuffle}
              disabled={playDisabled}
              title={t`Shuffle`}
              aria-label={t`Shuffle`}
              {...stylex.props(styles.iconCircle)}
            >
              <Icon name="shuffle" size={16} />
            </button>

            {onSearchClick != null && (
              <button
                type="button"
                onClick={onSearchClick}
                title={t`Search this artist`}
                aria-label={t`Search this artist`}
                {...stylex.props(styles.iconCircle)}
              >
                <Icon name="search" size={16} />
              </button>
            )}

            {extraActions}
          </div>
        </div>
      </section>
    );
  }

  return (
    <>
      <section {...stylex.props(styles.standardHero)}>
        {primaryCover != null && (
          <div {...stylex.props(styles.auraWrap)} aria-hidden="true">
            <img
              src={progressiveBlur?.deepUrl ?? primaryCover}
              alt=""
              draggable={false}
              {...stylex.props(
                styles.auraImg,
                progressiveBlur == null && styles.auraImgFallback,
              )}
            />
            <div {...stylex.props(styles.auraFade)} />
          </div>
        )}

        <div {...stylex.props(styles.standardInner)}>
          {onBack != null && (
            <div {...stylex.props(styles.backRow)}>
              <button
                type="button"
                onClick={onBack}
                aria-label={t`Back`}
                title={t`Back`}
                {...stylex.props(styles.backButton)}
              >
                <Icon name="arrowLeft" size={16} />
                <span>{t`Back`}</span>
              </button>
            </div>
          )}

          <div {...stylex.props(styles.standardColumns)}>
            <div {...stylex.props(styles.coverSlot)}>
              {hasMosaic ? (
                <div {...stylex.props(styles.heroMosaic)}>
                  {coverTracks.slice(0, 4).map((track) => (
                    <HeroMosaicTile key={track.id} track={track} />
                  ))}
                </div>
              ) : primaryCover != null ? (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  title={t`View cover art`}
                  aria-label={t`View cover art`}
                  {...stylex.props(styles.coverButton)}
                >
                  <img
                    src={primaryCover}
                    alt={title}
                    draggable={false}
                    {...stylex.props(styles.heroCover)}
                  />
                </button>
              ) : (
                <div {...stylex.props(styles.coverFallback)} aria-hidden="true">
                  <Icon name={fallbackIcon} size={36} />
                </div>
              )}
            </div>

            <div {...stylex.props(styles.standardMeta)}>
              <span {...stylex.props(styles.eyebrow)}>{eyebrow}</span>

              {isRenaming ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    onRenameSubmit?.();
                  }}
                  {...stylex.props(styles.renameForm)}
                >
                  <input
                    type="text"
                    value={renameValue}
                    autoFocus
                    aria-label={t`Playlist name`}
                    onChange={(event) =>
                      onRenameChange?.(event.currentTarget.value)
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        onRenameCancel?.();
                      }
                    }}
                    {...stylex.props(styles.renameInput)}
                  />
                  <button
                    type="submit"
                    {...stylex.props(styles.renameActionBtn)}
                  >
                    {t`Save`}
                  </button>
                  <button
                    type="button"
                    onClick={onRenameCancel}
                    {...stylex.props(styles.renameCancelBtn)}
                  >
                    {t`Cancel`}
                  </button>
                </form>
              ) : (
                <h1 {...stylex.props(styles.standardTitle)} style={titleStyle}>
                  {title}
                </h1>
              )}

              {subtitle != null && (
                <div {...stylex.props(styles.subtitle)}>{subtitle}</div>
              )}

              {chips != null && chips.length > 0 && (
                <div {...stylex.props(styles.chipRow)}>
                  {chips.map((chip) => (
                    <span key={chip.label} {...stylex.props(styles.chip)}>
                      {chip.icon != null && <Icon name={chip.icon} size={12} />}
                      <span>{chip.label}</span>
                    </span>
                  ))}
                </div>
              )}

              <div {...stylex.props(styles.actionRow)}>
                <button
                  type="button"
                  onClick={onPlay}
                  disabled={playDisabled}
                  {...stylex.props(styles.playPill)}
                >
                  <Icon name="play" size={16} />
                  <span>{t`Play`}</span>
                </button>

                <button
                  type="button"
                  onClick={onShuffle}
                  disabled={playDisabled}
                  title={t`Shuffle`}
                  aria-label={t`Shuffle`}
                  {...stylex.props(styles.iconCircle)}
                >
                  <Icon name="shuffle" size={16} />
                </button>

                {extraActions}
              </div>
            </div>
          </div>
        </div>
      </section>

      {lightboxOpen && primaryCover != null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={() => setLightboxOpen(false)}
          {...stylex.props(styles.lightboxBackdrop)}
        >
          <img
            src={primaryCover}
            alt={title}
            draggable={false}
            onClick={(event) => event.stopPropagation()}
            {...stylex.props(styles.lightboxImg)}
          />
        </div>
      )}
    </>
  );
}

const styles = stylex.create({
  standardHero: {
    position: 'relative',
    paddingTop: '24px',
    paddingBottom: '20px',
    paddingInline: '24px',
    flexShrink: 0,
  },
  auraWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '290px',
    overflow: 'hidden',
    pointerEvents: 'none',
    zIndex: 0,
  },
  auraImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    transform: 'scale(1.16)',
    opacity: 0.46,
  },
  auraImgFallback: {
    filter: 'blur(36px) saturate(1.25)',
  },
  auraFade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundImage:
      'linear-gradient(180deg, color-mix(in srgb, var(--hero-top, var(--md-sys-color-surface-container-high)) 32%, transparent) 0%, color-mix(in srgb, var(--hero-bg, var(--md-sys-color-surface-container-low)) 46%, transparent) 48%, color-mix(in srgb, var(--hero-bg, var(--md-sys-color-surface-container-low)) 84%, transparent) 78%, var(--hero-bg, var(--md-sys-color-surface-container-low)) 100%)',
  },
  standardInner: {
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    flexDirection: 'column',
    rowGap: '14px',
  },
  backRow: {
    display: 'flex',
    alignItems: 'center',
  },
  backButton: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '6px',
    height: '28px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'var(--hero-action-bg, var(--md-sys-color-surface-container-high))',
      ':hover':
        'var(--hero-action-hover-bg, var(--md-sys-color-surface-container-highest))',
    },
    color: 'var(--hero-action-fg, var(--md-sys-color-on-surface))',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
    width: 'fit-content',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  standardColumns: {
    display: 'flex',
    alignItems: 'flex-end',
    columnGap: '24px',
    rowGap: '18px',
    flexWrap: 'wrap',
  },
  coverSlot: {
    width: {
      default: '196px',
      '@media (max-width: 900px)': '148px',
    },
    aspectRatio: '1',
    borderRadius: 'var(--radius-lg)',
    overflow: 'hidden',
    flexShrink: 0,
    boxShadow: '0 16px 40px rgba(0, 0, 0, 0.4)',
    backgroundColor: 'var(--md-sys-color-surface-container-high)',
  },
  coverButton: {
    width: '100%',
    height: '100%',
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    cursor: 'zoom-in',
    display: 'block',
  },
  heroCover: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
  },
  heroMosaic: {
    width: '100%',
    height: '100%',
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gridTemplateRows: '1fr 1fr',
  },
  mosaicImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
  },
  mosaicFallback: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'var(--md-sys-color-surface-container-highest)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  coverFallback: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'var(--md-sys-color-primary)',
    backgroundImage:
      'linear-gradient(145deg, var(--md-sys-color-primary-container) 0%, var(--md-sys-color-surface-container-high) 80%)',
  },
  standardMeta: {
    flexGrow: 1,
    flexBasis: '260px',
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: '8px',
  },
  eyebrow: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: 'var(--md-sys-typescale-label-medium-line-height)',
    fontWeight: 700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: 'var(--hero-fg-muted, var(--md-sys-color-on-surface-variant))',
  },
  standardTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'clamp(28px, 3.4vw, 44px)',
    lineHeight: 1.06,
    fontWeight: 820,
    fontVariationSettings: '"wdth" 116, "ROND" 40, "opsz" 48',
    color: 'var(--hero-accent, var(--md-sys-color-on-surface))',
    letterSpacing: '-0.02em',
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  subtitle: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-title-medium-size)',
    lineHeight: 'var(--md-sys-typescale-title-medium-line-height)',
    fontWeight: 600,
    color: 'var(--hero-fg, var(--md-sys-color-on-surface))',
  },
  chipRow: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    rowGap: '6px',
    columnGap: '8px',
    marginTop: '2px',
  },
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '5px',
    height: '26px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor:
      'var(--hero-chip-bg, var(--md-sys-color-surface-container-high))',
    color: 'var(--hero-chip-fg, var(--md-sys-color-on-surface-variant))',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    fontVariantNumeric: 'tabular-nums',
  },
  actionRow: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    rowGap: '8px',
    columnGap: '10px',
    marginTop: '6px',
  },
  playPill: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '8px',
    height: '40px',
    paddingInline: '22px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'var(--hero-play-bg, var(--md-sys-color-primary))',
    color: 'var(--hero-play-fg, var(--md-sys-color-on-primary))',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 700,
    cursor: 'pointer',
    opacity: {
      default: 1,
      ':disabled': 0.38,
    },
    transform: {
      default: 'scale(1)',
      ':hover': 'scale(1.03)',
      ':active': 'scale(0.97)',
    },
    transitionProperty: 'transform, opacity',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  iconCircle: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '40px',
    height: '40px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'var(--hero-action-bg, var(--md-sys-color-surface-container-high))',
      ':hover':
        'var(--hero-action-hover-bg, var(--md-sys-color-surface-container-highest))',
    },
    color: 'var(--hero-action-fg, var(--md-sys-color-on-surface))',
    cursor: 'pointer',
    opacity: {
      default: 1,
      ':disabled': 0.38,
    },
    transitionProperty: 'background-color, transform',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  artistHero: {
    position: 'relative',
    minHeight: '264px',
    display: 'flex',
    alignItems: 'flex-end',
    paddingTop: '24px',
    paddingBottom: '24px',
    paddingInline: '24px',
    overflow: 'hidden',
    flexShrink: 0,
  },
  artistBackdropWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: '62%',
    pointerEvents: 'none',
    zIndex: 0,
    overflow: 'hidden',
  },
  artistBackdropImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    objectPosition: 'center 25%',
    display: 'block',
  },
  artistBackdropSoftBlur: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    objectPosition: 'center 25%',
    maskImage:
      'linear-gradient(180deg, transparent 32%, rgba(0, 0, 0, 0.65) 56%, #000 78%), linear-gradient(90deg, #000 0%, rgba(0, 0, 0, 0.45) 36%, transparent 64%)',
  },
  artistBackdropDeepBlur: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    objectPosition: 'center 25%',
    maskImage:
      'linear-gradient(180deg, transparent 52%, rgba(0, 0, 0, 0.72) 76%, #000 94%)',
  },
  artistBackdropFadeLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundImage:
      'linear-gradient(90deg, var(--hero-bg, var(--md-sys-color-surface-container-low)) 0%, color-mix(in srgb, var(--hero-bg, var(--md-sys-color-surface-container-low)) 72%, transparent) 24%, color-mix(in srgb, var(--hero-bg, var(--md-sys-color-surface-container-low)) 26%, transparent) 48%, transparent 74%)',
  },
  artistBackdropFadeBottom: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundImage:
      'linear-gradient(180deg, transparent 34%, color-mix(in srgb, var(--hero-bg, var(--md-sys-color-surface-container-low)) 42%, transparent) 60%, color-mix(in srgb, var(--hero-bg, var(--md-sys-color-surface-container-low)) 84%, transparent) 82%, var(--hero-bg, var(--md-sys-color-surface-container-low)) 100%)',
  },
  artistContent: {
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    flexDirection: 'column',
    rowGap: '8px',
    maxWidth: '68%',
    minWidth: 0,
  },
  artistTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'clamp(34px, 4.8vw, 58px)',
    lineHeight: 1.02,
    fontWeight: 850,
    fontVariationSettings: '"wdth" 126, "ROND" 35, "opsz" 72',
    color: 'var(--hero-fg, var(--md-sys-color-on-surface))',
    letterSpacing: '-0.02em',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  summaryText: {
    margin: 0,
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-title-medium-size)',
    fontWeight: 600,
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--hero-fg-muted, var(--md-sys-color-on-surface-variant))',
  },
  renameForm: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
    flexWrap: 'wrap',
  },
  renameInput: {
    height: '40px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-md)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'var(--md-sys-color-primary)',
    backgroundColor: 'var(--md-sys-color-surface-container-lowest)',
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-display)',
    fontSize: 'var(--md-sys-typescale-headline-medium-size)',
    fontWeight: 700,
    outlineStyle: 'none',
    minWidth: '220px',
  },
  renameActionBtn: {
    height: '36px',
    paddingInline: '16px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'var(--hero-play-bg, var(--md-sys-color-primary))',
    color: 'var(--hero-play-fg, var(--md-sys-color-on-primary))',
    fontFamily: 'var(--font-sans)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  renameCancelBtn: {
    height: '36px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor:
      'var(--hero-action-bg, var(--md-sys-color-surface-container-high))',
    color: 'var(--hero-action-fg, var(--md-sys-color-on-surface))',
    fontFamily: 'var(--font-sans)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  lightboxBackdrop: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: '32px',
    paddingBottom: '32px',
    paddingInline: '32px',
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    backdropFilter: 'blur(14px)',
    cursor: 'zoom-out',
  },
  lightboxImg: {
    maxWidth: 'min(540px, 85vw)',
    maxHeight: '80vh',
    aspectRatio: '1',
    objectFit: 'contain',
    borderRadius: 'var(--radius-xl)',
    boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
    cursor: 'default',
  },
});
