import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';

import FolderCard from '../components/FolderCard';
import LibraryPageHeader, {
  type FilterMenuOption,
  type SortMenuOption,
} from '../components/LibraryPageHeader';
import TrackListStates from '../components/TrackListStates';
import View from '../elements/View';
import * as ViewMessage from '../elements/ViewMessage';
import VirtualizedGrid from '../elements/VirtualizedGrid';
import type { FolderSummary } from '../lib/library-collections';
import { buildFolders } from '../lib/library-collections';
import { allTracksQuery } from '../lib/queries';
import useLibraryStore from '../lib/store';
import { stripAccents } from '../lib/utils-library';

type FolderFilter = 'all' | 'hires';
type FolderSortKey = 'name' | 'tracks' | 'hires' | 'path';

export const Route = createFileRoute('/folders/')({
  component: ViewFoldersGrid,
});

function ViewFoldersGrid() {
  const { t } = useLingui();
  const { data: tracks = [], isLoading } = useQuery(allTracksQuery);
  const globalSearch = useLibraryStore((state) => state.search);

  const [localFilter, setLocalFilter] = useState('');
  const [qualityFilter, setQualityFilter] = useState<FolderFilter>('all');
  const [sortBy, setSortBy] = useState<FolderSortKey>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const allFolders = useMemo(() => buildFolders(tracks), [tracks]);

  const filteredFolders = useMemo(() => {
    const query = stripAccents((localFilter || globalSearch).trim());
    const matching = allFolders.filter((folder) => {
      if (qualityFilter === 'hires' && folder.hiResCount === 0) {
        return false;
      }
      if (query.length > 0) {
        const hay = stripAccents(`${folder.name} ${folder.path}`);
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
        case 'tracks':
          cmp = a.trackCount - b.trackCount || a.name.localeCompare(b.name);
          break;
        case 'hires':
          cmp = a.hiResCount - b.hiResCount || a.name.localeCompare(b.name);
          break;
        case 'path':
          cmp = a.path.localeCompare(b.path);
          break;
        case 'name':
        default:
          cmp = a.name.localeCompare(b.name);
          break;
      }
      return cmp * dir;
    });
  }, [allFolders, localFilter, globalSearch, qualityFilter, sortBy, sortOrder]);

  const filterOptions: FilterMenuOption[] = [
    {
      id: 'all',
      label: t`All folders`,
      active: qualityFilter === 'all',
      onSelect: () => setQualityFilter('all'),
    },
    {
      id: 'hires',
      label: t`Has Hi-Res / Lossless`,
      active: qualityFilter === 'hires',
      onSelect: () => setQualityFilter('hires'),
    },
  ];

  const sortOptions: SortMenuOption[] = [
    {
      id: 'name',
      label: t`Name`,
      active: sortBy === 'name',
      onSelect: () => setSortBy('name'),
    },
    {
      id: 'tracks',
      label: t`Song count`,
      active: sortBy === 'tracks',
      onSelect: () => setSortBy('tracks'),
    },
    {
      id: 'hires',
      label: t`Audio quality`,
      active: sortBy === 'hires',
      onSelect: () => setSortBy('hires'),
    },
    {
      id: 'path',
      label: t`Folder path`,
      active: sortBy === 'path',
      onSelect: () => setSortBy('path'),
    },
  ];

  const activeSortLabel =
    sortOptions.find((opt) => opt.active)?.label ?? t`Name`;

  const renderFolder = useCallback(
    (folder: FolderSummary) => <FolderCard folder={folder} />,
    [],
  );
  const getFolderKey = useCallback((folder: FolderSummary) => folder.id, []);
  const estimateRowHeight = useCallback(() => 78, []);

  return (
    <View>
      <div {...stylex.props(styles.page)}>
        <LibraryPageHeader
          title={t`Folders`}
          count={filteredFolders.length}
          filterOptions={filterOptions}
          hasActiveFilter={qualityFilter !== 'all'}
          filterText={localFilter}
          onFilterTextChange={setLocalFilter}
          filterPlaceholder={t`Filter folders...`}
          sortLabel={activeSortLabel}
          sortOptions={sortOptions}
          sortOrder={sortOrder}
          onToggleSortOrder={() =>
            setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))
          }
        />

        <div {...stylex.props(styles.body)}>
          <TrackListStates isLoading={isLoading} tracks={tracks}>
            {filteredFolders.length === 0 ? (
              <ViewMessage.Notice>
                <p>{t`No folders match your filter`}</p>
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
                items={filteredFolders}
                getKey={getFolderKey}
                minColumnWidth={280}
                columnGap={12}
                rowGap={12}
                estimateRowHeight={estimateRowHeight}
                renderItem={renderFolder}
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
