import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';

import useCover from '../hooks/useCover';
import useFormattedDuration from '../hooks/useFormattedDuration';
import { usePlayerState } from '../hooks/usePlayer';
import usePlayingTrack from '../hooks/usePlayingTrack';
import useUIStore from '../lib/ui-store';
import Icon from './Icon';
import Queue from './Queue';

/**
 * Right column of the desktop shell: boundary-dissolved card with continuous
 * blurred cover backdrop, floating frosted Info/Lyrics/Queue tabs, full-bleed
 * feathered cover hero, live 2-3 line lyrics peek slot, and translucent About.
 */
export default function NowPlayingPanel() {
  const { t } = useLingui();
  const panelOpen = useUIStore((state) => state.panelOpen);
  const panelTab = useUIStore((state) => state.panelTab);
  const setPanelTab = useUIStore((state) => state.setPanelTab);
  const closePanel = useUIStore((state) => state.closePanel);

  const track = usePlayingTrack();
  const coverUrl = useCover(track);
  const queue = usePlayerState((state) => state.queue);
  const queueCursor = usePlayerState((state) => state.queueCursor);
  const formattedDuration = useFormattedDuration(track?.duration ?? null);

  if (!panelOpen) {
    return null;
  }

  return (
    <aside aria-label={t`Now playing`} {...stylex.props(styles.panel)}>
      {coverUrl != null && (
        <img
          src={coverUrl}
          alt=""
          aria-hidden="true"
          draggable={false}
          {...stylex.props(styles.backdropCover)}
        />
      )}
      <div {...stylex.props(styles.backdropScrim)} aria-hidden="true" />
      <div {...stylex.props(styles.noiseLayer)} aria-hidden="true" />

      <div {...stylex.props(styles.floatingHeader)}>
        <div
          role="tablist"
          aria-label={t`Now playing tabs`}
          {...stylex.props(styles.tabList)}
        >
          <button
            type="button"
            role="tab"
            aria-selected={panelTab === 'info'}
            onClick={() => setPanelTab('info')}
            {...stylex.props(
              styles.tab,
              panelTab === 'info' && styles.tabActive,
            )}
          >
            {t`Info`}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={panelTab === 'lyrics'}
            onClick={() => setPanelTab('lyrics')}
            {...stylex.props(
              styles.tab,
              panelTab === 'lyrics' && styles.tabActive,
            )}
          >
            {t`Lyrics`}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={panelTab === 'queue'}
            onClick={() => setPanelTab('queue')}
            {...stylex.props(
              styles.tab,
              panelTab === 'queue' && styles.tabActive,
            )}
          >
            {t`Queue`}
          </button>
        </div>

        <button
          type="button"
          title={t`Close panel`}
          aria-label={t`Close panel`}
          onClick={closePanel}
          {...stylex.props(styles.closeButton)}
        >
          &times;
        </button>
      </div>

      <div role="tabpanel" {...stylex.props(styles.body)}>
        {panelTab === 'info' &&
          (track == null ? (
            <div {...stylex.props(styles.emptyState)}>
              <Icon name="musicalNotes" size={28} />
              <p
                {...stylex.props(styles.emptyTitle)}
              >{t`Nothing is playing`}</p>
              <p {...stylex.props(styles.emptyHint)}>
                {t`Double-click a song to start playing`}
              </p>
            </div>
          ) : (
            <div {...stylex.props(styles.infoContent)}>
              <div {...stylex.props(styles.dissolvedCoverHero)}>
                {coverUrl != null ? (
                  <img
                    src={coverUrl}
                    alt={t`Album cover`}
                    draggable={false}
                    {...stylex.props(styles.dissolvedCoverImg)}
                  />
                ) : (
                  <div {...stylex.props(styles.dissolvedCoverPlaceholder)}>
                    <Icon name="musicalNotes" size={36} />
                  </div>
                )}
              </div>

              <div {...stylex.props(styles.infoBody)}>
                <div {...stylex.props(styles.trackHeader)}>
                  <h2 {...stylex.props(styles.trackTitle)} title={track.title}>
                    {track.title}
                  </h2>
                  <p {...stylex.props(styles.trackArtist)}>
                    {track.artists.length > 0
                      ? track.artists.join(', ')
                      : t`Unknown artist`}
                  </p>
                  <div {...stylex.props(styles.metaChips)}>
                    <span
                      {...stylex.props(styles.metaChip, styles.tabularNums)}
                    >
                      {formattedDuration}
                    </span>
                    {track.year != null && (
                      <span
                        {...stylex.props(styles.metaChip, styles.tabularNums)}
                      >
                        {track.year}
                      </span>
                    )}
                    {track.genres.length > 0 && (
                      <span {...stylex.props(styles.metaChip)}>
                        {track.genres[0]}
                      </span>
                    )}
                  </div>
                </div>

                <div
                  aria-label={t`Live lyrics peek`}
                  {...stylex.props(styles.lyricsPeek)}
                >
                  <p {...stylex.props(styles.lyricsPeekTitle)}>
                    {t`Synced lyrics`}
                  </p>
                  <p {...stylex.props(styles.lyricsPeekHint)}>
                    {t`No lyrics loaded for this track yet.`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setPanelTab('lyrics')}
                    {...stylex.props(styles.lyricsPeekButton)}
                  >
                    {t`Open Lyrics`}
                  </button>
                </div>

                <div {...stylex.props(styles.aboutCard)}>
                  <h3 {...stylex.props(styles.aboutHeading)}>{t`About`}</h3>
                  <dl {...stylex.props(styles.aboutList)}>
                    <div {...stylex.props(styles.aboutRow)}>
                      <dt {...stylex.props(styles.aboutTerm)}>
                        {t`Track name`}
                      </dt>
                      <dd
                        {...stylex.props(styles.aboutDesc)}
                        title={track.title}
                      >
                        {track.title}
                      </dd>
                    </div>

                    <div {...stylex.props(styles.aboutRow)}>
                      <dt {...stylex.props(styles.aboutTerm)}>{t`Artist`}</dt>
                      <dd {...stylex.props(styles.aboutDesc)}>
                        {track.artists.length > 0
                          ? track.artists.join(', ')
                          : t`Unknown artist`}
                      </dd>
                    </div>

                    <div {...stylex.props(styles.aboutRow)}>
                      <dt {...stylex.props(styles.aboutTerm)}>{t`Album`}</dt>
                      <dd
                        {...stylex.props(styles.aboutDesc)}
                        title={track.album}
                      >
                        {track.album}
                      </dd>
                    </div>

                    {track.track_no != null && (
                      <div {...stylex.props(styles.aboutRow)}>
                        <dt {...stylex.props(styles.aboutTerm)}>
                          {t`Track number`}
                        </dt>
                        <dd
                          {...stylex.props(
                            styles.aboutDesc,
                            styles.tabularNums,
                          )}
                        >
                          {track.track_no}
                        </dd>
                      </div>
                    )}

                    {track.track_of != null && (
                      <div {...stylex.props(styles.aboutRow)}>
                        <dt {...stylex.props(styles.aboutTerm)}>
                          {t`Total tracks`}
                        </dt>
                        <dd
                          {...stylex.props(
                            styles.aboutDesc,
                            styles.tabularNums,
                          )}
                        >
                          {track.track_of}
                        </dd>
                      </div>
                    )}

                    {track.year != null && (
                      <div {...stylex.props(styles.aboutRow)}>
                        <dt {...stylex.props(styles.aboutTerm)}>{t`Year`}</dt>
                        <dd
                          {...stylex.props(
                            styles.aboutDesc,
                            styles.tabularNums,
                          )}
                        >
                          {track.year}
                        </dd>
                      </div>
                    )}

                    {track.genres.length > 0 && (
                      <div {...stylex.props(styles.aboutRow)}>
                        <dt {...stylex.props(styles.aboutTerm)}>{t`Genre`}</dt>
                        <dd {...stylex.props(styles.aboutDesc)}>
                          {track.genres.join(', ')}
                        </dd>
                      </div>
                    )}

                    <div {...stylex.props(styles.aboutRow)}>
                      <dt {...stylex.props(styles.aboutTerm)}>{t`Duration`}</dt>
                      <dd
                        {...stylex.props(styles.aboutDesc, styles.tabularNums)}
                      >
                        {formattedDuration}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            </div>
          ))}

        {panelTab === 'lyrics' && (
          <div {...stylex.props(styles.tabScrollPad)}>
            <div {...stylex.props(styles.emptyState)}>
              <Icon name="microphone" size={28} />
              <p {...stylex.props(styles.emptyTitle)}>{t`No lyrics yet`}</p>
              <p {...stylex.props(styles.emptyHint)}>
                {t`Lyrics will appear here once lyrics support is added.`}
              </p>
            </div>
          </div>
        )}

        {panelTab === 'queue' && (
          <div {...stylex.props(styles.tabQueuePad)}>
            <Queue queue={queue} queueCursor={queueCursor} />
          </div>
        )}
      </div>
    </aside>
  );
}

const styles = stylex.create({
  panel: {
    width: 'var(--shell-panel-width)',
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    borderRadius: 'var(--shell-radius)',
    backgroundColor: 'var(--md-sys-color-surface-container)',
    boxShadow: {
      default: 'var(--elevation-1), inset 0 1px 0 var(--surface-sheen)',
      '@media (max-width: 900px)':
        'var(--elevation-2), inset 0 1px 0 var(--surface-sheen)',
    },
    position: {
      default: 'relative',
      '@media (max-width: 900px)': 'absolute',
    },
    top: {
      default: 'auto',
      '@media (max-width: 900px)': '0px',
    },
    right: {
      default: 'auto',
      '@media (max-width: 900px)': 'var(--shell-gutter)',
    },
    bottom: {
      default: 'auto',
      '@media (max-width: 900px)': '0px',
    },
    zIndex: {
      default: 'auto',
      '@media (max-width: 900px)': 40,
    },
    overflow: 'hidden',
  },
  backdropCover: {
    position: 'absolute',
    inset: '-20%',
    width: '140%',
    height: '140%',
    objectFit: 'cover',
    filter: 'blur(var(--surface-blur-strong)) saturate(1.35)',
    opacity: 0.48,
    pointerEvents: 'none',
    zIndex: 0,
  },
  backdropScrim: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
    backgroundImage:
      'linear-gradient(to bottom, color-mix(in srgb, var(--md-sys-color-surface-container) 28%, transparent) 0%, color-mix(in srgb, var(--md-sys-color-surface-container) 80%, transparent) 52%, var(--md-sys-color-surface-container) 100%)',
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
  floatingHeader: {
    position: 'absolute',
    top: '12px',
    left: '12px',
    right: '12px',
    zIndex: 5,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '8px',
    padding: '4px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--surface-glass-bg)',
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'var(--elevation-1), inset 0 1px 0 var(--surface-sheen)',
  },
  tabList: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '2px',
  },
  tab: {
    height: '28px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 10%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    lineHeight: 'var(--md-sys-typescale-label-large-line-height)',
    fontWeight: 550,
    cursor: 'pointer',
    transitionProperty: 'border-radius, background-color, color',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  tabActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-secondary-container)',
      ':hover': 'var(--md-sys-color-secondary-container)',
    },
    color: 'var(--md-sys-color-on-secondary-container)',
  },
  closeButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '28px',
    height: '28px',
    flexShrink: 0,
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 12%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    fontSize: '18px',
    lineHeight: 1,
    cursor: 'pointer',
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  body: {
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minHeight: 0,
    overflowY: 'auto',
  },
  infoContent: {
    display: 'flex',
    flexDirection: 'column',
  },
  dissolvedCoverHero: {
    position: 'relative',
    width: '100%',
    aspectRatio: '1',
    flexShrink: 0,
    overflow: 'hidden',
    maskImage:
      'linear-gradient(to bottom, #000 42%, rgba(0, 0, 0, 0.68) 72%, transparent 100%)',
  },
  dissolvedCoverImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
  },
  dissolvedCoverPlaceholder: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'var(--md-sys-color-surface-container-high)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  infoBody: {
    position: 'relative',
    marginTop: '-34px',
    paddingInline: '14px',
    paddingBottom: '16px',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '14px',
  },
  trackHeader: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '4px',
  },
  trackTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'var(--md-sys-typescale-headline-medium-size)',
    lineHeight: 'var(--md-sys-typescale-headline-medium-line-height)',
    fontWeight: 650,
    fontVariationSettings: '"ROND" 40, "opsz" 24',
    color: 'var(--md-sys-color-on-surface)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  trackArtist: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    color: 'var(--md-sys-color-on-surface-variant)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  metaChips: {
    display: 'flex',
    flexWrap: 'wrap',
    columnGap: '6px',
    rowGap: '6px',
    marginTop: '4px',
  },
  metaChip: {
    paddingBlock: '2px',
    paddingInline: '8px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--surface-glass-bg)',
    boxShadow: 'inset 0 1px 0 var(--surface-sheen)',
    color: 'var(--md-sys-color-on-surface-variant)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: 'var(--md-sys-typescale-label-medium-line-height)',
    fontWeight: 550,
  },
  lyricsPeek: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '6px',
    paddingBlock: '10px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--surface-glass-bg)',
    boxShadow: 'inset 0 1px 0 var(--surface-sheen)',
  },
  lyricsPeekTitle: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: 'var(--md-sys-typescale-label-medium-line-height)',
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    color: 'var(--md-sys-color-primary)',
  },
  lyricsPeekHint: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  lyricsPeekButton: {
    alignSelf: 'flex-start',
    height: '26px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'var(--md-sys-color-secondary-container)',
    color: 'var(--md-sys-color-on-secondary-container)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  aboutCard: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '12px',
    paddingBlock: '14px',
    paddingInline: '16px',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--surface-glass-bg)',
    boxShadow: 'inset 0 1px 0 var(--surface-sheen)',
  },
  aboutHeading: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-title-medium-size)',
    lineHeight: 'var(--md-sys-typescale-title-medium-line-height)',
    fontWeight: 600,
    color: 'var(--md-sys-color-on-surface)',
  },
  aboutList: {
    margin: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: '8px',
  },
  aboutRow: {
    display: 'grid',
    gridTemplateColumns: '104px 1fr',
    columnGap: '8px',
    alignItems: 'baseline',
  },
  aboutTerm: {
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    lineHeight: 'var(--md-sys-typescale-label-large-line-height)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  aboutDesc: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    color: 'var(--md-sys-color-on-surface)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  tabularNums: {
    fontVariantNumeric: 'tabular-nums',
  },
  tabScrollPad: {
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    paddingTop: '60px',
    paddingInline: '14px',
    paddingBottom: '14px',
  },
  tabQueuePad: {
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    paddingTop: '56px',
    paddingInline: '12px',
    paddingBottom: '12px',
  },
  emptyState: {
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    rowGap: '8px',
    paddingTop: '56px',
    paddingInline: '16px',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  emptyTitle: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-title-medium-size)',
    lineHeight: 'var(--md-sys-typescale-title-medium-line-height)',
    fontWeight: 600,
    color: 'var(--md-sys-color-on-surface)',
  },
  emptyHint: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
});
