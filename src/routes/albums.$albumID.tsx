import { Menu } from '@base-ui/react/menu';
import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

import PlaylistsAPI from '../api/PlaylistsAPI';
import CollectionHero, { type HeroChip } from '../components/CollectionHero';
import CollectionTrackList from '../components/CollectionTrackList';
import Icon from '../components/Icon';
import Scrollable from '../elements/Scrollable';
import View from '../elements/View';
import * as ViewMessage from '../elements/ViewMessage';
import useCover from '../hooks/useCover';
import useCoverPalette, { heroPaletteToStyle } from '../hooks/useCoverPalette';
import useInvalidate from '../hooks/useInvalidate';
import useMetadataDisplayMode from '../hooks/useMetadataDisplayMode';
import { formatAlbumArtist, formatAlbumName } from '../lib/display-name';
import { resolveFontExpression } from '../lib/font-expression';
import {
  buildAlbums,
  formatCollectionDuration,
} from '../lib/library-collections';
import player from '../lib/player';
import {
  allPlaylistsQuery,
  allTracksQuery,
  configQuery,
  unitFontProfilesQuery,
} from '../lib/queries';
import toastManager from '../lib/toast-manager';
import type { QueueOrigin } from '../types/museeks';

export const Route = createFileRoute('/albums/$albumID')({
  component: ViewAlbumDetails,
});

function ViewAlbumDetails() {
  const { albumID } = Route.useParams();
  const { t } = useLingui();
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const config = useSuspenseQuery(configQuery).data;
  const hookDisplayMode = useMetadataDisplayMode();
  const effectiveDisplayMode = config.metadata_display_mode ?? hookDisplayMode;
  const { data: tracks = [] } = useQuery(allTracksQuery);
  const { data: playlists = [] } = useQuery(allPlaylistsQuery);
  const { data: unitProfiles = [] } = useQuery(unitFontProfilesQuery);

  const album = useMemo(() => {
    const albums = buildAlbums(tracks);
    return albums.find((item) => item.id === albumID) ?? null;
  }, [tracks, albumID]);

  const coverUrl = useCover(album?.coverTrack ?? null);
  const { heroPalette } = useCoverPalette(coverUrl);
  const heroStyle = useMemo(
    () => heroPaletteToStyle(heroPalette),
    [heroPalette],
  );

  const heroFontStyle = useMemo(() => {
    if (!album) return undefined;
    const expr = resolveFontExpression({
      title: album.name,
      album: album.name,
      artist: album.artist,
      genres: album.tracks[0]?.genres,
      unitProfiles,
    });
    return {
      fontWeight: expr.fontWeight,
      fontVariationSettings: expr.fontVariationSettings,
    };
  }, [album, unitProfiles]);

  const queueOrigin = useMemo(
    () => ({ type: 'album', albumID }) satisfies QueueOrigin,
    [albumID],
  );

  const handlePlay = useCallback(() => {
    if (!album || album.tracks.length === 0) return;
    void player.start(album.tracks, album.tracks[0].id, queueOrigin);
  }, [album, queueOrigin]);

  const handleShuffle = useCallback(() => {
    if (!album || album.tracks.length === 0) return;
    const shuffled = [...album.tracks].sort(() => Math.random() - 0.5);
    void player.start(shuffled, shuffled[0].id, queueOrigin);
  }, [album, queueOrigin]);

  if (!album) {
    return (
      <View>
        <ViewMessage.Notice>
          <p>{t`Album not found`}</p>
          <ViewMessage.Sub>
            <Link to="/albums" {...stylex.props(styles.fallbackLink)}>
              {t`Back to albums`}
            </Link>
          </ViewMessage.Sub>
        </ViewMessage.Notice>
      </View>
    );
  }

  const chips: HeroChip[] = [
    {
      label: plural(album.trackCount, {
        one: '# song',
        other: '# songs',
      }),
      icon: 'musicalNotes',
    },
    {
      label: formatCollectionDuration(album.totalDuration),
      icon: 'clock',
    },
    ...(album.year != null ? [{ label: String(album.year) }] : []),
    ...(album.formatBadge != null
      ? [{ label: album.formatBadge, icon: 'disc' as const }]
      : []),
  ];

  const trackIds = album.tracks.map((track) => track.id);

  const extraActions = (
    <>
      <Menu.Root>
        <Menu.Trigger {...stylex.props(styles.actionPill)}>
          <Icon name="plus" size={16} />
          <span>{t`Add`}</span>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner
            side="bottom"
            align="start"
            sideOffset={6}
            {...stylex.props(styles.menuPositioner)}
          >
            <Menu.Popup {...stylex.props(styles.menuPopup)}>
              <Menu.Item
                onClick={() => {
                  void PlaylistsAPI.create(album.name, trackIds).then(() =>
                    invalidate(),
                  );
                }}
                {...stylex.props(styles.menuItem)}
              >
                {t`New playlist...`}
              </Menu.Item>
              {playlists.length > 0 && (
                <Menu.Separator {...stylex.props(styles.menuSeparator)} />
              )}
              {playlists.map((playlist) => (
                <Menu.Item
                  key={playlist.id}
                  onClick={() => {
                    void PlaylistsAPI.addTracks(playlist.id, trackIds).then(
                      () => {
                        toastManager.add({
                          title: t`${trackIds.length} track(s) were added to "${playlist.name}"`,
                          type: 'success',
                        });
                      },
                    );
                  }}
                  {...stylex.props(styles.menuItem)}
                >
                  {playlist.name}
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>

      <Menu.Root>
        <Menu.Trigger
          aria-label={t`More options`}
          title={t`More options`}
          {...stylex.props(styles.iconCircle)}
        >
          <Icon name="moreHorizontal" size={16} />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner
            side="bottom"
            align="start"
            sideOffset={6}
            {...stylex.props(styles.menuPositioner)}
          >
            <Menu.Popup {...stylex.props(styles.menuPopup)}>
              <Menu.Item
                onClick={() => player.addNextInQueue(album.tracks)}
                {...stylex.props(styles.menuItem)}
              >
                {t`Play next`}
              </Menu.Item>
              <Menu.Item
                onClick={() => player.addToQueue(album.tracks)}
                {...stylex.props(styles.menuItem)}
              >
                {t`Add to queue`}
              </Menu.Item>
              {!album.isCompilation && (
                <>
                  <Menu.Separator {...stylex.props(styles.menuSeparator)} />
                  <Menu.Item
                    onClick={() => {
                      void navigate({
                        to: '/artists/$artistID',
                        params: { artistID: album.artist },
                      });
                    }}
                    {...stylex.props(styles.menuItem)}
                  >
                    {t`Go to artist`}
                  </Menu.Item>
                </>
              )}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </>
  );

  return (
    <View>
      <div style={heroStyle} {...stylex.props(styles.surface)}>
        <Scrollable>
          <CollectionHero
            variant="standard"
            eyebrow={t`Album`}
            title={formatAlbumName(album, effectiveDisplayMode)}
            subtitle={
              album.isCompilation ? (
                <span>{formatAlbumArtist(album, effectiveDisplayMode)}</span>
              ) : (
                <Link
                  to="/artists/$artistID"
                  params={{ artistID: album.artist }}
                  {...stylex.props(styles.artistLink)}
                >
                  {formatAlbumArtist(album, effectiveDisplayMode)}
                </Link>
              )
            }
            chips={chips}
            coverTracks={[album.coverTrack]}
            fallbackIcon="disc"
            onBack={() => {
              void navigate({ to: '/albums' });
            }}
            onPlay={handlePlay}
            onShuffle={handleShuffle}
            titleStyle={heroFontStyle}
            extraActions={extraActions}
          />

          <CollectionTrackList
            tracks={album.tracks}
            queueOrigin={queueOrigin}
            playlists={playlists}
            tracksDensity={config.track_view_density}
            showCover={false}
            showAlbumColumn={false}
            groupByDisc={true}
            searchPlaceholder={t`Search this album`}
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
  artistLink: {
    color: 'var(--hero-fg, var(--md-sys-color-on-surface))',
    textDecorationLine: {
      default: 'none',
      ':hover': 'underline',
    },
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
  iconCircle: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '40px',
    height: '40px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'var(--hero-action-bg, var(--md-sys-color-surface-container-high))',
      ':hover':
        'var(--hero-action-hover-bg, var(--md-sys-color-surface-container-highest))',
    },
    color: 'var(--hero-action-fg, var(--md-sys-color-on-surface))',
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  menuPositioner: {
    zIndex: 60,
  },
  menuPopup: {
    minWidth: '190px',
    maxHeight: '280px',
    overflowY: 'auto',
    paddingBlock: '6px',
    paddingInline: '6px',
    borderRadius: 'var(--radius-lg)',
    backgroundColor: 'var(--surface-glass-high)',
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'var(--elevation-2), inset 0 1px 0 var(--surface-sheen)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 45%, transparent)',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '2px',
  },
  menuItem: {
    paddingBlock: '8px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-md)',
    color: 'var(--md-sys-color-on-surface)',
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 9%, transparent)',
      '[data-highlighted]':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 9%, transparent)',
    },
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    fontWeight: 500,
    cursor: 'pointer',
    outlineStyle: 'none',
  },
  menuSeparator: {
    height: '1px',
    marginBlock: '4px',
    marginInline: '6px',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 45%, transparent)',
  },
});
