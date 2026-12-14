import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';

import PlaylistsAPI from '../api/PlaylistsAPI';
import Icon from '../components/Icon';
import LibraryPageHeader, {
  type SortMenuOption,
} from '../components/LibraryPageHeader';
import PlaylistCard from '../components/PlaylistCard';
import View from '../elements/View';
import * as ViewMessage from '../elements/ViewMessage';
import VirtualizedGrid from '../elements/VirtualizedGrid';
import useInvalidate from '../hooks/useInvalidate';
import type { PlaylistSummary } from '../lib/library-collections';
import { buildPlaylistSummaries } from '../lib/library-collections';
import { allPlaylistsQuery, allTracksQuery } from '../lib/queries';
import { stripAccents } from '../lib/utils-library';

type PlaylistSortKey = 'name' | 'songs' | 'duration';

export const Route = createFileRoute('/playlists/')({
  component: ViewPlaylistsGrid,
});

function ViewPlaylistsGrid() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const { data: playlists = [] } = useQuery(allPlaylistsQuery);
  const { data: tracks = [] } = useQuery(allTracksQuery);

  const [localFilter, setLocalFilter] = useState('');
  const [sortBy, setSortBy] = useState<PlaylistSortKey>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const summaries = useMemo(
    () => buildPlaylistSummaries(playlists, tracks),
    [playlists, tracks],
  );

  const filteredPlaylists = useMemo(() => {
    const query = stripAccents(localFilter.trim());
    const matching = summaries.filter((item) => {
      if (query.length === 0) return true;
      return stripAccents(item.playlist.name).includes(query);
    });

    const dir = sortOrder === 'asc' ? 1 : -1;
    return [...matching].sort((a, b) => {
      let cmp = 0;
      switch (sortBy) {
        case 'songs':
          cmp =
            a.trackCount - b.trackCount ||
            a.playlist.name.localeCompare(b.playlist.name);
          break;
        case 'duration':
          cmp =
            a.totalDuration - b.totalDuration ||
            a.playlist.name.localeCompare(b.playlist.name);
          break;
        case 'name':
        default:
          cmp = a.playlist.name.localeCompare(b.playlist.name);
          break;
      }
      return cmp * dir;
    });
  }, [summaries, localFilter, sortBy, sortOrder]);

  const handleCreatePlaylist = useCallback(async () => {
    const created = await PlaylistsAPI.create(t`New playlist`, [], false);
    if (created) {
      await invalidate();
      void navigate({
        to: '/playlists/$playlistID',
        params: { playlistID: created.id },
      });
    }
  }, [invalidate, navigate, t]);

  const sortOptions: SortMenuOption[] = [
    {
      id: 'name',
      label: t`Name`,
      active: sortBy === 'name',
      onSelect: () => setSortBy('name'),
    },
    {
      id: 'songs',
      label: t`Song count`,
      active: sortBy === 'songs',
      onSelect: () => setSortBy('songs'),
    },
    {
      id: 'duration',
      label: t`Duration`,
      active: sortBy === 'duration',
      onSelect: () => setSortBy('duration'),
    },
  ];

  const activeSortLabel =
    sortOptions.find((opt) => opt.active)?.label ?? t`Name`;

  const renderPlaylist = useCallback(
    (summary: PlaylistSummary) => <PlaylistCard summary={summary} />,
    [],
  );
  const getPlaylistKey = useCallback(
    (summary: PlaylistSummary) => summary.playlist.id,
    [],
  );
  const estimateRowHeight = useCallback((colWidth: number) => colWidth, []);

  return (
    <View>
      <div {...stylex.props(styles.page)}>
        <LibraryPageHeader
          title={t`Playlists`}
          count={filteredPlaylists.length}
          actions={
            <button
              type="button"
              onClick={() => {
                void handleCreatePlaylist();
              }}
              {...stylex.props(styles.newPlaylistBtn)}
            >
              <Icon name="plus" size={16} />
              <span>{t`New playlist`}</span>
            </button>
          }
          filterText={localFilter}
          onFilterTextChange={setLocalFilter}
          filterPlaceholder={t`Filter playlists...`}
          sortLabel={activeSortLabel}
          sortOptions={sortOptions}
          sortOrder={sortOrder}
          onToggleSortOrder={() =>
            setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))
          }
        />

        <div {...stylex.props(styles.body)}>
          {playlists.length === 0 ? (
            <ViewMessage.Notice>
              <div {...stylex.props(styles.emptyIcon)}>
                <Icon name="playlist" size={36} />
              </div>
              <p>{t`You haven't created any playlist yet`}</p>
              <ViewMessage.Sub>
                <button
                  type="button"
                  onClick={() => {
                    void handleCreatePlaylist();
                  }}
                  {...stylex.props(styles.newPlaylistBtn)}
                >
                  <Icon name="plus" size={16} />
                  <span>{t`Create playlist`}</span>
                </button>
              </ViewMessage.Sub>
            </ViewMessage.Notice>
          ) : filteredPlaylists.length === 0 ? (
            <ViewMessage.Notice>
              <p>{t`No playlists match your filter`}</p>
              <ViewMessage.Sub>
                <button
                  type="button"
                  onClick={() => setLocalFilter('')}
                  {...stylex.props(styles.resetBtn)}
                >
                  {t`Clear filter`}
                </button>
              </ViewMessage.Sub>
            </ViewMessage.Notice>
          ) : (
            <VirtualizedGrid
              items={filteredPlaylists}
              getKey={getPlaylistKey}
              minColumnWidth={176}
              columnGap={16}
              rowGap={16}
              estimateRowHeight={estimateRowHeight}
              renderItem={renderPlaylist}
            />
          )}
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
  newPlaylistBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '8px',
    height: '36px',
    paddingInline: '16px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'var(--md-sys-color-primary)',
    color: 'var(--md-sys-color-on-primary)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 700,
    cursor: 'pointer',
    transform: {
      default: 'scale(1)',
      ':hover': 'scale(1.02)',
      ':active': 'scale(0.98)',
    },
    transitionProperty: 'transform',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  emptyIcon: {
    color: 'var(--md-sys-color-primary)',
    marginBottom: '8px',
  },
  resetBtn: {
    borderWidth: 0,
    borderRadius: 'var(--radius-pill)',
    paddingBlock: '8px',
    paddingInline: '16px',
    backgroundColor: 'var(--md-sys-color-primary-container)',
    color: 'var(--md-sys-color-on-primary-container)',
    fontFamily: 'var(--font-sans)',
    fontWeight: 600,
    cursor: 'pointer',
  },
});
