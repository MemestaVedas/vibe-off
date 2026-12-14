import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import useCover from '../hooks/useCover';
import useFormattedDuration from '../hooks/useFormattedDuration';
import { usePlayerState } from '../hooks/usePlayer';
import usePlayingTrack from '../hooks/usePlayingTrack';
import usePlayingTrackCurrentTime from '../hooks/usePlayingTrackCurrentTime';
import player from '../lib/player';
import { trackLyricsQuery } from '../lib/queries';
import useUIStore from '../lib/ui-store';
import { parseLrcToSegments, splitPlainLyrics } from '../lib/vocal-stage';
import Icon from './Icon';
import Queue from './Queue';

const MIN_PANEL_WIDTH = 260;
const DEFAULT_PANEL_WIDTH = 320;
const ARTWORK_VERTICAL_CLEARANCE = 140;

/**
 * Sosu-style right column card: resizable width, top `[i Info] [🎤] [☰] [×]`
 * header, clean rounded square cover with `W × H` resolution pill + click lightbox,
 * About metadata card, synced Lyrics tab, and Queue tab.
 */
export default function NowPlayingPanel() {
  const panelOpen = useUIStore((state) => state.panelOpen);
  if (!panelOpen) {
    return null;
  }
  return <NowPlayingPanelInner />;
}

function NowPlayingPanelInner() {
  const { t } = useLingui();
  const panelTab = useUIStore((state) => state.panelTab);
  const panelWidth = useUIStore((state) => state.panelWidth);
  const setPanelTab = useUIStore((state) => state.setPanelTab);
  const setPanelWidth = useUIStore((state) => state.setPanelWidth);
  const closePanel = useUIStore((state) => state.closePanel);
  const openStage = useUIStore((state) => state.openStage);

  const panelRef = useRef<HTMLElement>(null);
  const activeTabLineRef = useRef<HTMLButtonElement>(null);
  const lyricsManualScrollUntilRef = useRef(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [coverDims, setCoverDims] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const [maxPanelWidth, setMaxPanelWidth] = useState(460);

  const track = usePlayingTrack();
  const coverUrl = useCover(track, true, 'full');
  const elapsed = usePlayingTrackCurrentTime();
  const queue = usePlayerState((state) => state.queue);
  const queueCursor = usePlayerState((state) => state.queueCursor);
  const formattedDuration = useFormattedDuration(track?.duration ?? null);
  const { data: trackLyrics } = useQuery(trackLyricsQuery(track?.id ?? null));

  useEffect(() => {
    setCoverDims(null);
  }, [coverUrl]);

  const syncedSegments = useMemo(
    () =>
      trackLyrics?.synced
        ? parseLrcToSegments(trackLyrics.text, (track?.duration ?? 0) * 1000)
        : [],
    [trackLyrics, track?.duration],
  );

  const plainLines = useMemo(
    () =>
      trackLyrics != null && !trackLyrics.synced
        ? splitPlainLyrics(trackLyrics.text)
        : [],
    [trackLyrics],
  );

  const activeLyricIndex = useMemo(() => {
    const ms = elapsed * 1000;
    return syncedSegments.findIndex(
      (seg) => ms >= seg.startMs && ms < seg.endMs,
    );
  }, [syncedSegments, elapsed]);

  useEffect(() => {
    if (panelTab !== 'lyrics' || activeLyricIndex < 0) return;
    if (Date.now() < lyricsManualScrollUntilRef.current) return;
    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    activeTabLineRef.current?.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [panelTab, activeLyricIndex]);

  const computeMaxWidth = useCallback(() => {
    const panelHeight =
      panelRef.current?.clientHeight ?? Math.max(420, window.innerHeight - 140);
    const squareLimit = panelHeight - ARTWORK_VERTICAL_CLEARANCE;
    const viewportLimit = Math.floor(window.innerWidth * 0.45);
    return Math.max(MIN_PANEL_WIDTH, Math.min(squareLimit, viewportLimit));
  }, []);

  useEffect(() => {
    const syncLimits = () => {
      const nextMax = computeMaxWidth();
      setMaxPanelWidth(nextMax);
      const current = useUIStore.getState().panelWidth;
      if (current > nextMax) {
        setPanelWidth(nextMax);
      } else if (current < MIN_PANEL_WIDTH) {
        setPanelWidth(MIN_PANEL_WIDTH);
      }
    };

    syncLimits();
    window.addEventListener('resize', syncLimits);
    return () => window.removeEventListener('resize', syncLimits);
  }, [computeMaxWidth, setPanelWidth]);

  useEffect(() => {
    if (!lightboxOpen) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLightboxOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  useEffect(() => {
    if (track == null || coverUrl == null) {
      setLightboxOpen(false);
    }
  }, [track, coverUrl]);

  const handleResizePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) {
        return;
      }
      event.preventDefault();

      const startX = event.clientX;
      const startWidth = panelWidth;
      const limit = computeMaxWidth();
      setMaxPanelWidth(limit);
      setIsResizing(true);

      const onPointerMove = (moveEvent: PointerEvent) => {
        const delta = startX - moveEvent.clientX;
        const clamped = Math.max(
          MIN_PANEL_WIDTH,
          Math.min(limit, startWidth + delta),
        );
        setPanelWidth(clamped);
      };

      const onPointerUp = () => {
        setIsResizing(false);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    },
    [panelWidth, computeMaxWidth, setPanelWidth],
  );

  const handleResizeKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      const limit = computeMaxWidth();
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setPanelWidth(Math.min(limit, panelWidth + 16));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setPanelWidth(Math.max(MIN_PANEL_WIDTH, panelWidth - 16));
      }
    },
    [panelWidth, computeMaxWidth, setPanelWidth],
  );

  const clampedWidth = Math.max(
    MIN_PANEL_WIDTH,
    Math.min(maxPanelWidth, panelWidth),
  );

  return (
    <aside
      ref={panelRef}
      aria-label={t`Now playing`}
      {...stylex.props(styles.panel)}
      style={
        {
          '--panel-dynamic-width': `${clampedWidth}px`,
        } as React.CSSProperties
      }
    >
      {/* Resizable left edge handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t`Resize now playing panel`}
        aria-valuemin={MIN_PANEL_WIDTH}
        aria-valuemax={maxPanelWidth}
        aria-valuenow={clampedWidth}
        tabIndex={0}
        onPointerDown={handleResizePointerDown}
        onKeyDown={handleResizeKeyDown}
        onDoubleClick={() =>
          setPanelWidth(Math.min(maxPanelWidth, DEFAULT_PANEL_WIDTH))
        }
        title={t`Drag to resize panel`}
        {...stylex.props(
          styles.resizeHandle,
          isResizing && styles.resizeHandleActive,
        )}
      >
        <span
          aria-hidden="true"
          {...stylex.props(
            styles.resizeGrabPill,
            isResizing && styles.resizeGrabPillActive,
          )}
        />
      </div>

      {/* Sosu-style top header: [i Info] [🎤] [☰] [×] */}
      <div {...stylex.props(styles.panelHeader)}>
        <div
          role="tablist"
          aria-label={t`Now playing tabs`}
          {...stylex.props(styles.tabList)}
        >
          <button
            type="button"
            role="tab"
            title={t`Info`}
            aria-label={t`Info`}
            aria-selected={panelTab === 'info'}
            onClick={() => setPanelTab('info')}
            {...stylex.props(
              styles.tab,
              panelTab === 'info' && styles.tabActive,
            )}
          >
            <svg
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
            {panelTab === 'info' && <span>{t`Info`}</span>}
          </button>
          <button
            type="button"
            role="tab"
            title={t`Lyrics`}
            aria-label={t`Lyrics`}
            aria-selected={panelTab === 'lyrics'}
            onClick={() => setPanelTab('lyrics')}
            {...stylex.props(
              styles.tab,
              panelTab === 'lyrics' && styles.tabActive,
            )}
          >
            <Icon name="microphone" size={16} />
            {panelTab === 'lyrics' && <span>{t`Lyrics`}</span>}
          </button>
          <button
            type="button"
            role="tab"
            title={t`Queue`}
            aria-label={t`Queue`}
            aria-selected={panelTab === 'queue'}
            onClick={() => setPanelTab('queue')}
            {...stylex.props(
              styles.tab,
              panelTab === 'queue' && styles.tabActive,
            )}
          >
            <Icon name="list" size={16} />
            {panelTab === 'queue' && <span>{t`Queue`}</span>}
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
              <button
                type="button"
                aria-label={t`Enlarge album cover`}
                onClick={() => {
                  if (coverUrl != null) {
                    setLightboxOpen(true);
                  }
                }}
                {...stylex.props(
                  styles.artworkCard,
                  coverUrl == null && styles.artworkCardStatic,
                )}
              >
                {coverUrl != null ? (
                  <>
                    <img
                      src={coverUrl}
                      alt={t`Album cover`}
                      draggable={false}
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                          setCoverDims({
                            width: img.naturalWidth,
                            height: img.naturalHeight,
                          });
                        }
                      }}
                      {...stylex.props(styles.artworkImg)}
                    />
                    {coverDims != null && (
                      <span {...stylex.props(styles.resolutionBadge)}>
                        {coverDims.width} × {coverDims.height}
                      </span>
                    )}
                  </>
                ) : (
                  <div {...stylex.props(styles.artworkPlaceholder)}>
                    <Icon name="musicalNotes" size={36} />
                  </div>
                )}
              </button>

              {/* Sosu About Card */}
              <div {...stylex.props(styles.aboutCard)}>
                <h3 {...stylex.props(styles.aboutHeading)}>{t`About`}</h3>
                <dl {...stylex.props(styles.aboutList)}>
                  <div {...stylex.props(styles.aboutRow)}>
                    <dt {...stylex.props(styles.aboutTerm)}>{t`Track name`}</dt>
                    <dd {...stylex.props(styles.aboutDesc)} title={track.title}>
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
                    <dd {...stylex.props(styles.aboutDesc)} title={track.album}>
                      {track.album}
                    </dd>
                  </div>

                  {track.track_no != null && (
                    <div {...stylex.props(styles.aboutRow)}>
                      <dt {...stylex.props(styles.aboutTerm)}>
                        {t`Track number`}
                      </dt>
                      <dd
                        {...stylex.props(styles.aboutDesc, styles.tabularNums)}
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
                        {...stylex.props(styles.aboutDesc, styles.tabularNums)}
                      >
                        {track.track_of}
                      </dd>
                    </div>
                  )}

                  {track.year != null && (
                    <div {...stylex.props(styles.aboutRow)}>
                      <dt {...stylex.props(styles.aboutTerm)}>{t`Year`}</dt>
                      <dd
                        {...stylex.props(styles.aboutDesc, styles.tabularNums)}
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

                  {track.format_label !== '' && (
                    <div {...stylex.props(styles.aboutRow)}>
                      <dt {...stylex.props(styles.aboutTerm)}>{t`Format`}</dt>
                      <dd {...stylex.props(styles.aboutDesc)}>
                        {track.format_label}
                      </dd>
                    </div>
                  )}

                  {track.isrc != null && track.isrc !== '' && (
                    <div {...stylex.props(styles.aboutRow)}>
                      <dt {...stylex.props(styles.aboutTerm)}>{t`ISRC`}</dt>
                      <dd
                        {...stylex.props(styles.aboutDesc, styles.tabularNums)}
                      >
                        {track.isrc}
                      </dd>
                    </div>
                  )}

                  <div {...stylex.props(styles.aboutRow)}>
                    <dt {...stylex.props(styles.aboutTerm)}>{t`Duration`}</dt>
                    <dd {...stylex.props(styles.aboutDesc, styles.tabularNums)}>
                      {formattedDuration}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          ))}

        {panelTab === 'lyrics' && (
          <div
            onWheel={() => {
              lyricsManualScrollUntilRef.current = Date.now() + 5_000;
            }}
            {...stylex.props(styles.tabScrollPad)}
          >
            {syncedSegments.length > 0 ? (
              <div {...stylex.props(styles.lyricsTabBody)}>
                <div {...stylex.props(styles.lyricsTabHeader)}>
                  <span {...stylex.props(styles.lyricsSourceLabel)}>
                    {trackLyrics?.source === 'embedded'
                      ? t`Embedded LRC`
                      : t`Sidecar .lrc`}
                  </span>
                  <button
                    type="button"
                    onClick={openStage}
                    {...stylex.props(styles.miniPillButton)}
                  >
                    {t`Open Vocal Stage`}
                  </button>
                </div>
                <div {...stylex.props(styles.lyricsTabList)}>
                  {syncedSegments.map((seg, index) => {
                    const isActive = index === activeLyricIndex;
                    return (
                      <button
                        key={seg.id}
                        ref={isActive ? activeTabLineRef : undefined}
                        type="button"
                        onClick={() =>
                          player.setCurrentTime(seg.startMs / 1000)
                        }
                        {...stylex.props(
                          styles.lyricsTabLine,
                          isActive && styles.lyricsTabLineActive,
                        )}
                      >
                        {seg.text}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : plainLines.length > 0 ? (
              <div {...stylex.props(styles.lyricsTabBody)}>
                <div {...stylex.props(styles.lyricsTabHeader)}>
                  <span {...stylex.props(styles.lyricsSourceLabel)}>
                    {t`Embedded lyrics`}
                  </span>
                  <button
                    type="button"
                    onClick={openStage}
                    {...stylex.props(styles.miniPillButton)}
                  >
                    {t`Open Vocal Stage`}
                  </button>
                </div>
                <div {...stylex.props(styles.lyricsTabList)}>
                  {plainLines.map((line, index) => (
                    <p
                      key={`${index}-${line}`}
                      {...stylex.props(styles.lyricsPlainLine)}
                    >
                      {line}
                    </p>
                  ))}
                </div>
              </div>
            ) : (
              <div {...stylex.props(styles.emptyState)}>
                <Icon name="microphone" size={28} />
                <p {...stylex.props(styles.emptyTitle)}>{t`No lyrics found`}</p>
                <p {...stylex.props(styles.emptyHint)}>
                  {t`Add embedded lyrics or a sidecar .lrc file next to the track.`}
                </p>
                <button
                  type="button"
                  onClick={openStage}
                  {...stylex.props(styles.miniPillButton)}
                >
                  {t`Open Vocal Stage`}
                </button>
              </div>
            )}
          </div>
        )}

        {panelTab === 'queue' && (
          <div {...stylex.props(styles.tabQueuePad)}>
            <Queue queue={queue} queueCursor={queueCursor} />
          </div>
        )}
      </div>

      {lightboxOpen && coverUrl != null && track != null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t`Enlarged album cover`}
          onClick={() => setLightboxOpen(false)}
          {...stylex.props(styles.lightboxBackdrop)}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            {...stylex.props(styles.lightboxCard)}
          >
            <button
              type="button"
              aria-label={t`Close artwork preview`}
              title={t`Close`}
              onClick={() => setLightboxOpen(false)}
              {...stylex.props(styles.lightboxClose)}
            >
              &times;
            </button>
            <img
              src={coverUrl}
              alt={t`Album cover`}
              draggable={false}
              {...stylex.props(styles.lightboxImg)}
            />
            <div {...stylex.props(styles.lightboxCaption)}>
              <p {...stylex.props(styles.lightboxTitle)}>{track.title}</p>
              <p {...stylex.props(styles.lightboxSub)}>
                {track.artists.length > 0
                  ? track.artists.join(', ')
                  : t`Unknown artist`}
                {' · '}
                {track.album}
                {track.year != null ? ` (${track.year})` : ''}
              </p>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}

const styles = stylex.create({
  panel: {
    width: {
      default: 'var(--panel-dynamic-width, var(--shell-panel-width))',
      '@media (max-width: 900px)': 'var(--shell-panel-width)',
    },
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    borderRadius: 'var(--radius-lg)',
    backgroundColor: 'var(--md-sys-color-surface-container-low)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 24%, transparent)',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-ambient)',
    boxShadow: {
      default: 'none',
      '@media (max-width: 900px)': 'var(--elevation-2)',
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
      '@media (max-width: 900px)': '8px',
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
  resizeHandle: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: '8px',
    zIndex: 8,
    display: {
      default: 'flex',
      '@media (max-width: 900px)': 'none',
    },
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'ew-resize',
    touchAction: 'none',
  },
  resizeHandleActive: {
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-primary) 12%, transparent)',
  },
  resizeGrabPill: {
    width: '3px',
    height: '32px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface-variant) 35%, transparent)',
    opacity: {
      default: 0.35,
      ':hover': 1,
    },
  },
  resizeGrabPillActive: {
    opacity: 1,
    height: '48px',
    backgroundColor: 'var(--md-sys-color-primary)',
  },
  panelHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '8px',
    paddingTop: '12px',
    paddingBottom: '8px',
    paddingInline: '12px',
    flexShrink: 0,
  },
  tabList: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '4px',
  },
  tab: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '6px',
    height: '32px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  tabActive: {
    paddingInline: '14px',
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
      ':hover': 'var(--md-sys-color-surface-container)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    fontSize: '18px',
    lineHeight: 1,
    cursor: 'pointer',
  },
  body: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    minHeight: 0,
    overflowY: 'auto',
  },
  infoContent: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '12px',
    paddingTop: '4px',
    paddingBottom: '16px',
    paddingInline: '12px',
  },
  artworkCard: {
    position: 'relative',
    display: 'block',
    width: '100%',
    aspectRatio: '1',
    padding: 0,
    borderWidth: 0,
    borderRadius: '14px',
    overflow: 'hidden',
    backgroundColor: 'var(--md-sys-color-surface-container)',
    cursor: 'zoom-in',
    flexShrink: 0,
  },
  artworkCardStatic: {
    cursor: 'default',
  },
  artworkImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
  },
  resolutionBadge: {
    position: 'absolute',
    left: '8px',
    bottom: '8px',
    paddingBlock: '3px',
    paddingInline: '8px',
    borderRadius: 'var(--radius-sm)',
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    color: '#ffffff',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    fontVariantNumeric: 'tabular-nums',
    pointerEvents: 'none',
  },
  artworkPlaceholder: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  aboutCard: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '12px',
    paddingBlock: '14px',
    paddingInline: '16px',
    borderRadius: '14px',
    backgroundColor: 'var(--md-sys-color-surface-container)',
  },
  aboutHeading: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-title-medium-size)',
    lineHeight: 'var(--md-sys-typescale-title-medium-line-height)',
    fontWeight: 650,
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
    gridTemplateColumns: '102px 1fr',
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
  miniPillButton: {
    height: '26px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container-high)',
      ':hover': 'var(--md-sys-color-surface-container-highest)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  lyricsTabBody: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '12px',
  },
  lyricsTabHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '8px',
  },
  lyricsSourceLabel: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
    fontWeight: 600,
  },
  lyricsTabList: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '4px',
  },
  lyricsTabLine: {
    width: '100%',
    minHeight: '32px',
    paddingBlock: '6px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-md)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: '14px',
    lineHeight: '20px',
    textAlign: 'left',
    cursor: 'pointer',
  },
  lyricsTabLineActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-primary-container)',
      ':hover': 'var(--md-sys-color-primary-container)',
    },
    color: 'var(--md-sys-color-on-primary-container)',
    fontWeight: 700,
  },
  lyricsPlainLine: {
    margin: 0,
    paddingBlock: '3px',
    paddingInline: '6px',
    fontSize: '14px',
    lineHeight: '22px',
    color: 'var(--md-sys-color-on-surface)',
  },
  tabScrollPad: {
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    paddingBlock: '12px',
    paddingInline: '14px',
  },
  tabQueuePad: {
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    paddingBlock: '12px',
    paddingInline: '12px',
  },
  emptyState: {
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    rowGap: '8px',
    paddingBlock: '32px',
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
  lightboxBackdrop: {
    position: 'fixed',
    inset: 0,
    zIndex: 100,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '24px',
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    backdropFilter: 'blur(14px)',
  },
  lightboxCard: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    rowGap: '14px',
    padding: '18px',
    borderRadius: 'var(--radius-xl)',
    backgroundColor: 'var(--md-sys-color-surface-container)',
    boxShadow: 'var(--elevation-2)',
    maxWidth: '90vw',
    maxHeight: '90vh',
  },
  lightboxClose: {
    position: 'absolute',
    top: '12px',
    right: '12px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '32px',
    height: '32px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container-high)',
      ':hover': 'var(--md-sys-color-secondary-container)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontSize: '20px',
    lineHeight: 1,
    cursor: 'pointer',
  },
  lightboxImg: {
    width: 'min(72vh, 560px)',
    height: 'min(72vh, 560px)',
    maxWidth: '80vw',
    maxHeight: '72vh',
    objectFit: 'cover',
    borderRadius: 'var(--radius-lg)',
    display: 'block',
  },
  lightboxCaption: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    rowGap: '2px',
    maxWidth: 'min(72vh, 560px)',
  },
  lightboxTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'var(--md-sys-typescale-title-large-size)',
    lineHeight: 'var(--md-sys-typescale-title-large-line-height)',
    fontWeight: 700,
    color: 'var(--md-sys-color-on-surface)',
  },
  lightboxSub: {
    margin: 0,
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
});
