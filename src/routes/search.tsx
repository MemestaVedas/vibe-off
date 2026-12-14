import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';

import Icon from '../components/Icon';
import TrackList from '../components/TrackList';
import View from '../elements/View';
import * as ViewMessage from '../elements/ViewMessage';
import useGlobalTrackListStatus from '../hooks/useGlobalTrackListStatus';
import {
  allPlaylistsQuery,
  configQuery,
  searchTracksQuery,
} from '../lib/queries';
import queryClient from '../lib/query-client';
import type { QueueOrigin } from '../types/museeks';

const QUEUE_ORIGIN: QueueOrigin = { type: 'library' };

export const Route = createFileRoute('/search')({
  component: ViewSearch,
  validateSearch: (search: Record<string, unknown>): { q: string } => ({
    q: typeof search.q === 'string' ? search.q : '',
  }),
  loader: async () => {
    const playlists = await queryClient.ensureQueryData(allPlaylistsQuery);
    return { playlists };
  },
});

function ViewSearch() {
  const { q } = Route.useSearch();
  const { playlists } = Route.useLoaderData();
  const { t } = useLingui();
  const navigate = useNavigate({ from: Route.fullPath });
  const config = useSuspenseQuery(configQuery).data;
  const inputRef = useRef<HTMLInputElement>(null);

  const query = q.trim();
  const hasQuery = query.length > 0;

  const { data, isFetching, isError } = useQuery({
    ...searchTracksQuery(query),
    enabled: hasQuery,
  });

  const tracks = hasQuery ? (data ?? []) : [];
  useGlobalTrackListStatus(tracks);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const onSearchChange = (value: string) => {
    void navigate({
      search: (previous) => ({ ...previous, q: value }),
      replace: true,
    });
  };

  return (
    <View>
      <div {...stylex.props(styles.wrapper)}>
        <div {...stylex.props(styles.searchBar)}>
          <Icon name="search" size={20} />
          <input
            ref={inputRef}
            type="text"
            value={q}
            placeholder={t`Search tracks, artists and albums...`}
            aria-label={t`Search library`}
            spellCheck={false}
            onChange={(event) => onSearchChange(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                onSearchChange('');
              }
            }}
            {...stylex.props(styles.input)}
          />
          {q.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                inputRef.current?.focus();
              }}
              aria-label={t`Clear search`}
              {...stylex.props(styles.clearButton)}
            >
              &times;
            </button>
          )}
        </div>

        <div {...stylex.props(styles.results)}>
          {!hasQuery && (
            <ViewMessage.Notice>
              <p>{t`Search your library`}</p>
              <ViewMessage.Sub>
                {t`Type a track, artist or album name to find it`}
              </ViewMessage.Sub>
            </ViewMessage.Notice>
          )}

          {hasQuery && isError && (
            <ViewMessage.Notice>
              <p>{t`The search failed`}</p>
              <ViewMessage.Sub>
                {t`Try again, or check the log for details`}
              </ViewMessage.Sub>
            </ViewMessage.Notice>
          )}

          {hasQuery && !isError && isFetching && data == null && (
            <ViewMessage.Notice>
              <p>{t`Searching...`}</p>
            </ViewMessage.Notice>
          )}

          {hasQuery && !isError && data != null && tracks.length === 0 && (
            <ViewMessage.Notice>
              <p>{t`No tracks match "${query}"`}</p>
              <ViewMessage.Sub>
                {t`Try a shorter search, or check the spelling`}
              </ViewMessage.Sub>
            </ViewMessage.Notice>
          )}

          {hasQuery && tracks.length > 0 && (
            <>
              <div {...stylex.props(styles.count)} aria-live="polite">
                {plural(tracks.length, {
                  one: '# track found',
                  other: '# tracks found',
                })}
              </div>
              <TrackList
                layout="default"
                data={tracks}
                queueOrigin={QUEUE_ORIGIN}
                tracksDensity={config.track_view_density}
                playlists={playlists}
              />
            </>
          )}
        </div>
      </div>
    </View>
  );
}

const styles = stylex.create({
  wrapper: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    minHeight: 0,
    paddingTop: '48px',
  },
  searchBar: {
    display: 'flex',
    alignItems: 'center',
    columnGap: 10,
    marginInline: 16,
    marginBlock: 16,
    paddingInline: 14,
    height: 48,
    flexShrink: 0,
    borderRadius: 'var(--md-sys-shape-corner-full)',
    backgroundColor: 'var(--md-sys-color-surface-container-high)',
    color: 'var(--md-sys-color-on-surface-variant)',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--md-sys-color-outline-variant)',
    transitionProperty: 'border-color, background-color',
    transitionDuration: 'var(--md-sys-motion-duration-short)',
    ':focus-within': {
      borderColor: 'var(--md-sys-color-primary)',
    },
  },
  input: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minWidth: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--md-sys-color-on-surface)',
    fontSize: 'var(--md-sys-typescale-title-medium-size)',
    outlineStyle: 'none',
  },
  clearButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 28,
    height: 28,
    flexShrink: 0,
    borderRadius: 'var(--md-sys-shape-corner-full)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container-lowest)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
    fontSize: 18,
    lineHeight: 1,
  },
  results: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minHeight: 0,
  },
  count: {
    paddingInline: 16,
    paddingBlock: 6,
    flexShrink: 0,
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
});
