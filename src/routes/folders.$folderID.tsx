import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { revealItemInDir } from '@tauri-apps/plugin-opener';
import { useCallback, useMemo } from 'react';

import CollectionHero, { type HeroChip } from '../components/CollectionHero';
import CollectionTrackList from '../components/CollectionTrackList';
import Scrollable from '../elements/Scrollable';
import View from '../elements/View';
import * as ViewMessage from '../elements/ViewMessage';
import useCover from '../hooks/useCover';
import useCoverPalette, { heroPaletteToStyle } from '../hooks/useCoverPalette';
import {
  buildFolders,
  formatCollectionDuration,
} from '../lib/library-collections';
import player from '../lib/player';
import { allPlaylistsQuery, allTracksQuery, configQuery } from '../lib/queries';
import type { QueueOrigin } from '../types/museeks';

export const Route = createFileRoute('/folders/$folderID')({
  component: ViewFolderDetails,
});

function ViewFolderDetails() {
  const { folderID } = Route.useParams();
  const { t } = useLingui();
  const navigate = useNavigate();
  const config = useSuspenseQuery(configQuery).data;
  const { data: tracks = [] } = useQuery(allTracksQuery);
  const { data: playlists = [] } = useQuery(allPlaylistsQuery);

  const folder = useMemo(() => {
    const folders = buildFolders(tracks);
    return folders.find((item) => item.id === folderID) ?? null;
  }, [tracks, folderID]);

  const coverUrl = useCover(folder?.coverTrack ?? null);
  const { heroPalette } = useCoverPalette(coverUrl);
  const heroStyle = useMemo(
    () => heroPaletteToStyle(heroPalette),
    [heroPalette],
  );

  const queueOrigin = useMemo(
    () => ({ type: 'folder', folderID }) satisfies QueueOrigin,
    [folderID],
  );

  const handlePlay = useCallback(() => {
    if (!folder || folder.tracks.length === 0) return;
    void player.start(folder.tracks, folder.tracks[0].id, queueOrigin);
  }, [folder, queueOrigin]);

  const handleShuffle = useCallback(() => {
    if (!folder || folder.tracks.length === 0) return;
    const shuffled = [...folder.tracks].sort(() => Math.random() - 0.5);
    void player.start(shuffled, shuffled[0].id, queueOrigin);
  }, [folder, queueOrigin]);

  if (!folder) {
    return (
      <View>
        <ViewMessage.Notice>
          <p>{t`Folder not found`}</p>
          <ViewMessage.Sub>
            <Link to="/folders" {...stylex.props(styles.fallbackLink)}>
              {t`Back to folders`}
            </Link>
          </ViewMessage.Sub>
        </ViewMessage.Notice>
      </View>
    );
  }

  const chips: HeroChip[] = [
    {
      label: plural(folder.trackCount, {
        one: '# song',
        other: '# songs',
      }),
      icon: 'musicalNotes',
    },
    {
      label: formatCollectionDuration(folder.totalDuration),
      icon: 'clock',
    },
    ...(folder.hiResCount > 0
      ? [{ label: t`${folder.hiResCount} Hi-Res`, icon: 'disc' as const }]
      : []),
  ];

  const extraActions = (
    <button
      type="button"
      onClick={() => {
        void revealItemInDir(folder.coverTrack.path);
      }}
      {...stylex.props(styles.actionPill)}
    >
      {t`Show in file manager`}
    </button>
  );

  return (
    <View>
      <div style={heroStyle} {...stylex.props(styles.surface)}>
        <Scrollable>
          <CollectionHero
            variant="standard"
            eyebrow={t`Folder`}
            title={folder.name}
            subtitle={
              <span {...stylex.props(styles.pathText)}>{folder.path}</span>
            }
            chips={chips}
            coverTracks={[folder.coverTrack]}
            fallbackIcon="folder"
            onBack={() => {
              void navigate({ to: '/folders' });
            }}
            onPlay={handlePlay}
            onShuffle={handleShuffle}
            extraActions={extraActions}
          />

          <CollectionTrackList
            tracks={folder.tracks}
            queueOrigin={queueOrigin}
            playlists={playlists}
            tracksDensity={config.track_view_density}
            showCover={true}
            showAlbumColumn={true}
            groupByDisc={false}
            searchPlaceholder={t`Search this folder`}
          />
        </Scrollable>
      </div>
    </View>
  );
}

const styles = stylex.create({
  surface: {
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor:
      'var(--hero-bg, var(--md-sys-color-surface-container-low))',
    color: 'var(--hero-fg, var(--md-sys-color-on-surface))',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-ambient)',
  },
  pathText: {
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    color: 'var(--hero-fg-muted, var(--md-sys-color-on-surface-variant))',
    wordBreak: 'break-all',
  },
  fallbackLink: {
    color: 'var(--md-sys-color-primary)',
    textDecorationLine: 'none',
  },
  actionPill: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '6px',
    height: '40px',
    paddingInline: '16px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'var(--hero-action-bg, var(--md-sys-color-surface-container-high))',
      ':hover':
        'var(--hero-action-hover-bg, var(--md-sys-color-surface-container-highest))',
    },
    color: 'var(--hero-action-fg, var(--md-sys-color-on-surface))',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 650,
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
});
