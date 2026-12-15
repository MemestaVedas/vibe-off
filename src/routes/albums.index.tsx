import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';

import AlbumCard from '../components/AlbumCard';
import LibraryPageHeader, {
  type FilterMenuOption,
  type SortMenuOption,
} from '../components/LibraryPageHeader';
import TrackListStates from '../components/TrackListStates';
import View from '../elements/View';
import * as ViewMessage from '../elements/ViewMessage';
import VirtualizedGrid from '../elements/VirtualizedGrid';
import type { AlbumSummary } from '../lib/library-collections';
import { buildAlbums } from '../lib/library-collections';
import { allTracksQuery, unitFontProfilesQuery } from '../lib/queries';
import useLibraryStore from '../lib/store';
import { stripAccents } from '../lib/utils-library';

type AlbumQualityFilter = 'all' | 'hires' | 'compilations';
type AlbumSortKey = 'album' | 'artist' | 'year' | 'tracks' | 'quality';

export const Route = createFileRoute('/albums/')({
  component: ViewAlbumsGrid,
});

function ViewAlbumsGrid() {
  const { t } = useLingui();
  const { data: tracks = [], isLoading } = useQuery(allTracksQuery);
  const { data: unitProfiles = [] } = useQuery(unitFontProfilesQuery);
  const globalSearch = useLibraryStore((state) => state.search);

  const [localFilter, setLocalFilter] = useState('');
  const [qualityFilter, setQualityFilter] = useState<AlbumQualityFilter>('all');
  const [sortBy, setSortBy] = useState<AlbumSortKey>('album');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const allAlbums = useMemo(() => buildAlbums(tracks), [tracks]);

  const filteredAlbums = useMemo(() => {
    const query = stripAccents((localFilter || globalSearch).trim());
    const matching = allAlbums.filter((album) => {
      if (qualityFilter === 'hires' && !album.isHiRes) {
        return false;
      }
      if (qualityFilter === 'compilations' && !album.isCompilation) {
        return false;
      }
      if (query.length > 0) {
        const hay = stripAccents(
          `${album.name} ${album.nameRomaji} ${album.artist} ${album.artistRomaji} ${album.artists.join(' ')} ${album.artistsRomaji.join(' ')}`,
        );
        if (!hay.includes(query)) {
          return false;
        }
      }
      return true;
    });

    const dir = sortOrder === 'asc' ? 1 : -1;
    return [...matching].sort((a, b) => {
      let cmp = 0;
      switch (sortBy) {
        case 'artist':
          cmp =
            a.artist.localeCompare(b.artist) || a.name.localeCompare(b.name);
          break;
        case 'year':
          cmp = (a.year ?? 0) - (b.year ?? 0) || a.name.localeCompare(b.name);
          break;
        case 'tracks':
          cmp = a.trackCount - b.trackCount || a.name.localeCompare(b.name);
          break;
        case 'quality':
          cmp =
            Number(b.isHiRes) - Number(a.isHiRes) ||
            a.name.localeCompare(b.name);
          break;
        case 'album':
        default:
          cmp = a.name.localeCompare(b.name);
          break;
      }
      return cmp * dir;
    });
  }, [allAlbums, localFilter, globalSearch, qualityFilter, sortBy, sortOrder]);

  const filterOptions: FilterMenuOption[] = [
    {
      id: 'all',
      label: t`All albums`,
      active: qualityFilter === 'all',
      onSelect: () => setQualityFilter('all'),
    },
    {
      id: 'hires',
      label: t`Hi-Res & Lossless`,
      active: qualityFilter === 'hires',
      onSelect: () => setQualityFilter('hires'),
    },
    {
      id: 'compilations',
      label: t`Compilations`,
      active: qualityFilter === 'compilations',
      onSelect: () => setQualityFilter('compilations'),
    },
  ];

  const sortOptions: SortMenuOption[] = [
    {
      id: 'album',
      label: t`Album`,
      active: sortBy === 'album',
      onSelect: () => setSortBy('album'),
    },
    {
      id: 'artist',
      label: t`Artist`,
      active: sortBy === 'artist',
      onSelect: () => setSortBy('artist'),
    },
    {
      id: 'year',
      label: t`Year`,
      active: sortBy === 'year',
      onSelect: () => setSortBy('year'),
    },
    {
      id: 'tracks',
      label: t`Track count`,
      active: sortBy === 'tracks',
      onSelect: () => setSortBy('tracks'),
    },
    {
      id: 'quality',
      label: t`Audio quality`,
      active: sortBy === 'quality',
      onSelect: () => setSortBy('quality'),
    },
  ];

  const activeSortLabel =
    sortOptions.find((opt) => opt.active)?.label ?? t`Album`;

  const renderAlbum = useCallback(
    (album: AlbumSummary) => (
      <AlbumCard album={album} unitProfiles={unitProfiles} />
    ),
    [unitProfiles],
  );
  const getAlbumKey = useCallback((album: AlbumSummary) => album.id, []);
  const estimateRowHeight = useCallback((colWidth: number) => colWidth, []);

  return (
    <View>
      <div {...stylex.props(styles.page)}>
        <LibraryPageHeader
          title={t`Albums`}
          count={filteredAlbums.length}
          filterOptions={filterOptions}
          hasActiveFilter={qualityFilter !== 'all'}
          filterText={localFilter}
          onFilterTextChange={setLocalFilter}
          filterPlaceholder={t`Filter albums...`}
          sortLabel={activeSortLabel}
          sortOptions={sortOptions}
          sortOrder={sortOrder}
          onToggleSortOrder={() =>
            setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))
          }
        />

        <div {...stylex.props(styles.body)}>
          <TrackListStates isLoading={isLoading} tracks={tracks}>
            {filteredAlbums.length === 0 ? (
              <ViewMessage.Notice>
                <p>{t`No albums match your filter`}</p>
                <ViewMessage.Sub>
                  <button
                    type="button"
                    onClick={() => {
                      setLocalFilter('');
                      setQualityFilter('all');
                    }}
                    {...stylex.props(styles.resetBtn)}
                  >
                    {t`Reset filters`}
                  </button>
                </ViewMessage.Sub>
              </ViewMessage.Notice>
            ) : (
              <VirtualizedGrid
                items={filteredAlbums}
                getKey={getAlbumKey}
                minColumnWidth={168}
                columnGap={16}
                rowGap={16}
                estimateRowHeight={estimateRowHeight}
                renderItem={renderAlbum}
              />
            )}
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
  body: {
    flexGrow: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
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
