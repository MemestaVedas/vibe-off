import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Menu, MenuItem, PredefinedMenuItem } from '@tauri-apps/api/menu';
import type React from 'react';
import { memo, useCallback, useMemo } from 'react';

import type { UnitFontProfile } from '../generated/typings';
import useCover from '../hooks/useCover';
import useCoverPalette from '../hooks/useCoverPalette';
import useInView from '../hooks/useInView';
import useMetadataDisplayMode from '../hooks/useMetadataDisplayMode';
import { formatAlbumArtist, formatAlbumName } from '../lib/display-name';
import { resolveFontExpression } from '../lib/font-expression';
import type { AlbumSummary } from '../lib/library-collections';
import player from '../lib/player';
import { unitFontProfilesQuery } from '../lib/queries';
import { logAndNotifyError } from '../lib/utils';
import Icon from './Icon';

type Props = {
  album: AlbumSummary;
  unitProfiles?: UnitFontProfile[];
};

const EMPTY_UNIT_PROFILES: UnitFontProfile[] = [];

function AlbumCardInner({ album, unitProfiles: unitProfilesProp }: Props) {
  const { t } = useLingui();
  const displayMode = useMetadataDisplayMode();
  const displayAlbumName = formatAlbumName(album, displayMode);
  const displayAlbumArtist = formatAlbumArtist(album, displayMode);
  const navigate = useNavigate();
  const { ref, inView } = useInView<HTMLDivElement>();
  const coverUrl = useCover(album.coverTrack, inView);
  const { tilePalette } = useCoverPalette(coverUrl, inView);
  const { data: queriedUnitProfiles = EMPTY_UNIT_PROFILES } = useQuery({
    ...unitFontProfilesQuery,
    enabled: unitProfilesProp === undefined,
  });
  const unitProfiles = unitProfilesProp ?? queriedUnitProfiles;

  const fontExpr = useMemo(
    () =>
      resolveFontExpression({
        title: album.name,
        album: album.name,
        artist: album.artist,
        unitProfiles,
      }),
    [album.name, album.artist, unitProfiles],
  );

  const openAlbum = useCallback(() => {
    void navigate({
      to: '/albums/$albumID',
      params: { albumID: album.id },
    });
  }, [navigate, album.id]);

  const playAlbum = useCallback(
    (shuffle = false) => {
      if (album.tracks.length === 0) return;
      const tracksToPlay = shuffle
        ? [...album.tracks].sort(() => Math.random() - 0.5)
        : album.tracks;
      void player.start(tracksToPlay, tracksToPlay[0].id, {
        type: 'album',
        albumID: album.id,
      });
    },
    [album],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        openAlbum();
      } else if (event.key === ' ') {
        event.preventDefault();
        playAlbum(false);
      }
    },
    [openAlbum, playAlbum],
  );

  const handleContextMenu = useCallback(
    async (event: React.MouseEvent) => {
      event.preventDefault();
      const items = await Promise.all([
        MenuItem.new({
          text: t`Play`,
          action: () => playAlbum(false),
        }),
        MenuItem.new({
          text: t`Shuffle`,
          action: () => playAlbum(true),
        }),
        PredefinedMenuItem.new({ item: 'Separator' }),
        MenuItem.new({
          text: t`Play next`,
          action: () => {
            player.addNextInQueue(album.tracks);
          },
        }),
        MenuItem.new({
          text: t`Add to queue`,
          action: () => {
            player.addToQueue(album.tracks);
          },
        }),
        ...(!album.isCompilation
          ? [
              PredefinedMenuItem.new({ item: 'Separator' }),
              MenuItem.new({
                text: t`Go to artist`,
                action: () => {
                  void navigate({
                    to: '/artists/$artistID',
                    params: { artistID: album.artist },
                  });
                },
              }),
            ]
          : []),
      ]);

      const menu = await Menu.new({ items });
      await menu.popup().catch(logAndNotifyError);
    },
    [album, navigate, playAlbum, t],
  );

  const cardStyle = useMemo(() => {
    if (!tilePalette) {
      return undefined;
    }
    return {
      '--tile-overlay': tilePalette.overlayBottom,
      '--tile-fg': tilePalette.overlayFg,
      '--tile-fg-muted': tilePalette.overlayFgMuted,
      '--tile-accent': tilePalette.accent,
      '--tile-on-accent': tilePalette.onAccent,
    } as React.CSSProperties;
  }, [tilePalette]);

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      aria-label={`${album.name} — ${album.artist}`}
      onClick={openAlbum}
      onKeyDown={handleKeyDown}
      onContextMenu={(event) => {
        void handleContextMenu(event);
      }}
      style={cardStyle}
      {...stylex.props(styles.card, stylex.defaultMarker())}
    >
      {coverUrl != null ? (
        <img
          src={coverUrl}
          alt={album.name}
          draggable={false}
          {...stylex.props(styles.cover)}
        />
      ) : (
        <div {...stylex.props(styles.fallbackArt)} aria-hidden="true">
          <div {...stylex.props(styles.fallbackBadge)}>
            <Icon name="disc" size={36} />
          </div>
        </div>
      )}

      <div
        {...stylex.props(
          styles.scrim,
          coverUrl == null && styles.scrimFallback,
        )}
      />

      <button
        type="button"
        tabIndex={-1}
        aria-label={t`Play ${album.name}`}
        title={t`Play ${album.name}`}
        onClick={(event) => {
          event.stopPropagation();
          playAlbum(false);
        }}
        {...stylex.props(styles.playButton)}
      >
        <Icon name="play" size={16} />
      </button>

      <div {...stylex.props(styles.meta)}>
        <div
          {...stylex.props(styles.title)}
          style={{
            fontWeight: fontExpr.fontWeight,
            fontVariationSettings: fontExpr.fontVariationSettings,
          }}
        >
          {displayAlbumName}
        </div>
        <div {...stylex.props(styles.artist)}>{displayAlbumArtist}</div>
      </div>
    </div>
  );
}

const AlbumCard = memo(AlbumCardInner);
export default AlbumCard;

const styles = stylex.create({
  card: {
    position: 'relative',
    aspectRatio: '1',
    borderRadius: 'var(--radius-lg)',
    overflow: 'hidden',
    backgroundColor: 'var(--md-sys-color-surface-container-high)',
    cursor: 'pointer',
    userSelect: 'none',
    outlineOffset: '2px',
    outlineWidth: {
      default: '0px',
      ':focus-visible': '2px',
    },
    outlineStyle: {
      default: 'none',
      ':focus-visible': 'solid',
    },
    outlineColor: {
      default: 'transparent',
      ':focus-visible': 'var(--md-sys-color-primary)',
    },
    boxShadow: {
      default: '0 2px 10px rgba(0, 0, 0, 0.22)',
      ':hover': '0 10px 26px rgba(0, 0, 0, 0.36)',
    },
    transform: {
      default: 'translateY(0px)',
      ':hover': 'translateY(-2px)',
      ':active': 'scale(0.985)',
    },
    transitionProperty: 'transform, box-shadow',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  cover: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
  },
  fallbackArt: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: '26px',
    backgroundColor: 'var(--md-sys-color-surface-container-high)',
  },
  fallbackBadge: {
    width: '68px',
    height: '68px',
    borderRadius: 'var(--radius-pill)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-primary) 16%, transparent)',
    color: 'var(--md-sys-color-primary)',
  },
  scrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '58%',
    pointerEvents: 'none',
    backgroundImage:
      'linear-gradient(180deg, transparent 0%, color-mix(in srgb, var(--tile-overlay, #14141a) 72%, transparent) 46%, color-mix(in srgb, var(--tile-overlay, #14141a) 97%, transparent) 100%)',
  },
  scrimFallback: {
    backgroundImage:
      'linear-gradient(180deg, transparent 0%, color-mix(in srgb, var(--md-sys-color-surface-container-lowest) 76%, transparent) 55%, var(--md-sys-color-surface-container-lowest) 100%)',
  },
  playButton: {
    position: 'absolute',
    right: '10px',
    bottom: '54px',
    zIndex: 2,
    width: '38px',
    height: '38px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'var(--tile-accent, var(--md-sys-color-primary))',
    color: 'var(--tile-on-accent, var(--md-sys-color-on-primary))',
    boxShadow: '0 6px 16px rgba(0, 0, 0, 0.36)',
    cursor: 'pointer',
    opacity: {
      default: 0,
      [stylex.when.ancestor(':hover')]: 1,
      [stylex.when.ancestor(':focus-within')]: 1,
    },
    transform: {
      default: 'scale(0.86) translateY(4px)',
      [stylex.when.ancestor(':hover')]: 'scale(1) translateY(0px)',
      [stylex.when.ancestor(':focus-within')]: 'scale(1) translateY(0px)',
      ':hover': 'scale(1.07)',
      ':active': 'scale(0.95)',
    },
    transitionProperty: 'opacity, transform',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  meta: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
    paddingTop: '12px',
    paddingBottom: '12px',
    paddingInline: '12px',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '2px',
    pointerEvents: 'none',
  },
  title: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: '18px',
    fontWeight: 700,
    color: 'var(--tile-fg, var(--md-sys-color-on-surface))',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  artist: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: '16px',
    fontWeight: 500,
    color: 'var(--tile-fg-muted, var(--md-sys-color-on-surface-variant))',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
});
