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
    display: 'grid',
    gridTemplateColumns: {
      default:
        '44px minmax(220px, 2fr) 72px minmax(140px, 1.15fr) minmax(150px, 1.25fr) minmax(90px, 0.85fr)',
      '@media (max-width: 1020px)':
        '44px minmax(180px, 2fr) 64px minmax(120px, 1.1fr) minmax(120px, 1.2fr)',
    },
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
    minWidth: 0,
    justifyContent: 'center',
    textAlign: 'center',
  },
  cellTrack: {
    minWidth: 0,
  },
  cellDuration: {
    minWidth: 0,
  },
  cellArtist: {
    minWidth: 0,
  },
  cellAlbum: {
    minWidth: 0,
  },
  cellGenre: {
    minWidth: 0,
    display: {
      default: 'flex',
      '@media (max-width: 1020px)': 'none',
    },
  },
});
