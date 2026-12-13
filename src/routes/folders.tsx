import { createFileRoute, Outlet } from '@tanstack/react-router';

import { allTracksQuery } from '../lib/queries';
import queryClient from '../lib/query-client';

export const Route = createFileRoute('/folders')({
  component: ViewFoldersLayout,
  loader: () => queryClient.prefetchQuery(allTracksQuery),
});

function ViewFoldersLayout() {
  return <Outlet />;
}
