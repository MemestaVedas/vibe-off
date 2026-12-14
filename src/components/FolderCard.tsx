import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useNavigate } from '@tanstack/react-router';
import { Menu, MenuItem, PredefinedMenuItem } from '@tauri-apps/api/menu';
import { revealItemInDir } from '@tauri-apps/plugin-opener';
import type React from 'react';
import { memo, useCallback } from 'react';

import useCover from '../hooks/useCover';
import useInView from '../hooks/useInView';
import {
  formatCollectionDuration,
  type FolderSummary,
} from '../lib/library-collections';
import player from '../lib/player';
import { logAndNotifyError } from '../lib/utils';
import Icon from './Icon';

type Props = {
  folder: FolderSummary;
};

function FolderCardInner({ folder }: Props) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const { ref, inView } = useInView<HTMLDivElement>();
  const coverUrl = useCover(folder.coverTrack, inView);

  const openFolder = useCallback(() => {
    void navigate({
      to: '/folders/$folderID',
      params: { folderID: folder.id },
    });
  }, [navigate, folder.id]);

  const playFolder = useCallback(
    (shuffle = false) => {
      if (folder.tracks.length === 0) return;
      const tracksToPlay = shuffle
        ? [...folder.tracks].sort(() => Math.random() - 0.5)
        : folder.tracks;
      void player.start(tracksToPlay, tracksToPlay[0].id, {
        type: 'folder',
        folderID: folder.id,
      });
    },
    [folder],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        openFolder();
      } else if (event.key === ' ') {
        event.preventDefault();
        playFolder(false);
      }
    },
    [openFolder, playFolder],
  );

  const handleContextMenu = useCallback(
    async (event: React.MouseEvent) => {
      event.preventDefault();
      const items = await Promise.all([
        MenuItem.new({
          text: t`Play`,
          action: () => playFolder(false),
        }),
        MenuItem.new({
          text: t`Shuffle`,
          action: () => playFolder(true),
        }),
        PredefinedMenuItem.new({ item: 'Separator' }),
        MenuItem.new({
          text: t`Play next`,
          action: () => {
            player.addNextInQueue(folder.tracks);
          },
        }),
        MenuItem.new({
          text: t`Add to queue`,
          action: () => {
            player.addToQueue(folder.tracks);
          },
        }),
        PredefinedMenuItem.new({ item: 'Separator' }),
        MenuItem.new({
          text: t`Show in file manager`,
          action: () => {
            void revealItemInDir(folder.coverTrack.path);
          },
        }),
      ]);

      const menu = await Menu.new({ items });
      await menu.popup().catch(logAndNotifyError);
    },
    [folder, playFolder, t],
  );

  const songCountLabel = plural(folder.trackCount, {
    one: '# song',
    other: '# songs',
  });
  const detailSuffix =
    folder.hiResCount > 0
      ? t`${folder.hiResCount} Hi-Res`
      : formatCollectionDuration(folder.totalDuration);

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      aria-label={`${folder.name} — ${songCountLabel}`}
      title={folder.path}
      onClick={openFolder}
      onKeyDown={handleKeyDown}
      onContextMenu={(event) => {
        void handleContextMenu(event);
      }}
      {...stylex.props(styles.card)}
    >
      <div {...stylex.props(styles.thumbWrap)}>
        {coverUrl != null ? (
          <img
            src={coverUrl}
            alt=""
            draggable={false}
            {...stylex.props(styles.thumb)}
          />
        ) : (
          <div {...stylex.props(styles.thumbFallback)} aria-hidden="true">
            <Icon name="folder" size={24} />
          </div>
        )}
      </div>

      <div {...stylex.props(styles.meta)}>
        <div {...stylex.props(styles.name)}>{folder.name}</div>
        <div {...stylex.props(styles.sub)}>
          {songCountLabel} · {detailSuffix}
        </div>
      </div>

      <button
        type="button"
        tabIndex={-1}
        aria-label={t`Play ${folder.name}`}
        title={t`Play ${folder.name}`}
        onClick={(event) => {
          event.stopPropagation();
          playFolder(false);
        }}
        {...stylex.props(styles.playButton)}
      >
        <Icon name="play" size={16} />
      </button>
    </div>
  );
}

const FolderCard = memo(FolderCardInner);
export default FolderCard;

const styles = stylex.create({
  card: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '14px',
    paddingTop: '10px',
    paddingBottom: '10px',
    paddingLeft: '10px',
    paddingRight: '12px',
    borderRadius: 'var(--radius-lg)',
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container)',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 28%, transparent)',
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
    transitionProperty: 'background-color, border-color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  thumbWrap: {
    width: '56px',
    height: '56px',
    borderRadius: 'var(--radius-md)',
    overflow: 'hidden',
    flexShrink: 0,
    backgroundColor: 'var(--md-sys-color-surface-container-highest)',
  },
  thumb: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
  },
  thumbFallback: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'var(--md-sys-color-primary)',
  },
  meta: {
    flexGrow: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: '3px',
  },
  name: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: '20px',
    fontWeight: 650,
    color: 'var(--md-sys-color-on-surface)',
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
    color: 'var(--md-sys-color-on-surface-variant)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  playButton: {
    width: '36px',
    height: '36px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-primary-container)',
    },
    color: 'var(--md-sys-color-primary)',
    cursor: 'pointer',
    transitionProperty: 'background-color, transform',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
});
