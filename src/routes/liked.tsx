import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';

import CollectionTrackList from '../components/CollectionTrackList';
import Icon from '../components/Icon';
import Scrollable from '../elements/Scrollable';
import View from '../elements/View';
import { useLikedTracks } from '../hooks/useLikedTracks';
import player from '../lib/player';
import { allPlaylistsQuery, allTracksQuery, configQuery } from '../lib/queries';
import type { QueueOrigin } from '../types/museeks';

type LikedSortMode = 'recent' | 'title' | 'artist';

export const Route = createFileRoute('/liked')({
  component: ViewLiked,
});

function ViewLiked() {
  const { t } = useLingui();
  const config = useSuspenseQuery(configQuery).data;
  const { data: tracks = [] } = useQuery(allTracksQuery);
  const { data: playlists = [] } = useQuery(allPlaylistsQuery);
  const { likedIds, likedAtMap } = useLikedTracks();
  const [sortMode, setSortMode] = useState<LikedSortMode>('recent');

  const likedTracks = useMemo(() => {
    const base = tracks.filter((track) => likedIds.has(track.id));
    if (sortMode === 'title') {
      return [...base].sort((a, b) => a.title.localeCompare(b.title));
    }
    if (sortMode === 'artist') {
      return [...base].sort((a, b) =>
        a.artists.join(', ').localeCompare(b.artists.join(', ')),
      );
    }
    return [...base].sort(
      (a, b) => (likedAtMap.get(b.id) ?? 0) - (likedAtMap.get(a.id) ?? 0),
    );
  }, [tracks, likedIds, likedAtMap, sortMode]);

  const queueOrigin = useMemo(
    () => ({ type: 'library' }) satisfies QueueOrigin,
    [],
  );

  const handlePlay = useCallback(() => {
    if (likedTracks.length === 0) return;
    void player.start(likedTracks, likedTracks[0].id, queueOrigin);
  }, [likedTracks, queueOrigin]);

  const handleShuffle = useCallback(() => {
    if (likedTracks.length === 0) return;
    const shuffled = [...likedTracks].sort(() => Math.random() - 0.5);
    void player.start(shuffled, shuffled[0].id, queueOrigin);
  }, [likedTracks, queueOrigin]);

  const cycleSort = useCallback(() => {
    setSortMode((prev) =>
      prev === 'recent' ? 'title' : prev === 'title' ? 'artist' : 'recent',
    );
  }, []);

  const sortLabel =
    sortMode === 'recent'
      ? t`Recent`
      : sortMode === 'title'
        ? t`Title`
        : t`Artist`;

  return (
    <View>
      <div {...stylex.props(styles.page)}>
        <Scrollable>
          <section {...stylex.props(styles.hero)}>
            <div {...stylex.props(styles.coverCard)} aria-hidden="true">
              <div {...stylex.props(styles.coverTopBadge)}>
                <svg
                  viewBox="0 0 24 24"
                  width="24"
                  height="24"
                  fill="currentColor"
                >
                  <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                </svg>
              </div>
              <div {...stylex.props(styles.coverDecorHeart)}>
                <svg
                  viewBox="0 0 24 24"
                  width="96"
                  height="96"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                >
                  <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                </svg>
              </div>
              <div {...stylex.props(styles.coverLabel)}>{t`Liked`}</div>
            </div>

            <div {...stylex.props(styles.heroMeta)}>
              <span {...stylex.props(styles.eyebrow)}>{t`Playlist`}</span>
              <h1 {...stylex.props(styles.title)}>{t`LIKED`}</h1>
              <p {...stylex.props(styles.count)}>
                {plural(likedTracks.length, {
                  one: '# song',
                  other: '# songs',
                })}
              </p>

              <div {...stylex.props(styles.actions)}>
                <button
                  type="button"
                  onClick={handlePlay}
                  disabled={likedTracks.length === 0}
                  {...stylex.props(styles.playPill)}
                >
                  <Icon name="play" size={16} />
                  <span>{t`Play`}</span>
                </button>
                <button
                  type="button"
                  onClick={handleShuffle}
                  disabled={likedTracks.length === 0}
                  title={t`Shuffle`}
                  aria-label={t`Shuffle`}
                  {...stylex.props(styles.iconCircle)}
                >
                  <Icon name="shuffle" size={16} />
                </button>
                <button
                  type="button"
                  onClick={cycleSort}
                  title={t`Change sort order`}
                  {...stylex.props(styles.sortPill)}
                >
                  <Icon name="sort" size={16} />
                  <span>{sortLabel}</span>
                </button>
              </div>
            </div>
          </section>

          {likedTracks.length === 0 ? (
            <div {...stylex.props(styles.emptyState)}>
              <p {...stylex.props(styles.emptyText)}>
                {t`You have no liked songs yet. Tap ♥ on a song to add it.`}
              </p>
            </div>
          ) : (
            <CollectionTrackList
              tracks={likedTracks}
              queueOrigin={queueOrigin}
              playlists={playlists}
              tracksDensity={config.track_view_density}
              showCover={true}
              showAlbumColumn={true}
              groupByDisc={false}
              searchPlaceholder={t`Search liked songs`}
            />
          )}
        </Scrollable>
      </div>
    </View>
  );
}

const styles = stylex.create({
  page: {
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: 'var(--md-sys-color-surface-container-low)',
    color: 'var(--md-sys-color-on-surface)',
  },
  hero: {
    display: 'flex',
    alignItems: 'flex-end',
    columnGap: '24px',
    rowGap: '16px',
    flexWrap: 'wrap',
    paddingTop: '24px',
    paddingBottom: '20px',
    paddingInline: '24px',
  },
  coverCard: {
    position: 'relative',
    overflow: 'hidden',
    width: '196px',
    height: '196px',
    borderRadius: '16px',
    flexShrink: 0,
    backgroundImage: 'linear-gradient(145deg, #c73276 0%, #8f1d56 100%)',
    color: '#ffffff',
    boxShadow: '0 16px 36px rgba(0, 0, 0, 0.35)',
    display: 'flex',
    alignItems: 'flex-end',
    padding: '16px',
  },
  coverTopBadge: {
    position: 'absolute',
    top: '16px',
    left: '16px',
    width: '44px',
    height: '44px',
    borderRadius: '12px',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#ffd8ea',
  },
  coverDecorHeart: {
    position: 'absolute',
    top: '-10px',
    right: '-12px',
    color: 'rgba(255, 255, 255, 0.16)',
    pointerEvents: 'none',
  },
  coverLabel: {
    position: 'relative',
    zIndex: 1,
    paddingLeft: '10px',
    borderLeftWidth: '3px',
    borderLeftStyle: 'solid',
    borderLeftColor: '#ffffff',
    fontFamily: 'var(--font-display)',
    fontSize: '26px',
    lineHeight: 1.05,
    fontWeight: 800,
  },
  heroMeta: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '8px',
    minWidth: 0,
  },
  eyebrow: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  title: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'clamp(32px, 4vw, 48px)',
    lineHeight: 1.04,
    fontWeight: 850,
    fontVariationSettings: '"wdth" 118, "ROND" 45, "opsz" 60',
  },
  count: {
    margin: 0,
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-title-medium-size)',
    fontWeight: 600,
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '10px',
    marginTop: '4px',
  },
  playPill: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '8px',
    height: '40px',
    paddingInline: '22px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'var(--md-sys-color-primary)',
    color: 'var(--md-sys-color-on-primary)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 700,
    cursor: 'pointer',
    opacity: {
      default: 1,
      ':disabled': 0.38,
    },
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
      default: 'var(--md-sys-color-surface-container)',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
    color: 'var(--md-sys-color-on-surface)',
    cursor: 'pointer',
    opacity: {
      default: 1,
      ':disabled': 0.38,
    },
  },
  sortPill: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '8px',
    height: '40px',
    paddingInline: '16px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container)',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  emptyState: {
    paddingBlock: '56px',
    paddingInline: '24px',
    textAlign: 'center',
  },
  emptyText: {
    margin: 0,
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
});
