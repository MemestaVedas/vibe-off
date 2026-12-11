import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';

import usePlayingTrack from '../hooks/usePlayingTrack';
import Cover from './Cover';

/**
 * Right column of the desktop shell: the track that is playing right now
 */
export default function NowPlayingPanel() {
  const { t } = useLingui();
  const track = usePlayingTrack();

  return (
    <aside aria-label={t`Now playing`} {...stylex.props(styles.panel)}>
      <h2 {...stylex.props(styles.title)}>{t`Now playing`}</h2>

      {track == null ? (
        <p {...stylex.props(styles.empty)}>{t`Nothing is playing`}</p>
      ) : (
        <div {...stylex.props(styles.content)}>
          <div {...stylex.props(styles.cover)}>
            <Cover track={track} noHorizontalBorder iconSize={36} />
          </div>
          <div {...stylex.props(styles.metas)}>
            <span {...stylex.props(styles.trackTitle)} title={track.title}>
              {track.title}
            </span>
            <span {...stylex.props(styles.artist)}>
              {track.artists.length > 0
                ? track.artists.join(', ')
                : t`Unknown artist`}
            </span>
            <span {...stylex.props(styles.album)} title={track.album}>
              {track.album}
            </span>
          </div>
        </div>
      )}
    </aside>
  );
}

const styles = stylex.create({
  panel: {
    width: 'var(--shell-panel-width)',
    flexShrink: 0,
    display: {
      default: 'flex',
      '@media (max-width: 1100px)': 'none',
    },
    flexDirection: 'column',
    rowGap: 16,
    minHeight: 0,
    paddingBlock: 16,
    paddingInline: 16,
    borderRadius: 'var(--shell-radius)',
    backgroundColor: 'var(--md-sys-color-surface-container)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'var(--md-sys-color-outline-variant)',
    overflowY: 'auto',
  },
  title: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-title-large-size)',
    lineHeight: 'var(--md-sys-typescale-title-large-line-height)',
    fontWeight: 500,
    color: 'var(--md-sys-color-on-surface)',
  },
  empty: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  content: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: 16,
    minHeight: 0,
  },
  cover: {
    width: '100%',
    borderRadius: 'var(--md-sys-shape-corner-extra-large)',
    overflow: 'hidden',
  },
  metas: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: 4,
  },
  trackTitle: {
    fontSize: 'var(--md-sys-typescale-headline-medium-size)',
    lineHeight: 'var(--md-sys-typescale-headline-medium-line-height)',
    fontWeight: 500,
    color: 'var(--md-sys-color-on-surface)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  artist: {
    fontSize: 'var(--md-sys-typescale-title-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  album: {
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
    opacity: 0.75,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
});
