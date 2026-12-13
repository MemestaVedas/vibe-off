import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useCallback, useMemo, useRef } from 'react';

import AlbumCard from '../components/AlbumCard';
import CollectionHero from '../components/CollectionHero';
import CollectionTrackList from '../components/CollectionTrackList';
import Scrollable from '../elements/Scrollable';
import View from '../elements/View';
import * as ViewMessage from '../elements/ViewMessage';
import useCover from '../hooks/useCover';
import useCoverPalette, { heroPaletteToStyle } from '../hooks/useCoverPalette';
import { buildArtists } from '../lib/library-collections';
import player from '../lib/player';
import { allPlaylistsQuery, allTracksQuery, configQuery } from '../lib/queries';
import type { QueueOrigin } from '../types/museeks';

export const Route = createFileRoute('/artists/$artistID')({
  component: ViewArtistDetails,
});

export default function ViewArtistDetails() {
  const { artistID } = Route.useParams();
  const { t } = useLingui();
  const navigate = useNavigate();
  const config = useSuspenseQuery(configQuery).data;
  const { data: tracks = [] } = useQuery(allTracksQuery);
  const { data: playlists = [] } = useQuery(allPlaylistsQuery);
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
            title={artist.name}
            summaryText={`${albumCountText} · ${songCountText}`}
            coverTracks={[artist.coverTrack]}
            fallbackIcon="microphone"
            onBack={() => {
              void navigate({ to: '/artists' });
            }}
            onPlay={handlePlay}
            onShuffle={handleShuffle}
            onSearchClick={handleSearchClick}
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
});
