import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import Link from '../elements/Link';
import type { Track } from '../generated/typings';
import useMetadataDisplayMode from '../hooks/useMetadataDisplayMode';
import DatabaseBridge from '../lib/bridge-database';
import {
  formatTrackAlbum,
  formatTrackArtists,
  formatTrackTitle,
} from '../lib/display-name';
import { favouriteTracksQuery } from '../lib/queries';
import Cover from './Cover';
import Icon from './Icon';

type Props = {
  trackPlaying: Track | null;
};

export default function PlayingBarInfo({ trackPlaying }: Props) {
  const { t } = useLingui();
  const displayMode = useMetadataDisplayMode();
  const rqClient = useQueryClient();
  const { data: favouriteTracks = [] } = useQuery(favouriteTracksQuery);

  const isLiked =
    trackPlaying != null &&
    favouriteTracks.some((fav) => fav.track_id === trackPlaying.id);

  const toggleLike = useMutation({
    mutationFn: (trackID: string) =>
      DatabaseBridge.toggleFavouriteTrack(trackID),
    onSuccess: async () => {
      await rqClient.invalidateQueries({
        queryKey: favouriteTracksQuery.queryKey,
      });
    },
  });

  if (trackPlaying == null) {
    return (
      <div {...stylex.props(styles.info)}>
        <div {...stylex.props(styles.placeholderCover)} aria-hidden="true">
          <Icon name="musicalNotes" size={20} />
        </div>
        <div {...stylex.props(styles.metas)}>
          <span {...stylex.props(styles.emptyTitle)}>
            {t`Nothing is playing`}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div {...stylex.props(styles.info)}>
      <div {...stylex.props(styles.cover)}>
        <Cover track={trackPlaying} noHorizontalBorder iconSize={20} />
      </div>
      <div {...stylex.props(styles.metas)}>
        <strong
          {...stylex.props(styles.title)}
          title={formatTrackTitle(trackPlaying, displayMode)}
        >
          {formatTrackTitle(trackPlaying, displayMode)}
        </strong>
        <div {...stylex.props(styles.subtitle)}>
          <Link
            inheritColor
            type="normal"
            linkOptions={
              trackPlaying.is_compilation
                ? {
                    to: '/artists/presets/compilations',
                    search: { focused_album: trackPlaying.album },
                  }
                : {
                    to: '/artists/$artistID',
                    params: { artistID: trackPlaying.album_artist },
                  }
            }
          >
            {formatTrackArtists(trackPlaying, displayMode)}
          </Link>
          {trackPlaying.album ? (
            <>
              {' · '}
              <span>{formatTrackAlbum(trackPlaying, displayMode)}</span>
            </>
          ) : null}
        </div>
      </div>
      <button
        type="button"
        onClick={() => toggleLike.mutate(trackPlaying.id)}
        title={isLiked ? t`Remove from Liked` : t`Add to Liked`}
        aria-label={isLiked ? t`Remove from Liked` : t`Add to Liked`}
        aria-pressed={isLiked}
        {...stylex.props(styles.heartBtn, isLiked && styles.heartBtnActive)}
      >
        <svg
          viewBox="0 0 24 24"
          width="17"
          height="17"
          fill={isLiked ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </svg>
      </button>
    </div>
  );
}

const styles = stylex.create({
  info: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '12px',
    minWidth: 0,
  },
  cover: {
    width: '48px',
    height: '48px',
    flexShrink: 0,
    borderRadius: 'var(--radius-sm)',
    overflow: 'hidden',
  },
  placeholderCover: {
    width: '48px',
    height: '48px',
    flexShrink: 0,
    borderRadius: 'var(--radius-sm)',
    backgroundColor: 'var(--md-sys-color-surface-container-highest)',
    color: 'var(--md-sys-color-on-surface-variant)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metas: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '2px',
    minWidth: 0,
    flexShrink: 1,
  },
  title: {
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    fontWeight: 650,
    color: 'var(--md-sys-color-on-surface)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  emptyTitle: {
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  subtitle: {
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    lineHeight: 'var(--md-sys-typescale-label-large-line-height)',
    color: 'var(--md-sys-color-on-surface-variant)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  heartBtn: {
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '30px',
    height: '30px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 12%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
  },
  heartBtnActive: {
    color: 'var(--md-sys-color-primary)',
  },
});
