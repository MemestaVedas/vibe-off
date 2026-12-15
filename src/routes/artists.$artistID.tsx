import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useCallback, useMemo, useRef } from 'react';

import AlbumCard from '../components/AlbumCard';
import CollectionHero from '../components/CollectionHero';
import CollectionTrackList from '../components/CollectionTrackList';
import SongDnaGraph from '../components/SongDnaGraph';
import Scrollable from '../elements/Scrollable';
import View from '../elements/View';
import * as ViewMessage from '../elements/ViewMessage';
import useCover from '../hooks/useCover';
import useCoverPalette, { heroPaletteToStyle } from '../hooks/useCoverPalette';
import usePlayingTrack from '../hooks/usePlayingTrack';
import { precacheFavouriteArtist } from '../lib/app-cache';
import DatabaseBridge from '../lib/bridge-database';
import { formatArtistName } from '../lib/display-name';
import { resolveFontExpression } from '../lib/font-expression';
import { buildArtists } from '../lib/library-collections';
import player from '../lib/player';
import {
  allPlaylistsQuery,
  allTracksQuery,
  configQuery,
  favouriteArtistsQuery,
  unitFontProfilesQuery,
} from '../lib/queries';
import type { QueueOrigin } from '../types/museeks';

export const Route = createFileRoute('/artists/$artistID')({
  component: ViewArtistDetails,
});

function ViewArtistDetails() {
  const { artistID } = Route.useParams();
  const { t } = useLingui();
  const navigate = useNavigate();
  const rqClient = useQueryClient();
  const config = useSuspenseQuery(configQuery).data;
  const { data: tracks = [] } = useQuery(allTracksQuery);
  const { data: playlists = [] } = useQuery(allPlaylistsQuery);
  const { data: favouriteArtists = [] } = useQuery(favouriteArtistsQuery);
  const { data: unitProfiles = [] } = useQuery(unitFontProfilesQuery);
  const playingTrack = usePlayingTrack();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const artist = useMemo(() => {
    const artists = buildArtists(tracks);
    return artists.find((item) => item.name === artistID) ?? null;
  }, [tracks, artistID]);

  const coverUrl = useCover(artist?.coverTrack ?? null);
  const { heroPalette } = useCoverPalette(coverUrl);
  const heroStyle = useMemo(
    () => heroPaletteToStyle(heroPalette),
    [heroPalette],
  );

  const isFavourited =
    artist != null &&
    favouriteArtists.some((fav) => fav.artist_name === artist.name);

  const toggleFav = useMutation({
    mutationFn: async () => {
      if (!artist) return false;
      const next = await DatabaseBridge.toggleFavouriteArtist(artist.name);
      if (next) {
        await precacheFavouriteArtist(artist.name, artist.tracks);
      }
      return next;
    },
    onSuccess: async () => {
      await rqClient.invalidateQueries({
        queryKey: favouriteArtistsQuery.queryKey,
      });
    },
  });

  const heroFontStyle = useMemo(() => {
    if (!artist) return undefined;
    const expr = resolveFontExpression({
      artist: artist.name,
      unitProfiles,
    });
    return {
      fontWeight: expr.fontWeight,
      fontVariationSettings: expr.fontVariationSettings,
    };
  }, [artist, unitProfiles]);

  const queueOrigin = useMemo(
    () => ({ type: 'artist', artistID }) satisfies QueueOrigin,
    [artistID],
  );

  const handlePlay = useCallback(() => {
    if (!artist || artist.tracks.length === 0) return;
    void player.start(artist.tracks, artist.tracks[0].id, queueOrigin);
  }, [artist, queueOrigin]);

  const handleShuffle = useCallback(() => {
    if (!artist || artist.tracks.length === 0) return;
    const shuffled = [...artist.tracks].sort(() => Math.random() - 0.5);
    void player.start(shuffled, shuffled[0].id, queueOrigin);
  }, [artist, queueOrigin]);

  const handleSearchClick = useCallback(() => {
    searchInputRef.current?.focus();
    searchInputRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }, []);

  if (!artist) {
    return (
      <View>
        <ViewMessage.Notice>
          <p>{t`Artist not found`}</p>
          <ViewMessage.Sub>
            <Link to="/artists" {...stylex.props(styles.fallbackLink)}>
              {t`Back to artists`}
            </Link>
          </ViewMessage.Sub>
        </ViewMessage.Notice>
      </View>
    );
  }

  const albumCountText = plural(artist.albumCount, {
    one: '# album',
    other: '# albums',
  });
  const songCountText = plural(artist.trackCount, {
    one: '# song',
    other: '# songs',
  });

  return (
    <View>
      <div style={heroStyle} {...stylex.props(styles.surface)}>
        <Scrollable>
          <CollectionHero
            variant="artist"
            eyebrow={t`Artist`}
            title={formatArtistName(
              artist,
              config.metadata_display_mode ?? 'original_romaji',
            )}
            summaryText={`${albumCountText} · ${songCountText}`}
            coverTracks={[artist.coverTrack]}
            fallbackIcon="microphone"
            onBack={() => {
              void navigate({ to: '/artists' });
            }}
            onPlay={handlePlay}
            onShuffle={handleShuffle}
            onSearchClick={handleSearchClick}
            titleStyle={heroFontStyle}
            extraActions={
              <button
                type="button"
                onClick={() => toggleFav.mutate()}
                title={
                  isFavourited
                    ? t`Favourited & cached in app folder`
                    : t`Favourite artist & cache in app folder`
                }
                aria-pressed={isFavourited}
                {...stylex.props(
                  styles.favPill,
                  isFavourited && styles.favPillActive,
                )}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="15"
                  height="15"
                  fill={isFavourited ? 'currentColor' : 'none'}
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                </svg>
                <span>
                  {isFavourited ? t`Favourited` : t`Favourite & Cache`}
                </span>
              </button>
            }
          />

          <CollectionTrackList
            tracks={artist.tracks}
            queueOrigin={queueOrigin}
            playlists={playlists}
            tracksDensity={config.track_view_density}
            showCover={true}
            showAlbumColumn={true}
            groupByDisc={false}
            searchPlaceholder={t`Search this artist's songs`}
            searchInputRef={searchInputRef}
          />

          {artist.albums.length > 0 && (
            <section {...stylex.props(styles.albumsSection)}>
              <h2 {...stylex.props(styles.sectionHeading)}>{t`Albums`}</h2>
              <div {...stylex.props(styles.albumsGrid)}>
                {artist.albums.map((album) => (
                  <AlbumCard key={album.id} album={album} />
                ))}
              </div>
            </section>
          )}

          <div {...stylex.props(styles.dnaSection)}>
            <SongDnaGraph
              focusArtist={artist.name}
              currentTrack={playingTrack}
              allTracks={tracks}
            />
          </div>
        </Scrollable>
      </div>
    </View>
  );
}

const styles = stylex.create({
  surface: {
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor:
      'var(--hero-bg, var(--md-sys-color-surface-container-low))',
    color: 'var(--hero-fg, var(--md-sys-color-on-surface))',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-ambient)',
  },
  fallbackLink: {
    color: 'var(--md-sys-color-primary)',
    textDecorationLine: 'none',
  },
  albumsSection: {
    paddingTop: '4px',
    paddingBottom: '28px',
    paddingInline: '24px',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '14px',
  },
  dnaSection: {
    paddingInline: '24px',
    paddingBottom: '28px',
  },
  sectionHeading: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'var(--md-sys-typescale-title-large-size)',
    lineHeight: 'var(--md-sys-typescale-title-large-line-height)',
    fontWeight: 700,
    color: 'var(--hero-fg, var(--md-sys-color-on-surface))',
  },
  albumsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(164px, 1fr))',
    rowGap: '14px',
    columnGap: '14px',
  },
  favPill: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '7px',
    height: '40px',
    paddingInline: '16px',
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
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 650,
    cursor: 'pointer',
  },
  favPillActive: {
    backgroundColor: {
      default: 'var(--hero-play-bg, var(--md-sys-color-primary))',
      ':hover': 'var(--hero-play-bg, var(--md-sys-color-primary))',
    },
    color: 'var(--hero-play-fg, var(--md-sys-color-on-primary))',
  },
});
