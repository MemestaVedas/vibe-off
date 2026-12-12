import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';

import Link from '../elements/Link';
import type { Track } from '../generated/typings';
import Cover from './Cover';
import Icon from './Icon';

type Props = {
  trackPlaying: Track | null;
};

export default function PlayingBarInfo({ trackPlaying }: Props) {
  const { t } = useLingui();

  if (trackPlaying == null) {
    return (
      <div {...stylex.props(styles.info)}>
        <div {...stylex.props(styles.placeholderCover)} aria-hidden="true">
          <Icon name="musicalNotes" size={20} />
        </div>
        <div {...stylex.props(styles.metas)}>
          <span {...stylex.props(styles.emptyTitle)}>
            {t`Nothing is playing`}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div {...stylex.props(styles.info)}>
      <div {...stylex.props(styles.cover)}>
        <Cover track={trackPlaying} noHorizontalBorder iconSize={20} />
      </div>
      <div {...stylex.props(styles.metas)}>
        <strong {...stylex.props(styles.title)} title={trackPlaying.title}>
          {trackPlaying.title}
        </strong>
        <div {...stylex.props(styles.subtitle)}>
          <Link
            inheritColor
            type="normal"
            linkOptions={
              trackPlaying.is_compilation
                ? {
                    to: '/artists/presets/compilations',
                    search: { focused_album: trackPlaying.album },
                  }
                : {
                    to: '/artists/$artistID',
                    params: { artistID: trackPlaying.album_artist },
                  }
            }
          >
            {trackPlaying.artists.join(', ')}
          </Link>
          &nbsp;—&nbsp;
          <Link
            inheritColor
            type="normal"
            linkOptions={
              trackPlaying.is_compilation
                ? {
                    to: '/artists/presets/compilations',
                    search: { focused_album: trackPlaying.album },
                  }
                : {
                    to: '/artists/$artistID',
                    params: { artistID: trackPlaying.album_artist },
                    search: { focused_album: trackPlaying.album },
                  }
            }
          >
            {trackPlaying.album}
          </Link>
        </div>
      </div>
    </div>
  );
}

const styles = stylex.create({
  info: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '12px',
    minWidth: 0,
  },
  cover: {
    width: '48px',
    height: '48px',
    flexShrink: 0,
    borderRadius: 'var(--radius-md)',
    overflow: 'hidden',
    boxShadow: 'var(--elevation-1)',
  },
  placeholderCover: {
    width: '48px',
    height: '48px',
    flexShrink: 0,
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--md-sys-color-surface-container-highest)',
    color: 'var(--md-sys-color-on-surface-variant)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metas: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '2px',
    minWidth: 0,
    flexGrow: 1,
  },
  title: {
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    fontWeight: 620,
    fontVariationSettings: '"ROND" 25',
    color: 'var(--md-sys-color-on-surface)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  emptyTitle: {
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  subtitle: {
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    lineHeight: 'var(--md-sys-typescale-label-large-line-height)',
    color: 'var(--md-sys-color-on-surface-variant)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
});
