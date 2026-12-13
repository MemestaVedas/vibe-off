import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';

import ArtistCard from '../components/ArtistCard';
import Icon from '../components/Icon';
import LibraryPageHeader, {
  type FilterMenuOption,
  type SortMenuOption,
} from '../components/LibraryPageHeader';
import TrackListStates from '../components/TrackListStates';
import Scrollable from '../elements/Scrollable';
import View from '../elements/View';
import * as ViewMessage from '../elements/ViewMessage';
import { buildArtists } from '../lib/library-collections';
import { allTracksQuery } from '../lib/queries';
import useLibraryStore from '../lib/store';
import { stripAccents } from '../lib/utils-library';

type ArtistFilter = 'all' | 'hires';
type ArtistSortKey = 'name' | 'songs' | 'albums' | 'quality';

export const Route = createFileRoute('/artists/')({
  component: ViewArtistsGrid,
});

function ViewArtistsGrid() {
  const { t } = useLingui();
  const { data: tracks = [], isLoading } = useQuery(allTracksQuery);
  const globalSearch = useLibraryStore((state) => state.search);

  const [localFilter, setLocalFilter] = useState('');
  const [qualityFilter, setQualityFilter] = useState<ArtistFilter>('all');
  const [sortBy, setSortBy] = useState<ArtistSortKey>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const allArtists = useMemo(() => buildArtists(tracks), [tracks]);
  const hasCompilations = useMemo(
    () => tracks.some((track) => track.is_compilation),
    [tracks],
  );

  const filteredArtists = useMemo(() => {
    const query = stripAccents((localFilter || globalSearch).trim());
    const matching = allArtists.filter((artist) => {
      if (qualityFilter === 'hires' && !artist.isHiRes) {
        return false;
      }
      if (query.length > 0) {
        const hay = stripAccents(artist.name);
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
        case 'songs':
          cmp = a.trackCount - b.trackCount || a.name.localeCompare(b.name);
          break;
        case 'albums':
          cmp = a.albumCount - b.albumCount || a.name.localeCompare(b.name);
          break;
        case 'quality':
          cmp =
            Number(b.isHiRes) - Number(a.isHiRes) ||
            a.name.localeCompare(b.name);
          break;
        case 'name':
        default:
          cmp = a.name.localeCompare(b.name);
          break;
      }
      return cmp * dir;
    });
  }, [allArtists, localFilter, globalSearch, qualityFilter, sortBy, sortOrder]);

  const filterOptions: FilterMenuOption[] = [
    {
      id: 'all',
      label: t`All artists`,
      active: qualityFilter === 'all',
      onSelect: () => setQualityFilter('all'),
    },
    {
      id: 'hires',
      label: t`Hi-Res & Lossless`,
      active: qualityFilter === 'hires',
      onSelect: () => setQualityFilter('hires'),
    },
  ];

  const sortOptions: SortMenuOption[] = [
    {
      id: 'name',
      label: t`Artist`,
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
      id: 'albums',
      label: t`Album count`,
      active: sortBy === 'albums',
      onSelect: () => setSortBy('albums'),
    },
    {
      id: 'quality',
      label: t`Audio quality`,
      active: sortBy === 'quality',
      onSelect: () => setSortBy('quality'),
    },
  ];

  const activeSortLabel =
    sortOptions.find((opt) => opt.active)?.label ?? t`Artist`;

  return (
    <View>
      <div {...stylex.props(styles.page)}>
        <LibraryPageHeader
          title={t`Artists`}
          count={filteredArtists.length}
          actions={
            hasCompilations ? (
              <Link
                to="/artists/presets/compilations"
                {...stylex.props(styles.compilationsPill)}
              >
                <Icon name="disc" size={16} />
                <span>{t`Compilations`}</span>
              </Link>
            ) : undefined
          }
          filterOptions={filterOptions}
          hasActiveFilter={qualityFilter !== 'all'}
          filterText={localFilter}
          onFilterTextChange={setLocalFilter}
          filterPlaceholder={t`Filter artists...`}
          sortLabel={activeSortLabel}
          sortOptions={sortOptions}
          sortOrder={sortOrder}
          onToggleSortOrder={() =>
            setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))
          }
        />

        <div {...stylex.props(styles.body)}>
          <TrackListStates isLoading={isLoading} tracks={tracks}>
            {filteredArtists.length === 0 ? (
              <ViewMessage.Notice>
                <p>{t`No artists match your filter`}</p>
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
              <Scrollable>
                <div {...stylex.props(styles.grid)}>
                  {filteredArtists.map((artist) => (
                    <ArtistCard key={artist.name} artist={artist} />
                  ))}
                </div>
              </Scrollable>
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
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(168px, 1fr))',
    rowGap: '14px',
    columnGap: '14px',
    paddingTop: '4px',
    paddingBottom: '28px',
    paddingInline: '24px',
  },
  compilationsPill: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '8px',
    height: '34px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container-high)',
      ':hover': 'var(--md-sys-color-surface-container-highest)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    textDecorationLine: 'none',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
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
