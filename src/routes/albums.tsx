import { createFileRoute, Outlet } from '@tanstack/react-router';

import { allTracksQuery } from '../lib/queries';
import queryClient from '../lib/query-client';

export const Route = createFileRoute('/albums')({
  component: ViewAlbumsLayout,
  loader: () => queryClient.prefetchQuery(allTracksQuery),
});

function ViewAlbumsLayout() {
  return <Outlet />;
}
