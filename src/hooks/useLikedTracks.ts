import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import DatabaseBridge from '../lib/bridge-database';
import { favouriteTracksQuery } from '../lib/queries';

export function useLikedTracks() {
  const rqClient = useQueryClient();
  const { data: favourites = [] } = useQuery(favouriteTracksQuery);

  const likedIds = useMemo(
    () => new Set(favourites.map((item) => item.track_id)),
    [favourites],
  );

  const likedAtMap = useMemo(
    () => new Map(favourites.map((item) => [item.track_id, item.liked_at])),
    [favourites],
  );

  const mutation = useMutation({
    mutationFn: (trackID: string) =>
      DatabaseBridge.toggleFavouriteTrack(trackID),
    onSuccess: async () => {
      await rqClient.invalidateQueries({
        queryKey: favouriteTracksQuery.queryKey,
      });
    },
  });

  const toggleLike = useCallback(
    (trackID: string) => {
      mutation.mutate(trackID);
    },
    [mutation],
  );

  return { likedIds, likedAtMap, toggleLike, favourites };
}
