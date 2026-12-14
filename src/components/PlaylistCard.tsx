import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useNavigate } from '@tanstack/react-router';
import { Menu, MenuItem, PredefinedMenuItem } from '@tauri-apps/api/menu';
import type React from 'react';
import { memo, useCallback, useMemo } from 'react';

import PlaylistsAPI from '../api/PlaylistsAPI';
import type { Track } from '../generated/typings';
import useCover from '../hooks/useCover';
import useCoverPalette from '../hooks/useCoverPalette';
import useInvalidate from '../hooks/useInvalidate';
import useInView from '../hooks/useInView';
import DatabaseBridge from '../lib/bridge-database';
import {
  formatCollectionDuration,
  type PlaylistSummary,
} from '../lib/library-collections';
import player from '../lib/player';
import { logAndNotifyError } from '../lib/utils';
import Icon from './Icon';

type Props = {
  summary: PlaylistSummary;
};

function MosaicTile({ track, enabled }: { track: Track; enabled: boolean }) {
  const url = useCover(track, enabled);
  if (url == null) {
    return (
      <div {...stylex.props(styles.mosaicFallback)} aria-hidden="true">
        <Icon name="musicalNotes" size={20} />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt=""
      draggable={false}
      {...stylex.props(styles.mosaicImg)}
    />
  );
}

function PlaylistCardInner({ summary }: Props) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const { ref, inView } = useInView<HTMLDivElement>();
  const primaryTrack = summary.coverTracks[0] ?? null;
  const primaryCover = useCover(primaryTrack, inView);
  const { tilePalette } = useCoverPalette(primaryCover, inView);

  const openPlaylist = useCallback(() => {
    void navigate({
      to: '/playlists/$playlistID',
      params: { playlistID: summary.playlist.id },
    });
  }, [navigate, summary.playlist.id]);

  const playPlaylist = useCallback(
    (shuffle = false) => {
      if (summary.tracks.length === 0) return;
      const tracksToPlay = shuffle
        ? [...summary.tracks].sort(() => Math.random() - 0.5)
        : summary.tracks;
      void player.start(tracksToPlay, tracksToPlay[0].id, {
        type: 'playlist',
        playlistID: summary.playlist.id,
      });
    },
    [summary],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        openPlaylist();
      } else if (event.key === ' ') {
        event.preventDefault();
        playPlaylist(false);
      }
    },
    [openPlaylist, playPlaylist],
  );

  const handleContextMenu = useCallback(
    async (event: React.MouseEvent) => {
      event.preventDefault();
      const id = summary.playlist.id;
      const items = await Promise.all([
        MenuItem.new({
          text: t`Play`,
          enabled: summary.tracks.length > 0,
          action: () => playPlaylist(false),
        }),
        MenuItem.new({
          text: t`Shuffle`,
          enabled: summary.tracks.length > 0,
          action: () => playPlaylist(true),
        }),
        PredefinedMenuItem.new({ item: 'Separator' }),
        MenuItem.new({
          text: t`Duplicate`,
          action: async () => {
            await PlaylistsAPI.duplicate(id);
            await invalidate();
          },
        }),
        MenuItem.new({
          text: t`Export`,
          action: async () => {
            await DatabaseBridge.exportPlaylist(id);
          },
        }),
        PredefinedMenuItem.new({ item: 'Separator' }),
        MenuItem.new({
          text: t`Delete`,
          action: async () => {
            await PlaylistsAPI.remove(id);
            await invalidate();
          },
        }),
      ]);

      const menu = await Menu.new({ items });
      await menu.popup().catch(logAndNotifyError);
    },
    [invalidate, playPlaylist, summary.playlist.id, summary.tracks.length, t],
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

  const songCountText = plural(summary.trackCount, {
    one: '# song',
    other: '# songs',
  });
  const subtitle =
    summary.trackCount > 0
      ? `${songCountText} · ${formatCollectionDuration(summary.totalDuration)}`
      : songCountText;

  const hasMosaic = summary.coverTracks.length >= 4;

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      aria-label={`${summary.playlist.name} — ${subtitle}`}
      onClick={openPlaylist}
      onKeyDown={handleKeyDown}
      onContextMenu={(event) => {
        void handleContextMenu(event);
      }}
      style={cardStyle}
      {...stylex.props(styles.card, stylex.defaultMarker())}
    >
      {hasMosaic ? (
        <div {...stylex.props(styles.mosaic)}>
          {summary.coverTracks.slice(0, 4).map((track) => (
            <MosaicTile key={track.id} track={track} enabled={inView} />
          ))}
        </div>
      ) : primaryCover != null ? (
        <img
          src={primaryCover}
          alt={summary.playlist.name}
          draggable={false}
          {...stylex.props(styles.cover)}
        />
      ) : (
        <div {...stylex.props(styles.fallbackArt)} aria-hidden="true">
          <div {...stylex.props(styles.fallbackBadge)}>
            <Icon name="playlist" size={36} />
          </div>
        </div>
      )}

      <div
        {...stylex.props(
          styles.scrim,
          primaryCover == null && !hasMosaic && styles.scrimFallback,
        )}
      />

      {summary.trackCount > 0 && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={t`Play ${summary.playlist.name}`}
          title={t`Play ${summary.playlist.name}`}
          onClick={(event) => {
            event.stopPropagation();
            playPlaylist(false);
          }}
          {...stylex.props(styles.playButton)}
        >
          <Icon name="play" size={16} />
        </button>
      )}

      <div {...stylex.props(styles.meta)}>
        <div {...stylex.props(styles.title)}>{summary.playlist.name}</div>
        <div {...stylex.props(styles.subtitle)}>{subtitle}</div>
      </div>
    </div>
  );
}

const PlaylistCard = memo(PlaylistCardInner);
export default PlaylistCard;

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
  mosaic: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gridTemplateRows: '1fr 1fr',
  },
  mosaicImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
  },
  mosaicFallback: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'var(--md-sys-color-surface-container-highest)',
    color: 'var(--md-sys-color-on-surface-variant)',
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
    backgroundImage:
      'linear-gradient(145deg, var(--md-sys-color-primary-container) 0%, var(--md-sys-color-surface-container-high) 75%)',
  },
  fallbackBadge: {
    width: '68px',
    height: '68px',
    borderRadius: 'var(--radius-pill)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-primary) 18%, transparent)',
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
  subtitle: {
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
