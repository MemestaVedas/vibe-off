import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { LyricsCandidate } from '../generated/typings';
import useCover from '../hooks/useCover';
import useFormattedDuration, {
  parseDuration,
} from '../hooks/useFormattedDuration';
import useMetadataDisplayMode from '../hooks/useMetadataDisplayMode';
import { usePlayerState } from '../hooks/usePlayer';
import usePlayingTrack from '../hooks/usePlayingTrack';
import usePlayingTrackCurrentTime from '../hooks/usePlayingTrackCurrentTime';
import ConfigBridge from '../lib/bridge-config';
import LyricsBridge from '../lib/bridge-lyrics';
import {
  formatTrackAlbum,
  formatTrackArtists,
  formatTrackTitle,
} from '../lib/display-name';
import {
  detectLyricsLanguage,
  findActiveLineIndex,
  findActiveWordIndex,
  hasKanji,
  kanaToRomaji,
  parseLyrics,
} from '../lib/lyrics-engine';
import player from '../lib/player';
import {
  configQuery,
  trackLyricsQuery,
  trackRomajiQuery,
  trackTranslationQuery,
} from '../lib/queries';
import toastManager from '../lib/toast-manager';
import useUIStore from '../lib/ui-store';
import Icon from './Icon';
import Queue from './Queue';

type LyricsDisplayMode = 'original' | 'plus_romaji' | 'plus_trans' | 'all';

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
  const navigate = useNavigate();
  const panelTab = useUIStore((state) => state.panelTab);
  const panelWidth = useUIStore((state) => state.panelWidth);
  const setPanelTab = useUIStore((state) => state.setPanelTab);
  const setPanelWidth = useUIStore((state) => state.setPanelWidth);
  const closePanel = useUIStore((state) => state.closePanel);
  const openStage = useUIStore((state) => state.openStage);

  const panelRef = useRef<HTMLElement>(null);
  const activeTabLineRef = useRef<HTMLButtonElement>(null);
  const queryClient = useQueryClient();
  const [scrollPaused, setScrollPaused] = useState(false);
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
  const { data: config } = useQuery(configQuery);
  const metadataDisplayMode = useMetadataDisplayMode();
  const { data: trackLyrics } = useQuery(trackLyricsQuery(track?.id ?? null));

  const [displayMode, setDisplayMode] = useState<LyricsDisplayMode>(() => {
    const saved = config?.lyrics_display_mode;
    if (
      saved === 'plus_romaji' ||
      saved === 'plus_trans' ||
      saved === 'all' ||
      saved === 'original'
    ) {
      return saved;
    }
    return 'original';
  });

  useEffect(() => {
    const saved = config?.lyrics_display_mode;
    if (
      saved === 'plus_romaji' ||
      saved === 'plus_trans' ||
      saved === 'all' ||
      saved === 'original'
    ) {
      setDisplayMode(saved);
    }
  }, [config?.lyrics_display_mode]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<LyricsCandidate[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [editDraft, setEditDraft] = useState('');
  const [romajiEditOpen, setRomajiEditOpen] = useState(false);
  const [romajiDraft, setRomajiDraft] = useState('');

  useEffect(() => {
    setCoverDims(null);
    setScrollPaused(false);
    setSearchOpen(false);
    setCandidates([]);
    setEditOpen(false);
    setRomajiEditOpen(false);
  }, [coverUrl, track?.id]);

  const parsedLyrics = useMemo(
    () =>
      trackLyrics?.text
        ? parseLyrics(trackLyrics.text, (track?.duration ?? 0) * 1000)
        : null,
    [trackLyrics?.text, track?.duration],
  );

  const lyricLines = parsedLyrics?.lines ?? [];
  const lineTexts = useMemo(
    () => lyricLines.map((line) => line.text),
    [lyricLines],
  );

  const isJapaneseSong = useMemo(
    () =>
      trackLyrics?.text
        ? detectLyricsLanguage(trackLyrics.text, {
            title: track?.title,
            artists: track?.artists,
          }) === 'ja'
        : false,
    [trackLyrics?.text, track?.title, track?.artists],
  );

  const wantsRomaji =
    isJapaneseSong && (displayMode === 'plus_romaji' || displayMode === 'all');
  const wantsTranslation =
    isJapaneseSong && (displayMode === 'plus_trans' || displayMode === 'all');

  const { data: romajiData } = useQuery(
    trackRomajiQuery(parsedLyrics?.contentHash ?? null, lineTexts, wantsRomaji),
  );
  const { data: translationData } = useQuery(
    trackTranslationQuery(
      parsedLyrics?.contentHash ?? null,
      lineTexts,
      config?.translation_target_lang ?? 'en',
      wantsTranslation,
    ),
  );

  const romajiLines = useMemo(() => {
    if (!wantsRomaji) return [];
    if (romajiData?.lines && romajiData.lines.length === lyricLines.length) {
      return romajiData.lines;
    }
    return lyricLines.map((l) =>
      l.text && !hasKanji(l.text) ? kanaToRomaji(l.text) : '',
    );
  }, [wantsRomaji, romajiData?.lines, lyricLines]);

  const translationLines = useMemo(() => {
    if (!wantsTranslation) return [];
    if (
      translationData?.lines &&
      translationData.lines.length === lyricLines.length
    ) {
      return translationData.lines;
    }
    return [];
  }, [wantsTranslation, translationData?.lines, lyricLines.length]);

  const positionMs = elapsed * 1000;
  const activeLyricIndex = useMemo(() => {
    if (!parsedLyrics?.synced) return -1;
    return findActiveLineIndex(lyricLines, positionMs);
  }, [parsedLyrics?.synced, lyricLines, positionMs]);

  useEffect(() => {
    if (panelTab !== 'lyrics' || activeLyricIndex < 0 || scrollPaused) return;
    const prefersReduced =
      config?.ui_reduced_motion ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    activeTabLineRef.current?.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [panelTab, activeLyricIndex, scrollPaused, config?.ui_reduced_motion]);

  const handleDisplayModeChange = useCallback(
    (next: LyricsDisplayMode) => {
      setDisplayMode(next);
      void ConfigBridge.set('lyrics_display_mode', next).then(() =>
        queryClient.invalidateQueries({ queryKey: configQuery.queryKey }),
      );
    },
    [queryClient],
  );

  const handleSearchOnline = useCallback(async () => {
    if (!track) return;
    if (!(config?.lyrics_network_enabled ?? true)) {
      toastManager.add({
        title: t`Online lyrics lookup is disabled in Appearance settings.`,
        type: 'warning',
      });
      return;
    }
    setSearchOpen(true);
    setSearching(true);
    try {
      const results = await LyricsBridge.searchCandidates({
        title: track.title,
        artist: track.artists.join(', '),
        album: track.album,
        durationSecs: track.duration,
      });
      setCandidates(results);
    } finally {
      setSearching(false);
    }
  }, [track, config?.lyrics_network_enabled, t]);

  const handleApplyCandidate = useCallback(
    async (candidate: LyricsCandidate) => {
      if (!track) return;
      await LyricsBridge.saveUserLyrics(track.id, candidate.text);
      await queryClient.invalidateQueries({
        queryKey: ['track_lyrics', track.id],
      });
      setSearchOpen(false);
      toastManager.add({
        title: t`Applied ${candidate.provider} lyrics`,
        type: 'success',
      });
    },
    [track, queryClient, t],
  );

  const handleSaveEditedLyrics = useCallback(async () => {
    if (!track) return;
    await LyricsBridge.saveUserLyrics(track.id, editDraft);
    await queryClient.invalidateQueries({
      queryKey: ['track_lyrics', track.id],
    });
    setEditOpen(false);
    toastManager.add({ title: t`Lyrics saved`, type: 'success' });
  }, [track, editDraft, queryClient, t]);

  const handleSaveEditedRomaji = useCallback(async () => {
    if (!parsedLyrics) return;
    const lines = romajiDraft.split(/\r?\n/);
    const aligned = lyricLines.map((_, idx) => lines[idx] ?? '');
    await LyricsBridge.saveUserRomaji(parsedLyrics.contentHash, aligned);
    await queryClient.invalidateQueries({
      queryKey: ['track_romaji', parsedLyrics.contentHash],
    });
    setRomajiEditOpen(false);
    toastManager.add({ title: t`Romaji corrections saved`, type: 'success' });
  }, [parsedLyrics, romajiDraft, lyricLines, queryClient, t]);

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
                <div {...stylex.props(styles.lyricsTabHeader)}>
                  <h3 {...stylex.props(styles.aboutHeading)}>{t`About`}</h3>
                  {track.artists[0] && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigate({
                          to: '/artists/$artistID',
                          params: { artistID: track.artists[0] },
                        });
                      }}
                      {...stylex.props(styles.miniPillButton)}
                    >
                      {t`View Song DNA`}
                    </button>
                  )}
                </div>
                <dl {...stylex.props(styles.aboutList)}>
                  <div {...stylex.props(styles.aboutRow)}>
                    <dt {...stylex.props(styles.aboutTerm)}>{t`Track name`}</dt>
                    <dd
                      {...stylex.props(styles.aboutDesc)}
                      title={formatTrackTitle(track, metadataDisplayMode)}
                    >
                      {formatTrackTitle(track, metadataDisplayMode)}
                    </dd>
                  </div>

                  <div {...stylex.props(styles.aboutRow)}>
                    <dt {...stylex.props(styles.aboutTerm)}>{t`Artist`}</dt>
                    <dd {...stylex.props(styles.aboutDesc)}>
                      {track.artists.length > 0
                        ? formatTrackArtists(track, metadataDisplayMode)
                        : t`Unknown artist`}
                    </dd>
                  </div>

                  <div {...stylex.props(styles.aboutRow)}>
                    <dt {...stylex.props(styles.aboutTerm)}>{t`Album`}</dt>
                    <dd
                      {...stylex.props(styles.aboutDesc)}
                      title={formatTrackAlbum(track, metadataDisplayMode)}
                    >
                      {formatTrackAlbum(track, metadataDisplayMode)}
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
              if (parsedLyrics?.synced) {
                setScrollPaused(true);
              }
            }}
            {...stylex.props(styles.tabScrollPad)}
          >
            {track == null ? (
              <div {...stylex.props(styles.emptyState)}>
                <Icon name="microphone" size={28} />
                <p {...stylex.props(styles.emptyTitle)}>
                  {t`Nothing is playing`}
                </p>
              </div>
            ) : (
              <div {...stylex.props(styles.lyricsTabBody)}>
                <div {...stylex.props(styles.lyricsTabHeader)}>
                  <span {...stylex.props(styles.lyricsSourceLabel)}>
                    {trackLyrics
                      ? `${trackLyrics.source.toUpperCase()}${parsedLyrics?.wordSynced ? ' · Word' : parsedLyrics?.synced ? ' · Synced' : ' · Plain'}`
                      : t`No lyrics`}
                  </span>
                  <div {...stylex.props(styles.lyricsToolbarActions)}>
                    <button
                      type="button"
                      onClick={() => {
                        void handleSearchOnline();
                      }}
                      {...stylex.props(styles.miniPillButton)}
                    >
                      {t`Search`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditDraft(trackLyrics?.text ?? '');
                        setEditOpen((prev) => !prev);
                        setRomajiEditOpen(false);
                      }}
                      {...stylex.props(styles.miniPillButton)}
                    >
                      {editOpen ? t`Cancel` : t`Edit`}
                    </button>
                    {isJapaneseSong && lyricLines.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setRomajiDraft(
                            (romajiLines.length > 0
                              ? romajiLines
                              : lyricLines.map((l) =>
                                  l.text ? kanaToRomaji(l.text) : '',
                                )
                            ).join('\n'),
                          );
                          setRomajiEditOpen((prev) => !prev);
                          setEditOpen(false);
                        }}
                        {...stylex.props(styles.miniPillButton)}
                      >
                        {romajiEditOpen ? t`Cancel` : t`Fix Romaji`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={openStage}
                      {...stylex.props(styles.miniPillButton)}
                    >
                      {t`Stage`}
                    </button>
                  </div>
                </div>

                {lyricLines.length > 0 && isJapaneseSong && (
                  <div {...stylex.props(styles.displayModeRow)}>
                    {(
                      [
                        { id: 'original', label: t`Original` },
                        { id: 'plus_romaji', label: t`+ Romaji` },
                        { id: 'plus_trans', label: t`+ Trans` },
                        { id: 'all', label: t`All 3` },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        aria-pressed={displayMode === mode.id}
                        onClick={() => handleDisplayModeChange(mode.id)}
                        {...stylex.props(
                          styles.modePill,
                          displayMode === mode.id && styles.modePillActive,
                        )}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                )}

                {searchOpen && (
                  <div {...stylex.props(styles.inlineBox)}>
                    <div {...stylex.props(styles.inlineBoxHeader)}>
                      <span>{t`Online lyrics candidates`}</span>
                      <button
                        type="button"
                        onClick={() => setSearchOpen(false)}
                        {...stylex.props(styles.miniPillButton)}
                      >
                        &times;
                      </button>
                    </div>
                    {searching ? (
                      <p
                        {...stylex.props(styles.emptyHint)}
                      >{t`Searching...`}</p>
                    ) : candidates.length === 0 ? (
                      <p {...stylex.props(styles.emptyHint)}>
                        {t`No matching results within ±3s duration.`}
                      </p>
                    ) : (
                      <div {...stylex.props(styles.candidateList)}>
                        {candidates.map((cand, i) => (
                          <div
                            key={`${cand.provider}-${i}`}
                            {...stylex.props(styles.candidateRow)}
                          >
                            <div {...stylex.props(styles.candidateMeta)}>
                              <strong>{cand.title}</strong>
                              <span>
                                {cand.provider.toUpperCase()} ·{' '}
                                {cand.synced ? t`Synced` : t`Plain`}
                                {cand.durationSecs != null
                                  ? ` · ${parseDuration(Math.round(cand.durationSecs))}`
                                  : ''}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                void handleApplyCandidate(cand);
                              }}
                              {...stylex.props(styles.miniPillButton)}
                            >
                              {t`Use`}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {editOpen && (
                  <div {...stylex.props(styles.inlineBox)}>
                    <textarea
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.currentTarget.value)}
                      rows={8}
                      aria-label={t`Edit lyrics`}
                      {...stylex.props(styles.lyricsTextarea)}
                    />
                    <div {...stylex.props(styles.inlineBoxActions)}>
                      <button
                        type="button"
                        onClick={() => {
                          void handleSaveEditedLyrics();
                        }}
                        {...stylex.props(
                          styles.miniPillButton,
                          styles.modePillActive,
                        )}
                      >
                        {t`Save lyrics`}
                      </button>
                    </div>
                  </div>
                )}

                {romajiEditOpen && (
                  <div {...stylex.props(styles.inlineBox)}>
                    <p {...stylex.props(styles.emptyHint)}>
                      {t`One romaji line per lyric line:`}
                    </p>
                    <textarea
                      value={romajiDraft}
                      onChange={(e) => setRomajiDraft(e.currentTarget.value)}
                      rows={8}
                      aria-label={t`Edit romaji`}
                      {...stylex.props(styles.lyricsTextarea)}
                    />
                    <div {...stylex.props(styles.inlineBoxActions)}>
                      <button
                        type="button"
                        onClick={() => {
                          void handleSaveEditedRomaji();
                        }}
                        {...stylex.props(
                          styles.miniPillButton,
                          styles.modePillActive,
                        )}
                      >
                        {t`Save romaji`}
                      </button>
                    </div>
                  </div>
                )}

                {scrollPaused && parsedLyrics?.synced && (
                  <button
                    type="button"
                    onClick={() => {
                      setScrollPaused(false);
                      activeTabLineRef.current?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'center',
                      });
                    }}
                    {...stylex.props(styles.returnLiveBtn)}
                  >
                    {t`Return to live`}
                  </button>
                )}

                {lyricLines.length > 0 ? (
                  <div {...stylex.props(styles.lyricsTabList)}>
                    {lyricLines.map((line, index) => {
                      const isSynced = parsedLyrics?.synced ?? false;
                      const isActive = isSynced && index === activeLyricIndex;
                      const isPast =
                        isSynced &&
                        activeLyricIndex >= 0 &&
                        index < activeLyricIndex;
                      const activeWordIdx =
                        isActive && line.words
                          ? findActiveWordIndex(line.words, positionMs)
                          : -1;
                      const origText = line.text.trim();
                      const rawRomaji = romajiLines[index]?.trim() ?? '';
                      const rawTrans = translationLines[index]?.trim() ?? '';
                      const romajiLine =
                        rawRomaji &&
                        rawRomaji.toLowerCase() !== origText.toLowerCase()
                          ? rawRomaji
                          : '';
                      const transLine =
                        rawTrans &&
                        rawTrans.toLowerCase() !== origText.toLowerCase()
                          ? rawTrans
                          : '';

                      if (!isSynced) {
                        return (
                          <div
                            key={line.index}
                            {...stylex.props(styles.lyricsPlainLine)}
                          >
                            <div>{line.text}</div>
                            {wantsRomaji && romajiLine && (
                              <div {...stylex.props(styles.lyricsSubRomaji)}>
                                {romajiLine}
                              </div>
                            )}
                            {wantsTranslation && transLine && (
                              <div {...stylex.props(styles.lyricsSubTrans)}>
                                {transLine}
                              </div>
                            )}
                          </div>
                        );
                      }

                      return (
                        <button
                          key={`${line.index}-${line.startMs ?? 0}`}
                          ref={isActive ? activeTabLineRef : undefined}
                          type="button"
                          onClick={() => {
                            if (line.startMs != null) {
                              setScrollPaused(false);
                              player.setCurrentTime(line.startMs / 1000);
                            }
                          }}
                          {...stylex.props(
                            styles.lyricsTabLine,
                            isPast && styles.lyricsTabLinePast,
                            isActive && styles.lyricsTabLineActive,
                          )}
                        >
                          <div>
                            {line.isInstrumental ? (
                              <span {...stylex.props(styles.instrumentalBreak)}>
                                • • •
                              </span>
                            ) : isActive &&
                              line.words &&
                              line.words.length > 0 ? (
                              line.words.map((word, wIdx) => (
                                <span
                                  key={`${wIdx}-${word.startMs}`}
                                  {...stylex.props(
                                    wIdx <= activeWordIdx
                                      ? styles.wordSung
                                      : styles.wordUpcoming,
                                  )}
                                >
                                  {word.text}
                                </span>
                              ))
                            ) : (
                              line.text
                            )}
                          </div>
                          {wantsRomaji &&
                            romajiLine &&
                            !line.isInstrumental && (
                              <div {...stylex.props(styles.lyricsSubRomaji)}>
                                {romajiLine}
                              </div>
                            )}
                          {wantsTranslation &&
                            transLine &&
                            !line.isInstrumental && (
                              <div {...stylex.props(styles.lyricsSubTrans)}>
                                {transLine}
                              </div>
                            )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div {...stylex.props(styles.emptyState)}>
                    <Icon name="microphone" size={28} />
                    <p {...stylex.props(styles.emptyTitle)}>
                      {t`No lyrics found`}
                    </p>
                    <p {...stylex.props(styles.emptyHint)}>
                      {config?.lyrics_network_enabled === false
                        ? t`Online lookup is turned off in Appearance settings.`
                        : t`Search LRCLIB/NetEase, add a sidecar .lrc/.elrc/.ttml file, or paste lyrics manually.`}
                    </p>
                    <div {...stylex.props(styles.lyricsToolbarActions)}>
                      <button
                        type="button"
                        onClick={() => {
                          void handleSearchOnline();
                        }}
                        {...stylex.props(
                          styles.miniPillButton,
                          styles.modePillActive,
                        )}
                      >
                        {t`Search online`}
                      </button>
                      <button
                        type="button"
                        onClick={openStage}
                        {...stylex.props(styles.miniPillButton)}
                      >
                        {t`Open Vocal Stage`}
                      </button>
                    </div>
                  </div>
                )}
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
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: '14px',
    lineHeight: '20px',
    textAlign: 'left',
    cursor: 'pointer',
  },
  lyricsTabLinePast: {
    color: 'var(--md-sys-color-on-surface-variant)',
    opacity: 0.62,
  },
  lyricsTabLineActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-primary-container)',
      ':hover': 'var(--md-sys-color-primary-container)',
    },
    color: 'var(--md-sys-color-on-primary-container)',
    fontWeight: 700,
    opacity: 1,
  },
  lyricsToolbarActions: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '4px',
  },
  displayModeRow: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '4px',
  },
  modePill: {
    height: '24px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'var(--md-sys-color-surface-container)',
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  modePillActive: {
    backgroundColor: 'var(--md-sys-color-secondary-container)',
    color: 'var(--md-sys-color-on-secondary-container)',
  },
  inlineBox: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '8px',
    padding: '10px',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--md-sys-color-surface-container)',
  },
  inlineBoxHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 650,
  },
  inlineBoxActions: {
    display: 'flex',
    justifyContent: 'flex-end',
    columnGap: '6px',
  },
  candidateList: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '6px',
    maxHeight: '200px',
    overflowY: 'auto',
  },
  candidateRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '8px',
    padding: '6px 8px',
    borderRadius: 'var(--radius-sm)',
    backgroundColor: 'var(--md-sys-color-surface-container-low)',
  },
  candidateMeta: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  lyricsTextarea: {
    width: '100%',
    padding: '8px',
    borderRadius: 'var(--radius-sm)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'var(--md-sys-color-outline-variant)',
    backgroundColor: 'var(--md-sys-color-surface-container-low)',
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: '12px',
    resize: 'vertical',
  },
  returnLiveBtn: {
    alignSelf: 'center',
    position: 'sticky',
    top: '4px',
    zIndex: 4,
    height: '28px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'var(--md-sys-color-primary)',
    color: 'var(--md-sys-color-on-primary)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 700,
    cursor: 'pointer',
    boxShadow: 'var(--elevation-1)',
  },
  instrumentalBreak: {
    letterSpacing: '2px',
    opacity: 0.65,
  },
  wordSung: {
    color: 'var(--md-sys-color-primary)',
    fontWeight: 800,
  },
  wordUpcoming: {
    opacity: 0.68,
  },
  lyricsSubRomaji: {
    marginTop: '2px',
    fontSize: '12px',
    lineHeight: '17px',
    opacity: 0.85,
  },
  lyricsSubTrans: {
    marginTop: '2px',
    fontSize: '12px',
    lineHeight: '17px',
    opacity: 0.72,
    fontStyle: 'italic',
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
