import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useNavigate } from '@tanstack/react-router';
import { Menu, MenuItem, PredefinedMenuItem } from '@tauri-apps/api/menu';
import type React from 'react';
import { useCallback, useMemo } from 'react';

import useCover from '../hooks/useCover';
import useCoverPalette from '../hooks/useCoverPalette';
import useInView from '../hooks/useInView';
import type { ArtistSummary } from '../lib/library-collections';
import player from '../lib/player';
import { logAndNotifyError } from '../lib/utils';
import Icon from './Icon';

type Props = {
  artist: ArtistSummary;
};

export default function ArtistCard({ artist }: Props) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const { ref, inView } = useInView<HTMLDivElement>();
  const coverUrl = useCover(artist.coverTrack, inView);
  const { tilePalette } = useCoverPalette(coverUrl, inView);

  const openArtist = useCallback(() => {
    void navigate({
      to: '/artists/$artistID',
      params: { artistID: artist.name },
    });
  }, [navigate, artist.name]);

  const playArtist = useCallback(
    (shuffle = false) => {
      if (artist.tracks.length === 0) return;
      const tracksToPlay = shuffle
        ? [...artist.tracks].sort(() => Math.random() - 0.5)
        : artist.tracks;
      void player.start(tracksToPlay, tracksToPlay[0].id, {
        type: 'artist',
        artistID: artist.name,
      });
    },
    [artist],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        openArtist();
      } else if (event.key === ' ') {
        event.preventDefault();
        playArtist(false);
      }
    },
    [openArtist, playArtist],
  );

  const handleContextMenu = useCallback(
    async (event: React.MouseEvent) => {
      event.preventDefault();
      const items = await Promise.all([
        MenuItem.new({
          text: t`Play`,
          action: () => playArtist(false),
        }),
        MenuItem.new({
          text: t`Shuffle`,
          action: () => playArtist(true),
        }),
        PredefinedMenuItem.new({ item: 'Separator' }),
        MenuItem.new({
          text: t`Play next`,
          action: () => {
            player.addNextInQueue(artist.tracks);
          },
        }),
        MenuItem.new({
          text: t`Add to queue`,
          action: () => {
            player.addToQueue(artist.tracks);
          },
        }),
      ]);

      const menu = await Menu.new({ items });
      await menu.popup().catch(logAndNotifyError);
    },
    [artist.tracks, playArtist, t],
  );

  const cardStyle = useMemo(() => {
    if (!tilePalette) {
      return undefined;
    }
    return {
      '--tile-bg': tilePalette.tileBg,
      '--tile-bg-hover': tilePalette.tileHoverBg,
      '--tile-fg': tilePalette.fg,
      '--tile-fg-muted': tilePalette.fgMuted,
      '--tile-accent': tilePalette.accent,
      '--tile-on-accent': tilePalette.onAccent,
    } as React.CSSProperties;
  }, [tilePalette]);

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      aria-label={artist.name}
      onClick={openArtist}
      onKeyDown={handleKeyDown}
      onContextMenu={(event) => {
        void handleContextMenu(event);
      }}
      style={cardStyle}
      {...stylex.props(styles.tile, stylex.defaultMarker())}
    >
      <div {...stylex.props(styles.avatarWrap)}>
        {coverUrl != null ? (
          <img
            src={coverUrl}
            alt={artist.name}
            draggable={false}
            {...stylex.props(styles.avatar)}
          />
        ) : (
          <div {...stylex.props(styles.fallbackAvatar)} aria-hidden="true">
            <Icon name="microphone" size={36} />
          </div>
        )}

        <button
          type="button"
          tabIndex={-1}
          aria-label={t`Play ${artist.name}`}
          title={t`Play ${artist.name}`}
          onClick={(event) => {
            event.stopPropagation();
            playArtist(false);
          }}
          {...stylex.props(styles.playButton)}
        >
          <Icon name="play" size={16} />
        </button>
      </div>

      <div {...stylex.props(styles.meta)}>
        <div {...stylex.props(styles.name)}>{artist.name}</div>
        <div {...stylex.props(styles.sub)}>
          {plural(artist.trackCount, {
            one: '# song',
            other: '# songs',
          })}
        </div>
      </div>
    </div>
  );
}

const styles = stylex.create({
  tile: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    rowGap: '12px',
    paddingTop: '14px',
    paddingBottom: '14px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-lg)',
    backgroundColor: {
      default: 'var(--tile-bg, var(--md-sys-color-surface-container))',
      ':hover':
        'var(--tile-bg-hover, var(--md-sys-color-surface-container-high))',
    },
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
    transform: {
      default: 'translateY(0px)',
      ':hover': 'translateY(-2px)',
      ':active': 'scale(0.985)',
    },
    transitionProperty: 'background-color, transform',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  avatarWrap: {
    position: 'relative',
    width: '100%',
    aspectRatio: '1',
  },
  avatar: {
    width: '100%',
    height: '100%',
    borderRadius: 'var(--radius-pill)',
    objectFit: 'cover',
    display: 'block',
    boxShadow: '0 8px 20px rgba(0, 0, 0, 0.3)',
  },
  fallbackAvatar: {
    width: '100%',
    height: '100%',
    borderRadius: 'var(--radius-pill)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-surface-container-highest) 80%, transparent)',
    color: 'var(--md-sys-color-primary)',
    boxShadow: '0 6px 16px rgba(0, 0, 0, 0.2)',
  },
  playButton: {
    position: 'absolute',
    right: '4px',
    bottom: '4px',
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
      default: 'scale(0.84)',
      [stylex.when.ancestor(':hover')]: 'scale(1)',
      [stylex.when.ancestor(':focus-within')]: 'scale(1)',
      ':hover': 'scale(1.07)',
      ':active': 'scale(0.95)',
    },
    transitionProperty: 'opacity, transform',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  meta: {
    width: '100%',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '2px',
  },
  name: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: '18px',
    fontWeight: 700,
    color: 'var(--tile-fg, var(--md-sys-color-on-surface))',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  sub: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: '16px',
    fontWeight: 500,
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--tile-fg-muted, var(--md-sys-color-on-surface-variant))',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
});
