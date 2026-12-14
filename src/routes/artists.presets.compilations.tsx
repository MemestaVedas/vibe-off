import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useMemo } from 'react';

import Icon from '../components/Icon';
import LibraryPageHeader from '../components/LibraryPageHeader';
import TrackList from '../components/TrackList';
import TrackListStates from '../components/TrackListStates';
import View from '../elements/View';
import { useFilteredTrackGroup } from '../hooks/useFilteredTracks';
import useFocusedAlbum, {
  validateFocusedAlbumSearch,
} from '../hooks/useFocusedAlbum';
import useGlobalTrackListStatus from '../hooks/useGlobalTrackListStatus';
import {
  allPlaylistsQuery,
  compilationAlbumsQuery,
  configQuery,
} from '../lib/queries';
import queryClient from '../lib/query-client';
import type { QueueOrigin } from '../types/museeks';

export const Route = createFileRoute('/artists/presets/compilations')({
  component: ViewCompilations,
  validateSearch: validateFocusedAlbumSearch,
  loader: async () => {
    const [albums, playlists] = await Promise.all([
      queryClient.ensureQueryData(compilationAlbumsQuery),
      queryClient.ensureQueryData(allPlaylistsQuery),
    ]);

    return { albums, playlists };
  },
});

function ViewCompilations() {
  const { t } = useLingui();
  const { albums, playlists } = Route.useLoaderData();
  const config = useSuspenseQuery(configQuery).data;
  const content = useFilteredTrackGroup(albums);
  useGlobalTrackListStatus(content);

  const queueOrigin = useMemo(() => {
    return { type: 'compilations' } satisfies QueueOrigin;
  }, []);

  useFocusedAlbum(Route.useSearch().focused_album);

  return (
    <View>
      <div {...stylex.props(styles.page)}>
        <LibraryPageHeader
          title={t`Compilations`}
          count={content.length}
          actions={
            <Link to="/artists" {...stylex.props(styles.backPill)}>
              <Icon name="arrowLeft" size={16} />
              <span>{t`Artists`}</span>
            </Link>
          }
        />
        <div {...stylex.props(styles.body)}>
          <TrackListStates isLoading={false} tracks={content}>
            <TrackList
              layout="grouped"
              data={content}
              tracksDensity={config.track_view_density}
              playlists={playlists}
              queueOrigin={queueOrigin}
              showArtistInTitle={true}
            />
          </TrackListStates>
        </div>
      </div>
    </View>
  );
}

const styles = stylex.create({
  page: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    minHeight: 0,
  },
  body: {
    flexGrow: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
  },
  backPill: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '6px',
    height: '32px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container-high)',
      ':hover': 'var(--md-sys-color-surface-container-highest)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    textDecorationLine: 'none',
  },
});
