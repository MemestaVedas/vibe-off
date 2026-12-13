import { createFileRoute, Outlet } from '@tanstack/react-router';

import { allTracksQuery } from '../lib/queries';
import queryClient from '../lib/query-client';

export const Route = createFileRoute('/artists')({
  component: ViewArtistsLayout,
  loader: () => queryClient.prefetchQuery(allTracksQuery),
});

function ViewArtistsLayout() {
  return <Outlet />;
}
