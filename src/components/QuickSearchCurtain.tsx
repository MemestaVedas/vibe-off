import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import {
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Config, Track } from '../generated/typings';
import useCover from '../hooks/useCover';
import ConfigBridge from '../lib/bridge-config';
import {
  formatAlbumArtist,
  formatAlbumName,
  formatArtistName,
  formatTrackAlbum,
  formatTrackArtists,
  formatTrackTitle,
} from '../lib/display-name';
import {
  type AlbumSummary,
  type ArtistSummary,
  buildAlbums,
  buildArtists,
} from '../lib/library-collections';
import player from '../lib/player';
import { allTracksQuery, configQuery } from '../lib/queries';
import { type QuickSearchCategory, runQuickSearch } from '../lib/quick-search';
import useUIStore from '../lib/ui-store';
import Icon from './Icon';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  interimResults: boolean;
  continuous: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type CurtainItem =
  | { kind: 'song'; key: string; track: Track; matchKind: string }
  | { kind: 'artist'; key: string; artist: ArtistSummary; matchKind: string }
  | { kind: 'album'; key: string; album: AlbumSummary; matchKind: string };

function SongThumb({ track }: { track: Track }) {
  const coverUrl = useCover(track);
  if (coverUrl) {
    return (
      <img
        src={coverUrl}
        alt=""
        draggable={false}
        {...stylex.props(styles.itemThumb)}
      />
    );
  }
  return (
    <div {...stylex.props(styles.itemThumbFallback)} aria-hidden="true">
      <Icon name="musicalNotes" size={16} />
    </div>
  );
}

/**
 * Top-anchored Gemini / Google Search "Living Flow" quick-search curtain
 * triggered by pressing `/`. Supports live voice input, fuzzy spaced-letter
 * matching, first-time onboarding tip, and strict Songs -> Artists -> Albums cascade.
 */
export default function QuickSearchCurtain() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const rqClient = useQueryClient();

  const open = useUIStore((state) => state.quickSearchOpen);
  const close = useUIStore((state) => state.closeQuickSearch);

  const config = useSuspenseQuery(configQuery).data;
  const displayMode = config.metadata_display_mode ?? 'original_romaji';
  const { data: tracks = [] } = useQuery(allTracksQuery);

  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const artists = useMemo(() => buildArtists(tracks), [tracks]);
  const albums = useMemo(() => buildAlbums(tracks), [tracks]);

  const results = useMemo(
    () => runQuickSearch(query, tracks, artists, albums, 18),
    [query, tracks, artists, albums],
  );

  const markHintSeen = useCallback(async () => {
    if (config.quick_search_hint_seen) return;
    rqClient.setQueryData<Config>(configQuery.queryKey, (prev) =>
      prev ? { ...prev, quick_search_hint_seen: true } : prev,
    );
    await ConfigBridge.set('quick_search_hint_seen', true);
  }, [config.quick_search_hint_seen, rqClient]);

  const stopVoice = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    setListening(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopVoice();
      return;
    }

    setVoiceError(null);
    setActiveIndex(0);
    setShowAll(false);
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(id);
  }, [open, stopVoice]);

  const startVoice = useCallback(() => {
    if (listening) {
      stopVoice();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const RecognitionCtor =
      win.SpeechRecognition ?? win.webkitSpeechRecognition;

    if (!RecognitionCtor) {
      setVoiceError(
        t`Voice search is not supported in this WebView; type your query instead.`,
      );
      return;
    }

    setVoiceError(null);
    void markHintSeen();

    try {
      const recognition = new RecognitionCtor();
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.lang = navigator.language || 'en-US';

      recognition.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i++) {
          parts.push(event.results[i][0]?.transcript ?? '');
        }
        const transcript = parts.join(' ').trim();
        if (transcript) {
          setQuery(transcript);
          setActiveIndex(0);
        }
      };

      recognition.onerror = (event) => {
        setListening(false);
        recognitionRef.current = null;
        if (
          event.error === 'not-allowed' ||
          event.error === 'service-not-allowed'
        ) {
          setVoiceError(t`Microphone permission was denied.`);
        } else if (event.error !== 'aborted') {
          setVoiceError(t`Could not capture voice input. Try typing instead.`);
        }
      };

      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      setVoiceError(t`Could not start voice search.`);
    }
  }, [listening, markHintSeen, stopVoice, t]);

  const visibleItems: CurtainItem[] = useMemo(() => {
    const out: CurtainItem[] = [];
    const include = (cat: QuickSearchCategory) =>
      showAll || results.primaryCategory === cat;

    if (include('songs')) {
      for (const m of results.songs) {
        out.push({
          kind: 'song',
          key: `song:${m.item.id}`,
          track: m.item,
          matchKind: m.matchKind,
        });
      }
    }
    if (include('artists')) {
      for (const m of results.artists) {
        out.push({
          kind: 'artist',
          key: `artist:${m.item.name}`,
          artist: m.item,
          matchKind: m.matchKind,
        });
      }
    }
    if (include('albums')) {
      for (const m of results.albums) {
        out.push({
          kind: 'album',
          key: `album:${m.item.id}`,
          album: m.item,
          matchKind: m.matchKind,
        });
      }
    }

    return out;
  }, [results, showAll]);

  const hasHiddenCategories = useMemo(() => {
    const nonEmptyCount =
      Number(results.songs.length > 0) +
      Number(results.artists.length > 0) +
      Number(results.albums.length > 0);
    return nonEmptyCount > 1;
  }, [results]);

  const activateItem = useCallback(
    (item: CurtainItem) => {
      void markHintSeen();
      if (item.kind === 'song') {
        void player.start([item.track], item.track.id, { type: 'library' });
      } else if (item.kind === 'artist') {
        void navigate({
          to: '/artists/$artistID',
          params: { artistID: item.artist.name },
        });
      } else {
        void navigate({
          to: '/albums/$albumID',
          params: { albumID: item.album.id },
        });
      }
      close();
    },
    [close, markHintSeen, navigate],
  );

  const onInputKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) =>
          visibleItems.length > 0 ? (prev + 1) % visibleItems.length : 0,
        );
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) =>
          visibleItems.length > 0
            ? (prev - 1 + visibleItems.length) % visibleItems.length
            : 0,
        );
        return;
      }
      if (event.key === 'Enter' && visibleItems[activeIndex]) {
        event.preventDefault();
        activateItem(visibleItems[activeIndex]);
      }
    },
    [activateItem, activeIndex, close, visibleItems],
  );

  if (!open) {
    return null;
  }

  const categoryLabel =
    results.primaryCategory === 'songs'
      ? t`Songs`
      : results.primaryCategory === 'artists'
        ? t`Artists`
        : results.primaryCategory === 'albums'
          ? t`Albums`
          : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t`Quick search`}
      onClick={close}
      {...stylex.props(styles.backdrop)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        {...stylex.props(styles.curtain)}
      >
        <div
          aria-hidden="true"
          {...stylex.props(
            styles.livingFlowEdge,
            listening && styles.livingFlowEdgeListening,
          )}
        />

        <div {...stylex.props(styles.inputRow)}>
          <span {...stylex.props(styles.searchLead)} aria-hidden="true">
            <Icon name="search" size={20} />
          </span>

          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              const val = e.currentTarget.value;
              setQuery(val);
              setActiveIndex(0);
              if (val.trim().length > 0) {
                void markHintSeen();
              }
            }}
            onKeyDown={onInputKeyDown}
            placeholder={t`Search songs, artists, or albums…`}
            aria-label={t`Quick search input`}
            spellCheck={false}
            {...stylex.props(styles.input)}
          />

          {query.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
              title={t`Clear search`}
              aria-label={t`Clear search`}
              {...stylex.props(styles.iconButton)}
            >
              &times;
            </button>
          )}

          {config.quick_search_mic_enabled && (
            <button
              type="button"
              onClick={startVoice}
              title={listening ? t`Stop listening` : t`Voice search`}
              aria-label={listening ? t`Stop listening` : t`Voice search`}
              aria-pressed={listening}
              {...stylex.props(
                styles.micButton,
                listening && styles.micButtonActive,
              )}
            >
              <Icon name="microphone" size={16} />
              {listening && (
                <span {...stylex.props(styles.micListeningText)}>
                  {t`Listening…`}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={close}
            aria-label={t`Close quick search`}
            {...stylex.props(styles.escBadge)}
          >
            Esc
          </button>
        </div>

        {!config.quick_search_hint_seen && (
          <div {...stylex.props(styles.hintBanner)}>
            <span {...stylex.props(styles.hintText)}>
              {config.quick_search_mic_enabled
                ? t`Tip: Type or tap the mic to quickly search songs, artists, or albums.`
                : t`Tip: Type to quickly search songs, artists, or albums.`}
            </span>
            <button
              type="button"
              onClick={() => void markHintSeen()}
              {...stylex.props(styles.hintDismiss)}
            >
              {t`Got it`}
            </button>
          </div>
        )}

        {voiceError != null && (
          <div role="status" {...stylex.props(styles.voiceNotice)}>
            {voiceError}
          </div>
        )}

        {query.trim().length > 0 && (
          <div {...stylex.props(styles.resultsSection)}>
            <div {...stylex.props(styles.resultsHeader)}>
              <span {...stylex.props(styles.resultsHeading)}>
                {showAll
                  ? t`All matches`
                  : (categoryLabel ?? t`No matches found`)}
              </span>

              {hasHiddenCategories && (
                <button
                  type="button"
                  onClick={() => setShowAll((prev) => !prev)}
                  {...stylex.props(
                    styles.showAllPill,
                    showAll && styles.showAllPillActive,
                  )}
                >
                  {showAll ? t`Cascade only` : t`Show all`}
                </button>
              )}
            </div>

            {visibleItems.length === 0 ? (
              <p {...stylex.props(styles.emptyResults)}>
                {t`No matching songs, artists, or albums for "${query.trim()}".`}
              </p>
            ) : (
              <ul role="listbox" {...stylex.props(styles.resultList)}>
                {visibleItems.map((item, idx) => {
                  const isActive = idx === activeIndex;
                  if (item.kind === 'song') {
                    return (
                      <li key={item.key} {...stylex.props(styles.resultLi)}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => activateItem(item)}
                          {...stylex.props(
                            styles.resultRow,
                            isActive && styles.resultRowActive,
                          )}
                        >
                          <SongThumb track={item.track} />
                          <div {...stylex.props(styles.resultMeta)}>
                            <span {...stylex.props(styles.resultTitle)}>
                              {formatTrackTitle(item.track, displayMode)}
                            </span>
                            <span {...stylex.props(styles.resultSub)}>
                              {formatTrackArtists(item.track, displayMode)} ·{' '}
                              {formatTrackAlbum(item.track, displayMode)}
                            </span>
                          </div>
                          <span {...stylex.props(styles.kindTag)}>
                            {item.matchKind === 'fuzzy'
                              ? t`Song · Fuzzy`
                              : t`Song`}
                          </span>
                        </button>
                      </li>
                    );
                  }

                  if (item.kind === 'artist') {
                    return (
                      <li key={item.key} {...stylex.props(styles.resultLi)}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => activateItem(item)}
                          {...stylex.props(
                            styles.resultRow,
                            isActive && styles.resultRowActive,
                          )}
                        >
                          <div
                            {...stylex.props(styles.itemThumbFallback)}
                            aria-hidden="true"
                          >
                            <Icon name="microphone" size={16} />
                          </div>
                          <div {...stylex.props(styles.resultMeta)}>
                            <span {...stylex.props(styles.resultTitle)}>
                              {formatArtistName(item.artist, displayMode)}
                            </span>
                            <span {...stylex.props(styles.resultSub)}>
                              {t`${item.artist.trackCount} songs · ${item.artist.albumCount} albums`}
                            </span>
                          </div>
                          <span {...stylex.props(styles.kindTag)}>
                            {item.matchKind === 'fuzzy'
                              ? t`Artist · Fuzzy`
                              : t`Artist`}
                          </span>
                        </button>
                      </li>
                    );
                  }

                  return (
                    <li key={item.key} {...stylex.props(styles.resultLi)}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => activateItem(item)}
                        {...stylex.props(
                          styles.resultRow,
                          isActive && styles.resultRowActive,
                        )}
                      >
                        <SongThumb track={item.album.coverTrack} />
                        <div {...stylex.props(styles.resultMeta)}>
                          <span {...stylex.props(styles.resultTitle)}>
                            {formatAlbumName(item.album, displayMode)}
                          </span>
                          <span {...stylex.props(styles.resultSub)}>
                            {formatAlbumArtist(item.album, displayMode)} ·{' '}
                            {item.album.trackCount} {t`songs`}
                          </span>
                        </div>
                        <span {...stylex.props(styles.kindTag)}>
                          {item.matchKind === 'fuzzy'
                            ? t`Album · Fuzzy`
                            : t`Album`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const curtainDrop = stylex.keyframes({
  from: { opacity: 0, transform: 'translateY(-18px)' },
  to: { opacity: 1, transform: 'translateY(0px)' },
});

const livingFlowSlide = stylex.keyframes({
  '0%': { backgroundPosition: '0% 50%' },
  '50%': { backgroundPosition: '100% 50%' },
  '100%': { backgroundPosition: '0% 50%' },
});

const styles = stylex.create({
  backdrop: {
    position: 'fixed',
    inset: 0,
    zIndex: 95,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    paddingTop: '12px',
    paddingInline: '20px',
    backgroundColor: 'rgba(10, 10, 14, 0.54)',
    backdropFilter: 'blur(8px)',
  },
  curtain: {
    position: 'relative',
    width: 'min(720px, 100%)',
    maxHeight: '78vh',
    display: 'flex',
    flexDirection: 'column',
    borderRadius: 'var(--radius-xl)',
    overflow: 'hidden',
    backgroundColor: 'var(--md-sys-color-surface-container)',
    boxShadow: '0 24px 64px rgba(0, 0, 0, 0.58)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 55%, transparent)',
    animationName: {
      default: curtainDrop,
      '@media (prefers-reduced-motion: reduce)': 'none',
    },
    animationDuration: '190ms',
    animationTimingFunction: 'cubic-bezier(0.2, 0, 0, 1)',
  },
  livingFlowEdge: {
    height: '4px',
    width: '100%',
    flexShrink: 0,
    backgroundImage:
      'linear-gradient(90deg, var(--md-sys-color-energy-start), var(--md-sys-color-primary), var(--md-sys-color-energy-end), var(--md-sys-color-tertiary), var(--md-sys-color-energy-start))',
    backgroundSize: '200% 100%',
    animationName: {
      default: livingFlowSlide,
      '@media (prefers-reduced-motion: reduce)': 'none',
    },
    animationDuration: '4.5s',
    animationTimingFunction: 'linear',
    animationIterationCount: 'infinite',
  },
  livingFlowEdgeListening: {
    height: '5px',
    animationDuration: '1.6s',
  },
  inputRow: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '10px',
    paddingBlock: '12px',
    paddingInline: '16px',
    borderBottomWidth: '1px',
    borderBottomStyle: 'solid',
    borderBottomColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 35%, transparent)',
  },
  searchLead: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'var(--md-sys-color-primary)',
    flexShrink: 0,
  },
  input: {
    flexGrow: 1,
    minWidth: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-title-medium-size)',
    lineHeight: 'var(--md-sys-typescale-title-medium-line-height)',
    fontWeight: 500,
    outlineStyle: 'none',
  },
  iconButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '28px',
    height: '28px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container-highest)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    fontSize: '18px',
    cursor: 'pointer',
    flexShrink: 0,
  },
  micButton: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '6px',
    height: '32px',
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
    flexShrink: 0,
  },
  micButtonActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-primary)',
      ':hover': 'var(--md-sys-color-primary)',
    },
    color: 'var(--md-sys-color-on-primary)',
  },
  micListeningText: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 650,
  },
  escBadge: {
    height: '26px',
    paddingInline: '8px',
    borderRadius: 'var(--radius-sm)',
    borderWidth: 0,
    backgroundColor: 'var(--md-sys-color-surface-container-high)',
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
    flexShrink: 0,
  },
  hintBanner: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '12px',
    paddingBlock: '10px',
    paddingInline: '16px',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-primary-container) 36%, transparent)',
    color: 'var(--md-sys-color-on-surface)',
  },
  hintText: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
  },
  hintDismiss: {
    borderWidth: 0,
    borderRadius: 'var(--radius-pill)',
    height: '28px',
    paddingInline: '12px',
    backgroundColor: 'var(--md-sys-color-primary)',
    color: 'var(--md-sys-color-on-primary)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 650,
    cursor: 'pointer',
    flexShrink: 0,
  },
  voiceNotice: {
    paddingBlock: '8px',
    paddingInline: '16px',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-error) 14%, transparent)',
    color: 'var(--md-sys-color-error)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
  },
  resultsSection: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    overflow: 'hidden',
  },
  resultsHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBlock: '8px',
    paddingInline: '16px',
  },
  resultsHeading: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 700,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  showAllPill: {
    height: '26px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'var(--md-sys-color-surface-container-high)',
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  showAllPillActive: {
    backgroundColor: 'var(--md-sys-color-primary-container)',
    color: 'var(--md-sys-color-on-primary-container)',
  },
  emptyResults: {
    margin: 0,
    paddingBlock: '22px',
    paddingInline: '16px',
    textAlign: 'center',
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
  },
  resultList: {
    margin: 0,
    paddingTop: '4px',
    paddingBottom: '10px',
    paddingInline: '8px',
    listStyle: 'none',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '2px',
  },
  resultLi: {
    display: 'flex',
  },
  resultRow: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    columnGap: '12px',
    paddingBlock: '8px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-md)',
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--md-sys-color-on-surface)',
    textAlign: 'left',
    cursor: 'pointer',
  },
  resultRowActive: {
    backgroundColor: 'var(--md-sys-color-surface-container-high)',
  },
  itemThumb: {
    width: '36px',
    height: '36px',
    borderRadius: 'var(--radius-sm)',
    objectFit: 'cover',
    flexShrink: 0,
  },
  itemThumbFallback: {
    width: '36px',
    height: '36px',
    borderRadius: 'var(--radius-sm)',
    backgroundColor: 'var(--md-sys-color-surface-container-highest)',
    color: 'var(--md-sys-color-on-surface-variant)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  resultMeta: {
    flexGrow: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: '2px',
  },
  resultTitle: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    fontWeight: 600,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  resultSub: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  kindTag: {
    flexShrink: 0,
    paddingBlock: '3px',
    paddingInline: '8px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-surface-container-highest)',
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
  },
});
