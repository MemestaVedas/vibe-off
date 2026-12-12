import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';

import useFormattedDuration from '../hooks/useFormattedDuration';
import { usePlayerState } from '../hooks/usePlayer';
import usePlayingTrack from '../hooks/usePlayingTrack';
import useUIStore from '../lib/ui-store';
import Cover from './Cover';
import Icon from './Icon';
import Queue from './Queue';

/**
 * Right column of the desktop shell: floating card with Info, Lyrics, and Queue tabs.
 */
export default function NowPlayingPanel() {
  const { t } = useLingui();
  const panelOpen = useUIStore((state) => state.panelOpen);
  const panelTab = useUIStore((state) => state.panelTab);
  const setPanelTab = useUIStore((state) => state.setPanelTab);
  const closePanel = useUIStore((state) => state.closePanel);

  const track = usePlayingTrack();
  const queue = usePlayerState((state) => state.queue);
  const queueCursor = usePlayerState((state) => state.queueCursor);
  const formattedDuration = useFormattedDuration(track?.duration ?? null);

  if (!panelOpen) {
    return null;
  }

  return (
    <aside aria-label={t`Now playing`} {...stylex.props(styles.panel)}>
      <div {...stylex.props(styles.header)}>
        <div
          role="tablist"
          aria-label={t`Now playing tabs`}
          {...stylex.props(styles.tabList)}
        >
          <button
            type="button"
            role="tab"
            aria-selected={panelTab === 'info'}
            onClick={() => setPanelTab('info')}
            {...stylex.props(
              styles.tab,
              panelTab === 'info' && styles.tabActive,
            )}
          >
            {t`Info`}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={panelTab === 'lyrics'}
            onClick={() => setPanelTab('lyrics')}
            {...stylex.props(
              styles.tab,
              panelTab === 'lyrics' && styles.tabActive,
            )}
          >
            {t`Lyrics`}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={panelTab === 'queue'}
            onClick={() => setPanelTab('queue')}
            {...stylex.props(
              styles.tab,
              panelTab === 'queue' && styles.tabActive,
            )}
          >
            {t`Queue`}
          </button>
        </div>

        <button
          type="button"
          title={t`Close panel`}
          aria-label={t`Close panel`}
          onClick={closePanel}
          {...stylex.props(styles.closeButton)}
        >
          &times;
        </button>
      </div>

      <div role="tabpanel" {...stylex.props(styles.body)}>
        {panelTab === 'info' &&
          (track == null ? (
            <div {...stylex.props(styles.emptyState)}>
              <Icon name="musicalNotes" size={28} />
              <p
                {...stylex.props(styles.emptyTitle)}
              >{t`Nothing is playing`}</p>
              <p {...stylex.props(styles.emptyHint)}>
                {t`Double-click a song to start playing`}
              </p>
            </div>
          ) : (
            <div {...stylex.props(styles.infoContent)}>
              <div {...stylex.props(styles.cover)}>
                <Cover track={track} noHorizontalBorder iconSize={36} />
              </div>

              <div {...stylex.props(styles.aboutCard)}>
                <h2 {...stylex.props(styles.aboutHeading)}>{t`About`}</h2>
                <dl {...stylex.props(styles.aboutList)}>
                  <div {...stylex.props(styles.aboutRow)}>
                    <dt {...stylex.props(styles.aboutTerm)}>{t`Track name`}</dt>
                    <dd {...stylex.props(styles.aboutDesc)} title={track.title}>
                      {track.title}
                    </dd>
                  </div>

                  <div {...stylex.props(styles.aboutRow)}>
                    <dt {...stylex.props(styles.aboutTerm)}>{t`Artist`}</dt>
                    <dd {...stylex.props(styles.aboutDesc)}>
                      {track.artists.length > 0
                        ? track.artists.join(', ')
                        : t`Unknown artist`}
                    </dd>
                  </div>

                  <div {...stylex.props(styles.aboutRow)}>
                    <dt {...stylex.props(styles.aboutTerm)}>{t`Album`}</dt>
                    <dd {...stylex.props(styles.aboutDesc)} title={track.album}>
                      {track.album}
                    </dd>
                  </div>

                  {track.track_no != null && (
                    <div {...stylex.props(styles.aboutRow)}>
                      <dt {...stylex.props(styles.aboutTerm)}>
                        {t`Track number`}
                      </dt>
                      <dd
                        {...stylex.props(styles.aboutDesc, styles.tabularNums)}
                      >
                        {track.track_no}
                      </dd>
                    </div>
                  )}

                  {track.track_of != null && (
                    <div {...stylex.props(styles.aboutRow)}>
                      <dt {...stylex.props(styles.aboutTerm)}>
                        {t`Total tracks`}
                      </dt>
                      <dd
                        {...stylex.props(styles.aboutDesc, styles.tabularNums)}
                      >
                        {track.track_of}
                      </dd>
                    </div>
                  )}

                  {track.year != null && (
                    <div {...stylex.props(styles.aboutRow)}>
                      <dt {...stylex.props(styles.aboutTerm)}>{t`Year`}</dt>
                      <dd
                        {...stylex.props(styles.aboutDesc, styles.tabularNums)}
                      >
                        {track.year}
                      </dd>
                    </div>
                  )}

                  {track.genres.length > 0 && (
                    <div {...stylex.props(styles.aboutRow)}>
                      <dt {...stylex.props(styles.aboutTerm)}>{t`Genre`}</dt>
                      <dd {...stylex.props(styles.aboutDesc)}>
                        {track.genres.join(', ')}
                      </dd>
                    </div>
                  )}

                  <div {...stylex.props(styles.aboutRow)}>
                    <dt {...stylex.props(styles.aboutTerm)}>{t`Duration`}</dt>
                    <dd {...stylex.props(styles.aboutDesc, styles.tabularNums)}>
                      {formattedDuration}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          ))}

        {panelTab === 'lyrics' && (
          <div {...stylex.props(styles.emptyState)}>
            <Icon name="microphone" size={28} />
            <p {...stylex.props(styles.emptyTitle)}>{t`No lyrics yet`}</p>
            <p {...stylex.props(styles.emptyHint)}>
              {t`Lyrics will appear here once lyrics support is added.`}
            </p>
          </div>
        )}

        {panelTab === 'queue' && (
          <Queue queue={queue} queueCursor={queueCursor} />
        )}
      </div>
    </aside>
  );
}

const styles = stylex.create({
  panel: {
    width: 'var(--shell-panel-width)',
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: '12px',
    minHeight: 0,
    paddingBlock: '14px',
    paddingInline: '14px',
    borderRadius: 'var(--shell-radius)',
    backgroundColor: 'var(--md-sys-color-surface-container)',
    boxShadow: {
      default: 'var(--elevation-1)',
      '@media (max-width: 900px)': 'var(--elevation-2)',
    },
    position: {
      default: 'relative',
      '@media (max-width: 900px)': 'absolute',
    },
    top: {
      default: 'auto',
      '@media (max-width: 900px)': '0px',
    },
    right: {
      default: 'auto',
      '@media (max-width: 900px)': 'var(--shell-gutter)',
    },
    bottom: {
      default: 'auto',
      '@media (max-width: 900px)': '0px',
    },
    zIndex: {
      default: 'auto',
      '@media (max-width: 900px)': 40,
    },
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '8px',
    flexShrink: 0,
  },
  tabList: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '4px',
  },
  tab: {
    height: '30px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    lineHeight: 'var(--md-sys-typescale-label-large-line-height)',
    fontWeight: 500,
    cursor: 'pointer',
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--md-sys-motion-duration-hover)',
  },
  tabActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-secondary-container)',
      ':hover': 'var(--md-sys-color-secondary-container)',
    },
    color: 'var(--md-sys-color-on-secondary-container)',
  },
  closeButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '28px',
    height: '28px',
    flexShrink: 0,
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    fontSize: '18px',
    lineHeight: 1,
    cursor: 'pointer',
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--md-sys-motion-duration-hover)',
  },
  body: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minHeight: 0,
    overflowY: 'auto',
  },
  infoContent: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '14px',
  },
  cover: {
    width: '100%',
    borderRadius: 'var(--radius-lg)',
    overflow: 'hidden',
    flexShrink: 0,
  },
  aboutCard: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '12px',
    paddingBlock: '14px',
    paddingInline: '16px',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--md-sys-color-surface-container-high)',
  },
  aboutHeading: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-title-medium-size)',
    lineHeight: 'var(--md-sys-typescale-title-medium-line-height)',
    fontWeight: 600,
    color: 'var(--md-sys-color-on-surface)',
  },
  aboutList: {
    margin: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: '8px',
  },
  aboutRow: {
    display: 'grid',
    gridTemplateColumns: '104px 1fr',
    columnGap: '8px',
    alignItems: 'baseline',
  },
  aboutTerm: {
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    lineHeight: 'var(--md-sys-typescale-label-large-line-height)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  aboutDesc: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    color: 'var(--md-sys-color-on-surface)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  tabularNums: {
    fontVariantNumeric: 'tabular-nums',
  },
  emptyState: {
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    rowGap: '8px',
    paddingInline: '16px',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  emptyTitle: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-title-medium-size)',
    lineHeight: 'var(--md-sys-typescale-title-medium-line-height)',
    fontWeight: 600,
    color: 'var(--md-sys-color-on-surface)',
  },
  emptyHint: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
});
