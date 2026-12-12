import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';

import TrackListHeaderCell from './TrackListHeaderCell';

type Props = {
  sortable?: boolean;
};

export default function TrackListHeader({ sortable = true }: Props) {
  const { t } = useLingui();

  return (
    <div
      {...stylex.props(styles.trackListHeader)}
      role="group"
      aria-label={t`Track list sorting options`}
    >
      <TrackListHeaderCell
        xstyle={styles.cellTrackPlaying}
        title="#"
        sortBy={null}
      />
      <TrackListHeaderCell
        xstyle={styles.cellTrack}
        title={t`Title`}
        sortBy={sortable ? 'Title' : null}
      />
      <TrackListHeaderCell
        xstyle={styles.cellDuration}
        title={t`Duration`}
        sortBy={sortable ? 'Duration' : null}
      />
      <TrackListHeaderCell
        xstyle={styles.cellArtist}
        title={t`Artist`}
        sortBy={sortable ? 'Artist' : null}
      />
      <TrackListHeaderCell
        xstyle={styles.cellAlbum}
        title={t`Album`}
        sortBy={sortable ? 'Album' : null}
      />
      <TrackListHeaderCell
        xstyle={styles.cellGenre}
        title={t`Genre`}
        sortBy={sortable ? 'Genre' : null}
      />
    </div>
  );
}

const styles = stylex.create({
  trackListHeader: {
    borderBottomWidth: '1px',
    borderBottomStyle: 'solid',
    borderBottomColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 35%, transparent)',
    color: 'var(--md-sys-color-on-surface-variant)',
    backgroundColor: 'var(--md-sys-color-surface-container-low)',
    display: 'flex',
    alignItems: 'center',
    width: '100%',
    paddingInline: '8px',
    paddingBlock: '4px',
    position: 'sticky',
    top: 0,
    zIndex: 5,
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: 'var(--md-sys-typescale-label-medium-line-height)',
    fontWeight: 550,
    fontVariationSettings: '"ROND" 60',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
  },
  cellTrackPlaying: {
    width: '44px',
    flexShrink: 0,
    justifyContent: 'center',
    textAlign: 'center',
  },
  cellTrack: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: '0%',
  },
  cellDuration: {
    width: '7%',
    minWidth: '70px',
    flexShrink: 0,
  },
  cellArtist: {
    width: '20%',
    flexShrink: 0,
  },
  cellAlbum: {
    width: '20%',
    flexShrink: 0,
  },
  cellGenre: {
    width: '20%',
    flexShrink: 0,
  },
});
