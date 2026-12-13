import { createFileRoute, Outlet } from '@tanstack/react-router';

import { allPlaylistsQuery, allTracksQuery } from '../lib/queries';
import queryClient from '../lib/query-client';

export const Route = createFileRoute('/playlists')({
  component: ViewPlaylistsLayout,
  loader: () =>
    Promise.all([
      queryClient.prefetchQuery(allPlaylistsQuery),
      queryClient.prefetchQuery(allTracksQuery),
    ]),
});

function ViewPlaylistsLayout() {
  return <Outlet />;
}
