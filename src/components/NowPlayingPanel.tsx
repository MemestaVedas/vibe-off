import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import useCover from '../hooks/useCover';
import useFormattedDuration from '../hooks/useFormattedDuration';
import { usePlayerState } from '../hooks/usePlayer';
import usePlayingTrack from '../hooks/usePlayingTrack';
import usePlayingTrackCurrentTime from '../hooks/usePlayingTrackCurrentTime';
import useProgressiveBlur from '../hooks/useProgressiveBlur';
import player from '../lib/player';
import { trackLyricsQuery } from '../lib/queries';
import useUIStore from '../lib/ui-store';
import { parseLrcToSegments, splitPlainLyrics } from '../lib/vocal-stage';
import Icon from './Icon';
import Queue from './Queue';

const MIN_PANEL_WIDTH = 260;
const DEFAULT_PANEL_WIDTH = 320;
const ARTWORK_VERTICAL_CLEARANCE = 150;

function getFormatLabel(path: string): string {
  const dot = path.lastIndexOf('.');
  if (dot === -1 || dot === path.length - 1) {
    return 'AUDIO';
  }
  return path.slice(dot + 1).toUpperCase();
}

/**
 * Right column of the desktop shell: resizable width (clamped so the square
 * album artwork remains fully visible), dedicated frosted top header above the
 * content, boundary-less progressive-blur artwork hero with hover details and
 * click-to-enlarge lightbox, slim progress + format badge, lyrics card, About.
 */
export default function NowPlayingPanel() {
  const { t } = useLingui();
  const panelOpen = useUIStore((state) => state.panelOpen);
  const panelTab = useUIStore((state) => state.panelTab);
  const panelWidth = useUIStore((state) => state.panelWidth);
  const setPanelTab = useUIStore((state) => state.setPanelTab);
  const setPanelWidth = useUIStore((state) => state.setPanelWidth);
  const closePanel = useUIStore((state) => state.closePanel);
  const openStage = useUIStore((state) => state.openStage);

  const panelRef = useRef<HTMLElement>(null);
  const activeTabLineRef = useRef<HTMLButtonElement>(null);
  const lyricsManualScrollUntilRef = useRef(0);
  const [artworkHovered, setArtworkHovered] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [romanized, setRomanized] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [maxPanelWidth, setMaxPanelWidth] = useState(460);

  const track = usePlayingTrack();
  const coverUrl = useCover(track);
  const progressiveBlur = useProgressiveBlur(coverUrl);
  const elapsed = usePlayingTrackCurrentTime();
  const queue = usePlayerState((state) => state.queue);
  const queueCursor = usePlayerState((state) => state.queueCursor);
  const formattedDuration = useFormattedDuration(track?.duration ?? null);
  const { data: trackLyrics } = useQuery(trackLyricsQuery(track?.id ?? null));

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
    if (!panelOpen) {
      return;
    }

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
  }, [panelOpen, computeMaxWidth, setPanelWidth]);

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

  if (!panelOpen) {
    return null;
  }

  const clampedWidth = Math.max(
    MIN_PANEL_WIDTH,
    Math.min(maxPanelWidth, panelWidth),
  );
  const progressPct =
    track != null && track.duration > 0
      ? Math.min(100, Math.max(0, (elapsed / track.duration) * 100))
      : 0;
  const formatBadge =
    track != null ? track.format_label || getFormatLabel(track.path) : '';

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

      {/* Floating top header bleeding over the full-bleed artwork */}
      <div {...stylex.props(styles.panelHeader)}>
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
              {/* Full-bleed Apple Music progressive-blur artwork hero */}
              <button
                type="button"
                aria-label={t`Enlarge album cover`}
                onClick={() => {
                  if (coverUrl != null) {
                    setLightboxOpen(true);
                  }
                }}
                onMouseEnter={() => setArtworkHovered(true)}
                onMouseLeave={() => setArtworkHovered(false)}
                onFocus={() => setArtworkHovered(true)}
                onBlur={() => setArtworkHovered(false)}
                {...stylex.props(
                  styles.artworkHero,
                  coverUrl == null && styles.artworkHeroStatic,
                )}
              >
                {coverUrl != null ? (
                  <>
                    <img
                      src={coverUrl}
                      alt={t`Album cover`}
                      draggable={false}
                      {...stylex.props(
                        styles.artworkSharp,
                        artworkHovered && styles.artworkSharpHover,
                      )}
                    />
                    {progressiveBlur != null ? (
                      <>
                        <img
                          src={progressiveBlur.softUrl}
                          alt=""
                          aria-hidden="true"
                          draggable={false}
                          {...stylex.props(
                            styles.artworkBlurSoft,
                            artworkHovered && styles.artworkSharpHover,
                          )}
                        />
                        <img
                          src={progressiveBlur.deepUrl}
                          alt=""
                          aria-hidden="true"
                          draggable={false}
                          {...stylex.props(
                            styles.artworkBlurDeep,
                            artworkHovered && styles.artworkSharpHover,
                          )}
                        />
                      </>
                    ) : (
                      <div
                        aria-hidden="true"
                        {...stylex.props(styles.artworkBlurOverlay)}
                      />
                    )}
                    <div
                      aria-hidden="true"
                      {...stylex.props(styles.artworkColorScrim)}
                    />
                  </>
                ) : (
                  <div {...stylex.props(styles.artworkPlaceholder)}>
                    <Icon name="musicalNotes" size={36} />
                  </div>
                )}

                {coverUrl != null && (
                  <div
                    aria-hidden="true"
                    {...stylex.props(
                      styles.artworkHoverOverlay,
                      artworkHovered && styles.artworkHoverOverlayVisible,
                    )}
                  >
                    <span {...stylex.props(styles.artworkDetailPill)}>
                      {track.album}
                      {track.year != null ? ` · ${track.year}` : ''}
                    </span>
                    <span {...stylex.props(styles.artworkExpandBadge)}>
                      <svg
                        viewBox="0 0 24 24"
                        width="14"
                        height="14"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                      </svg>
                      <span>{t`View artwork`}</span>
                    </span>
                  </div>
                )}
              </button>

              {/* Content floating seamlessly over the progressive-blur melt */}
              <div {...stylex.props(styles.infoBody)}>
                <div {...stylex.props(styles.trackHeader)}>
                  <h2
                    {...stylex.props(styles.artworkTitle)}
                    title={track.title}
                  >
                    {track.title}
                  </h2>
                  <p {...stylex.props(styles.artworkArtist)}>
                    {track.artists.length > 0
                      ? track.artists.join(', ')
                      : t`Unknown artist`}
                  </p>
                </div>

                {/* Inline slim progress + format badge */}
                <div {...stylex.props(styles.inlineProgressRow)}>
                  <div
                    role="progressbar"
                    aria-label={t`Track progress`}
                    aria-valuemin={0}
                    aria-valuemax={Math.round(track.duration)}
                    aria-valuenow={Math.round(elapsed)}
                    {...stylex.props(styles.slimTrack)}
                  >
                    <div
                      {...stylex.props(styles.slimFill)}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <span {...stylex.props(styles.formatBadge)}>
                    {formatBadge}
                  </span>
                </div>

                {/* Inline Lyrics Card */}
                <div
                  aria-label={t`Live lyrics peek`}
                  {...stylex.props(styles.lyricsCard)}
                >
                  <div {...stylex.props(styles.lyricsCardHeader)}>
                    <div {...stylex.props(styles.lyricsHeadingWrap)}>
                      <span
                        {...stylex.props(styles.lyricsDot)}
                        aria-hidden="true"
                      />
                      <span {...stylex.props(styles.lyricsHeading)}>
                        {t`Lyrics`}
                      </span>
                    </div>
                    <div {...stylex.props(styles.lyricsActions)}>
                      <button
                        type="button"
                        aria-pressed={romanized}
                        title={t`Romanize lyrics`}
                        onClick={() => setRomanized((v) => !v)}
                        {...stylex.props(
                          styles.miniPillButton,
                          romanized && styles.miniPillButtonActive,
                        )}
                      >
                        RO
                      </button>
                      <button
                        type="button"
                        onClick={() => setPanelTab('lyrics')}
                        {...stylex.props(styles.miniPillButton)}
                      >
                        {t`Open Lyrics`}
                      </button>
                      <button
                        type="button"
                        onClick={openStage}
                        {...stylex.props(styles.miniPillButton)}
                      >
                        {t`Stage`}
                      </button>
                    </div>
                  </div>
                  <div {...stylex.props(styles.lyricsBox)}>
                    {syncedSegments.length > 0 ? (
                      <div {...stylex.props(styles.lyricsPeekStack)}>
                        {(() => {
                          const base = Math.max(0, activeLyricIndex);
                          const start = Math.max(0, base - 1);
                          const slice = syncedSegments.slice(start, start + 3);
                          return slice.map((seg, offset) => {
                            const isCurrent =
                              start + offset === activeLyricIndex;
                            return (
                              <p
                                key={seg.id}
                                {...stylex.props(
                                  styles.lyricsPeekLine,
                                  isCurrent && styles.lyricsPeekLineActive,
                                )}
                              >
                                {seg.text}
                              </p>
                            );
                          });
                        })()}
                      </div>
                    ) : plainLines.length > 0 ? (
                      <div {...stylex.props(styles.lyricsPeekStack)}>
                        {plainLines.slice(0, 3).map((line, index) => (
                          <p
                            key={`${index}-${line}`}
                            {...stylex.props(styles.lyricsPeekLine)}
                          >
                            {line}
                          </p>
                        ))}
                      </div>
                    ) : (
                      <p {...stylex.props(styles.lyricsEmptyLine)}>
                        {t`No lyrics loaded for this track yet.`}
                      </p>
                    )}
                  </div>
                </div>

                {/* Translucent About Card */}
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

                    {track.isrc != null && track.isrc !== '' && (
                      <div {...stylex.props(styles.aboutRow)}>
                        <dt {...stylex.props(styles.aboutTerm)}>{t`ISRC`}</dt>
                        <dd
                          {...stylex.props(
                            styles.aboutDesc,
                            styles.tabularNums,
                          )}
                        >
                          {track.isrc}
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

      {/* Click-to-enlarge Cover Lightbox */}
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
    borderTopLeftRadius: {
      default: '0px',
      '@media (max-width: 900px)': 'var(--radius-xl)',
    },
    borderBottomLeftRadius: {
      default: '0px',
      '@media (max-width: 900px)': 'var(--radius-xl)',
    },
    backgroundColor: 'var(--md-sys-color-panel-base)',
    borderLeftWidth: '1px',
    borderLeftStyle: 'solid',
    borderLeftColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 28%, transparent)',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-ambient)',
    boxShadow: {
      default: 'none',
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
      '@media (max-width: 900px)': '0px',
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
    width: '10px',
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
    transitionProperty: 'opacity, background-color, height',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  resizeGrabPillActive: {
    opacity: 1,
    height: '48px',
    backgroundColor: 'var(--md-sys-color-primary)',
  },
  panelHeader: {
    position: 'absolute',
    top: '48px',
    left: 0,
    right: 0,
    zIndex: 6,
    pointerEvents: 'none',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '8px',
    paddingBlock: '10px',
    paddingInline: '12px',
  },
  tabList: {
    pointerEvents: 'auto',
    display: 'flex',
    alignItems: 'center',
    columnGap: '2px',
    padding: '3px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--surface-glass-bg)',
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'inset 0 1px 0 var(--surface-sheen)',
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
    pointerEvents: 'auto',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '30px',
    height: '30px',
    flexShrink: 0,
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--surface-glass-bg)',
      ':hover': 'var(--surface-glass-high)',
    },
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'inset 0 1px 0 var(--surface-sheen)',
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
    paddingBottom: '104px',
  },
  artworkHero: {
    position: 'relative',
    display: 'block',
    width: '100%',
    aspectRatio: '1',
    padding: 0,
    borderWidth: 0,
    borderRadius: 0,
    overflow: 'hidden',
    backgroundColor: 'transparent',
    boxShadow: 'none',
    textAlign: 'left',
    cursor: 'pointer',
    flexShrink: 0,
  },
  artworkHeroStatic: {
    cursor: 'default',
  },
  artworkSharp: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
    transform: 'scale(1.01)',
    transitionProperty: 'transform',
    transitionDuration: 'var(--motion-duration-spatial-default)',
    transitionTimingFunction: 'var(--motion-spring-spatial-default)',
  },
  artworkBlurSoft: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
    pointerEvents: 'none',
    maskImage:
      'linear-gradient(to bottom, transparent 36%, rgba(0, 0, 0, 0.55) 54%, #000 72%)',
    transform: 'scale(1.02)',
    transitionProperty: 'transform',
    transitionDuration: 'var(--motion-duration-spatial-default)',
    transitionTimingFunction: 'var(--motion-spring-spatial-default)',
  },
  artworkBlurDeep: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
    pointerEvents: 'none',
    maskImage:
      'linear-gradient(to bottom, transparent 54%, rgba(0, 0, 0, 0.6) 72%, #000 88%)',
    transform: 'scale(1.03)',
    transitionProperty: 'transform',
    transitionDuration: 'var(--motion-duration-spatial-default)',
    transitionTimingFunction: 'var(--motion-spring-spatial-default)',
  },
  artworkBlurOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    pointerEvents: 'none',
    backdropFilter: 'blur(24px)',
    maskImage: 'linear-gradient(to bottom, transparent 45%, #000 85%)',
  },
  artworkColorScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    pointerEvents: 'none',
    backgroundImage:
      'linear-gradient(to bottom, color-mix(in srgb, var(--md-sys-color-panel-base) 26%, transparent) 0%, transparent 28%, color-mix(in srgb, var(--md-sys-color-panel-base) 22%, transparent) 52%, color-mix(in srgb, var(--md-sys-color-panel-base) 68%, transparent) 72%, color-mix(in srgb, var(--md-sys-color-panel-base) 92%, transparent) 88%, var(--md-sys-color-panel-base) 100%)',
  },
  artworkSharpHover: {
    transform: {
      default: 'scale(1.05)',
      '@media (prefers-reduced-motion: reduce)': 'scale(1.01)',
    },
  },
  artworkPlaceholder: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: '92px',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  artworkHoverOverlay: {
    position: 'absolute',
    top: '98px',
    left: '12px',
    right: '12px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '8px',
    opacity: 0,
    pointerEvents: 'none',
    transitionProperty: 'opacity',
    transitionDuration: 'var(--motion-duration-effects-default)',
    transitionTimingFunction: 'var(--motion-spring-effects-default)',
  },
  artworkHoverOverlayVisible: {
    opacity: 1,
  },
  artworkDetailPill: {
    paddingBlock: '4px',
    paddingInline: '9px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--surface-glass-high)',
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'var(--elevation-1), inset 0 1px 0 var(--surface-sheen)',
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: 'var(--md-sys-typescale-label-medium-line-height)',
    fontWeight: 550,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    minWidth: 0,
  },
  artworkExpandBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '4px',
    flexShrink: 0,
    paddingBlock: '4px',
    paddingInline: '9px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-primary-container)',
    color: 'var(--md-sys-color-on-primary-container)',
    boxShadow: 'var(--elevation-1)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: 'var(--md-sys-typescale-label-medium-line-height)',
    fontWeight: 600,
  },
  infoBody: {
    position: 'relative',
    zIndex: 2,
    marginTop: '-76px',
    paddingInline: '14px',
    paddingBottom: '16px',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '12px',
  },
  trackHeader: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '2px',
  },
  artworkTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'var(--md-sys-typescale-headline-medium-size)',
    lineHeight: 'var(--md-sys-typescale-headline-medium-line-height)',
    fontWeight: 700,
    fontVariationSettings: '"ROND" 40, "opsz" 24',
    color: 'var(--md-sys-color-on-surface)',
    textShadow:
      '0 1px 12px color-mix(in srgb, var(--md-sys-color-surface) 75%, transparent)',
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  artworkArtist: {
    margin: 0,
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    color: 'var(--md-sys-color-on-surface-variant)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  inlineProgressRow: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '10px',
    paddingInline: '2px',
  },
  slimTrack: {
    flexGrow: 1,
    height: '4px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 18%, transparent)',
    overflow: 'hidden',
  },
  slimFill: {
    height: '100%',
    borderRadius: 'var(--radius-pill)',
    backgroundImage:
      'linear-gradient(90deg, var(--md-sys-color-energy-start), var(--md-sys-color-energy-end))',
    transitionProperty: 'width',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  formatBadge: {
    flexShrink: 0,
    paddingBlock: '2px',
    paddingInline: '8px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--surface-glass-bg)',
    boxShadow: 'inset 0 1px 0 var(--surface-sheen)',
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: 'var(--md-sys-typescale-label-medium-line-height)',
    fontWeight: 600,
    letterSpacing: '0.04em',
  },
  lyricsCard: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '8px',
    paddingBlock: '10px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-lg)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 5%, transparent)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 7%, transparent)',
  },
  lyricsCardHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '8px',
  },
  lyricsHeadingWrap: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '6px',
  },
  lyricsDot: {
    width: '6px',
    height: '6px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-primary)',
  },
  lyricsHeading: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    lineHeight: 'var(--md-sys-typescale-label-large-line-height)',
    fontWeight: 600,
    color: 'var(--md-sys-color-on-surface)',
  },
  lyricsActions: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '4px',
  },
  miniPillButton: {
    height: '24px',
    paddingInline: '9px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'color-mix(in srgb, var(--md-sys-color-on-surface) 8%, transparent)',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 14%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  miniPillButtonActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-secondary-container)',
      ':hover': 'var(--md-sys-color-secondary-container)',
    },
    color: 'var(--md-sys-color-on-secondary-container)',
  },
  lyricsBox: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    minHeight: '56px',
    paddingBlock: '8px',
    paddingInline: '8px',
    borderRadius: 'var(--radius-md)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-panel-base) 42%, transparent)',
  },
  lyricsEmptyLine: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  lyricsPeekStack: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '3px',
    width: '100%',
  },
  lyricsPeekLine: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: '18px',
    color: 'var(--md-sys-color-on-surface-variant)',
    opacity: 0.72,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  lyricsPeekLineActive: {
    color: 'var(--md-sys-color-on-surface)',
    fontWeight: 650,
    opacity: 1,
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
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 8%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: '14px',
    lineHeight: '20px',
    textAlign: 'left',
    cursor: 'pointer',
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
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
  aboutCard: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '12px',
    paddingBlock: '14px',
    paddingInline: '16px',
    borderRadius: 'var(--radius-lg)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 5%, transparent)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 7%, transparent)',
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
    paddingTop: '98px',
    paddingBottom: '104px',
    paddingInline: '14px',
  },
  tabQueuePad: {
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    paddingTop: '98px',
    paddingBottom: '104px',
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
    paddingTop: '98px',
    paddingBottom: '104px',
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
    backgroundColor: 'color-mix(in srgb, var(--canvas) 76%, transparent)',
    backdropFilter: 'blur(var(--surface-blur-strong))',
  },
  lightboxCard: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    rowGap: '14px',
    padding: '18px',
    borderRadius: 'var(--radius-xl)',
    backgroundColor: 'var(--surface-glass-high)',
    boxShadow: 'var(--elevation-2), inset 0 1px 0 var(--surface-sheen)',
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
      default: 'var(--surface-glass-bg)',
      ':hover': 'var(--md-sys-color-secondary-container)',
    },
    backdropFilter: 'blur(var(--surface-blur))',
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
    boxShadow: 'var(--elevation-2)',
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
    fontVariationSettings: '"ROND" 40',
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
