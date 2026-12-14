import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useCallback } from 'react';

import {
  allPlaylistsQuery,
  allTracksQuery,
  compilationAlbumsQuery,
  configQuery,
} from '../lib/queries';
import { logAndNotifyError } from '../lib/utils';

/**
 * Invalidate only the config query after a Settings UI/Audio change.
 */
export function useInvalidateConfig() {
  const queryClient = useQueryClient();

  return useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: configQuery.queryKey });
  }, [queryClient]);
}

/**
 * Invalidate only playlists and route loaders after a playlist mutation.
 */
export function useInvalidatePlaylists() {
  const queryClient = useQueryClient();
  const router = useRouter();

  return useCallback(async () => {
    return Promise.allSettled([
      queryClient.invalidateQueries({ queryKey: allPlaylistsQuery.queryKey }),
      router.invalidate(),
    ]);
  }, [queryClient, router]);
}

/**
 * Hook returning a function to invalidate all library/playlist/config queries
 * after a library-wide mutation (scan, track edit/remove, reset).
 */
export default function useInvalidate() {
  const queryClient = useQueryClient();
  const router = useRouter();

  return useCallback(async () => {
    return Promise.allSettled([
      queryClient.invalidateQueries({ queryKey: allTracksQuery.queryKey }),
      queryClient.invalidateQueries({ queryKey: allPlaylistsQuery.queryKey }),
      queryClient.invalidateQueries({
        queryKey: compilationAlbumsQuery.queryKey,
      }),
      queryClient.invalidateQueries({ queryKey: configQuery.queryKey }),
      router.invalidate(),
    ]);
  }, [queryClient, router]);
}

type AnyArgs = any[];
type Callback = (...args: AnyArgs) => Promise<void>;

/**
 * Helper hook to easily-wrap async mutations to reload routes data once its
 * callback is executed.
 */
export function useInvalidateCallback<T extends Callback>(
  callback: T,
): (...args: Parameters<T>) => Promise<void> {
  const invalidate = useInvalidate();

  return useCallback(
    async (...args: Parameters<T>) => {
      await callback(...args)
        .catch(logAndNotifyError)
        .finally(invalidate);
    },
    [callback, invalidate],
  );
}

/**
 * Helper hook for config-only mutations so toggling audio/UI flags never
 * triggers a full library refetch.
 */
export function useInvalidateConfigCallback<T extends Callback>(
  callback: T,
): (...args: Parameters<T>) => Promise<void> {
  const invalidateConfig = useInvalidateConfig();

  return useCallback(
    async (...args: Parameters<T>) => {
      await callback(...args)
        .catch(logAndNotifyError)
        .finally(invalidateConfig);
    },
    [callback, invalidateConfig],
  );
}
