import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';

import LibraryPageHeader, {
  type FilterMenuOption,
  type SortMenuOption,
} from '../components/LibraryPageHeader';
import TrackList from '../components/TrackList';
import TrackListStates from '../components/TrackListStates';
import View from '../elements/View';
import type { Config, SortBy, SortOrder } from '../generated/typings';
import useFilteredTracks from '../hooks/useFilteredTracks';
import useGlobalTrackListStatus from '../hooks/useGlobalTrackListStatus';
import ConfigBridge from '../lib/bridge-config';
import DatabaseBridge from '../lib/bridge-database';
import { isTrackHiRes } from '../lib/library-collections';
import { allTracksQuery, configQuery } from '../lib/queries';
import queryClient from '../lib/query-client';
import type { QueueOrigin } from '../types/museeks';

const QUEUE_ORIGIN: QueueOrigin = { type: 'library' };

type SongsQualityFilter = 'all' | 'hires';

export const Route = createFileRoute('/library')({
  component: ViewLibrary,
  loader: async () => {
    const [_, playlists] = await Promise.all([
      queryClient.prefetchQuery(allTracksQuery),
      DatabaseBridge.getAllPlaylists(),
    ]);

    return { playlists };
  },
});

function ViewLibrary() {
  const { playlists } = Route.useLoaderData();
  const { t } = useLingui();
  const rqClient = useQueryClient();
  const config = useSuspenseQuery(configQuery).data;
  const [qualityFilter, setQualityFilter] = useState<SongsQualityFilter>('all');

  const { data: tracks, isLoading } = useQuery(allTracksQuery);

  const qualityTracks = useMemo(() => {
    const base = tracks ?? [];
    if (qualityFilter === 'hires') {
      return base.filter(isTrackHiRes);
    }
    return base;
  }, [tracks, qualityFilter]);

  const filteredTracks = useFilteredTracks(
    qualityTracks,
    config.library_sort_by,
    config.library_sort_order,
  );
  useGlobalTrackListStatus(filteredTracks);

  const sortMutation = useMutation({
    mutationFn: async (next: { sortBy: SortBy; sortOrder: SortOrder }) => {
      await ConfigBridge.multiSet({
        library_sort_by: next.sortBy,
        library_sort_order: next.sortOrder,
      });
    },
    onMutate: async (next) => {
      await rqClient.cancelQueries({ queryKey: configQuery.queryKey });
      const previous = rqClient.getQueryData<Config>(configQuery.queryKey);
      rqClient.setQueryData(configQuery.queryKey, {
        ...previous,
        library_sort_by: next.sortBy,
        library_sort_order: next.sortOrder,
      });
      return { previous };
    },
  });

  const setSortBy = useCallback(
    (sortBy: SortBy) => {
      const order: SortOrder =
        sortBy === config.library_sort_by
          ? config.library_sort_order === 'Asc'
            ? 'Dsc'
            : 'Asc'
          : 'Asc';
      sortMutation.mutate({ sortBy, sortOrder: order });
    },
    [config.library_sort_by, config.library_sort_order, sortMutation],
  );

  const filterOptions: FilterMenuOption[] = [
    {
      id: 'all',
      label: t`All songs`,
      active: qualityFilter === 'all',
      onSelect: () => setQualityFilter('all'),
    },
    {
      id: 'hires',
      label: t`Hi-Res & Lossless`,
      active: qualityFilter === 'hires',
      onSelect: () => setQualityFilter('hires'),
    },
  ];

  const sortOptions: SortMenuOption[] = [
    {
      id: 'Artist',
      label: t`Artist`,
      active: config.library_sort_by === 'Artist',
      onSelect: () => setSortBy('Artist'),
    },
    {
      id: 'Title',
      label: t`Title`,
      active: config.library_sort_by === 'Title',
      onSelect: () => setSortBy('Title'),
    },
    {
      id: 'Album',
      label: t`Album`,
      active: config.library_sort_by === 'Album',
      onSelect: () => setSortBy('Album'),
    },
    {
      id: 'Duration',
      label: t`Duration`,
      active: config.library_sort_by === 'Duration',
      onSelect: () => setSortBy('Duration'),
    },
    {
      id: 'Genre',
      label: t`Genre`,
      active: config.library_sort_by === 'Genre',
      onSelect: () => setSortBy('Genre'),
    },
  ];

  const activeSortLabel =
    sortOptions.find((opt) => opt.active)?.label ?? t`Artist`;

  return (
    <View>
      <div {...stylex.props(styles.page)}>
        <LibraryPageHeader
          title={t`Songs`}
          count={filteredTracks.length}
          filterOptions={filterOptions}
          hasActiveFilter={qualityFilter !== 'all'}
          sortLabel={activeSortLabel}
          sortOptions={sortOptions}
          sortOrder={config.library_sort_order === 'Dsc' ? 'desc' : 'asc'}
          onToggleSortOrder={() =>
            sortMutation.mutate({
              sortBy: config.library_sort_by,
              sortOrder: config.library_sort_order === 'Asc' ? 'Dsc' : 'Asc',
            })
          }
          compactTop={true}
        />

        <div {...stylex.props(styles.listWrap)}>
          <TrackListStates isLoading={isLoading} tracks={filteredTracks}>
            <TrackList
              layout="default"
              data={filteredTracks}
              queueOrigin={QUEUE_ORIGIN}
              tracksDensity={config.track_view_density}
              playlists={playlists}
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
  listWrap: {
    flexGrow: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
  },
});
