import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, useState } from 'react';

import SettingsBridge from '../lib/bridge-settings';
import useUIStore from '../lib/ui-store';
import { logAndNotifyError } from '../lib/utils';
import Icon from './Icon';
import Search from './Search';

type ChromeButtonProps = {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
};

function ChromeButton({
  label,
  onClick,
  active = false,
  children,
}: ChromeButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active ? true : undefined}
      {...stylex.props(styles.circleBtn, active && styles.circleBtnActive)}
    >
      {children}
    </button>
  );
}

/**
 * Sosu-style 48 px custom window title bar:
 * - Normal mode: left brand menu button, center `< >` history circles + Search pill,
 *   right panel toggle, settings gear, and Windows-style `- □ ×` controls.
 * - Fullscreen Stage mode (`stageOpen`): floats over the stage with brand + exit-fullscreen
 *   pill on left and window controls on right.
 */
export default function TitleBar() {
  const { t } = useLingui();
  const router = useRouter();
  const navigate = useNavigate();
  const [isMaximized, setIsMaximized] = useState(false);
  const panelOpen = useUIStore((state) => state.panelOpen);
  const togglePanel = useUIStore((state) => state.togglePanel);
  const stageOpen = useUIStore((state) => state.stageOpen);
  const closeStage = useUIStore((state) => state.closeStage);

  useEffect(() => {
    const appWindow = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    let disposed = false;

    const syncMaximized = () => {
      appWindow.isMaximized().then(setIsMaximized).catch(logAndNotifyError);
    };

    syncMaximized();

    appWindow
      .onResized(syncMaximized)
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(logAndNotifyError);

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const appWindow = getCurrentWindow();

  return (
    <header
      {...stylex.props(styles.titleBar, stageOpen && styles.titleBarFullscreen)}
      data-tauri-drag-region
    >
      <div {...stylex.props(styles.leftZone)} data-tauri-drag-region>
        <button
          type="button"
          onClick={() => {
            SettingsBridge.popupMenu().catch(logAndNotifyError);
          }}
          title={t`Menu`}
          aria-label={t`Menu`}
          {...stylex.props(
            styles.brandButton,
            stageOpen && styles.brandButtonFullscreen,
          )}
        >
          <span
            {...stylex.props(
              styles.brandBadge,
              stageOpen && styles.brandBadgeFullscreen,
            )}
            aria-hidden="true"
          >
            <Icon name="musicalNotes" size={16} />
          </span>
          <span {...stylex.props(styles.brandText)}>vibe-off</span>
        </button>

        {stageOpen && (
          <button
            type="button"
            title={t`Exit fullscreen`}
            aria-label={t`Exit fullscreen`}
            onClick={closeStage}
            {...stylex.props(styles.exitFullscreenBtn)}
          >
            <svg {...iconProps}>
              <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
            </svg>
          </button>
        )}
      </div>

      <div {...stylex.props(styles.centerZone)} data-tauri-drag-region>
        {!stageOpen && (
          <>
            <div {...stylex.props(styles.historyGroup)}>
              <ChromeButton
                label={t`Back`}
                onClick={() => {
                  router.history.back();
                }}
              >
                <svg {...iconProps}>
                  <path d="M15 6l-6 6 6 6" />
                </svg>
              </ChromeButton>
              <ChromeButton
                label={t`Forward`}
                onClick={() => {
                  router.history.forward();
                }}
              >
                <svg {...iconProps}>
                  <path d="M9 6l6 6-6 6" />
                </svg>
              </ChromeButton>
            </div>
            <div {...stylex.props(styles.searchWrap)}>
              <Search />
            </div>
          </>
        )}
      </div>

      <div {...stylex.props(styles.rightZone)} data-tauri-drag-region>
        {!stageOpen && (
          <>
            <button
              type="button"
              title={t`Toggle now playing panel`}
              aria-label={t`Toggle now playing panel`}
              aria-pressed={panelOpen}
              onClick={togglePanel}
              {...stylex.props(
                styles.actionIconBtn,
                panelOpen && styles.actionIconBtnActive,
              )}
            >
              <svg {...iconProps}>
                <rect x="3" y="4" width="18" height="16" rx="3" />
                <path d="M14 4v16" />
              </svg>
            </button>
            <button
              type="button"
              title={t`Settings`}
              aria-label={t`Settings`}
              onClick={() => {
                void navigate({ to: '/settings/ui' });
              }}
              {...stylex.props(styles.actionIconBtn)}
            >
              <Icon name="settings" size={16} />
            </button>
          </>
        )}

        <div
          {...stylex.props(
            styles.windowControls,
            stageOpen && styles.windowControlsFullscreen,
          )}
        >
          <button
            type="button"
            title={t`Minimize`}
            aria-label={t`Minimize`}
            onClick={() => {
              appWindow.minimize().catch(logAndNotifyError);
            }}
            {...stylex.props(
              styles.winBtn,
              stageOpen && styles.winBtnFullscreen,
            )}
          >
            <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
              <path
                d="M2 6h8"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinecap="round"
              />
            </svg>
          </button>

          <button
            type="button"
            title={isMaximized ? t`Restore` : t`Maximize`}
            aria-label={isMaximized ? t`Restore` : t`Maximize`}
            onClick={() => {
              appWindow.toggleMaximize().catch(logAndNotifyError);
            }}
            {...stylex.props(
              styles.winBtn,
              stageOpen && styles.winBtnFullscreen,
            )}
          >
            {isMaximized ? (
              <svg
                viewBox="0 0 12 12"
                width="11"
                height="11"
                aria-hidden="true"
              >
                <rect
                  x="2"
                  y="4"
                  width="6"
                  height="6"
                  rx="1"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                />
                <path
                  d="M4 4V2.5A.5.5 0 0 1 4.5 2H9.5a.5.5 0 0 1 .5.5v5a.5.5 0 0 1-.5.5H8"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                />
              </svg>
            ) : (
              <svg
                viewBox="0 0 12 12"
                width="11"
                height="11"
                aria-hidden="true"
              >
                <rect
                  x="2"
                  y="2"
                  width="8"
                  height="8"
                  rx="1.2"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.25"
                />
              </svg>
            )}
          </button>

          <button
            type="button"
            title={t`Close`}
            aria-label={t`Close`}
            onClick={() => {
              appWindow.close().catch(logAndNotifyError);
            }}
            {...stylex.props(
              styles.winBtn,
              styles.winBtnClose,
              stageOpen && styles.winBtnFullscreen,
            )}
          >
            <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
              <path
                d="M2.5 2.5l7 7M9.5 2.5l-7 7"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}

const iconProps = {
  viewBox: '0 0 24 24',
  width: 15,
  height: 15,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

const styles = stylex.create({
  titleBar: {
    position: 'relative',
    flexShrink: 0,
    zIndex: 70,
    display: 'grid',
    gridTemplateColumns: '1fr auto 1fr',
    alignItems: 'center',
    columnGap: '12px',
    height: '48px',
    paddingInline: '14px',
    backgroundColor: 'transparent',
    userSelect: 'none',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  titleBarFullscreen: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
  },
  leftZone: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-start',
    columnGap: '8px',
    minWidth: 0,
  },
  brandButton: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '9px',
    height: '32px',
    paddingInlineStart: '4px',
    paddingInlineEnd: '10px',
    borderRadius: 'var(--radius-md)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container)',
    },
    color: 'var(--md-sys-color-on-surface)',
    cursor: 'pointer',
  },
  brandButtonFullscreen: {
    borderRadius: 'var(--radius-pill)',
    backgroundColor: {
      default:
        'var(--stage-pill-bg, color-mix(in srgb, var(--md-sys-color-primary) 54%, color-mix(in srgb, var(--md-sys-color-on-primary) 10%, transparent)))',
      ':hover':
        'var(--stage-pill-bg-hover, color-mix(in srgb, var(--md-sys-color-primary) 42%, color-mix(in srgb, var(--md-sys-color-on-primary) 22%, transparent)))',
    },
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
  },
  brandBadge: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '24px',
    height: '24px',
    borderRadius: 'var(--radius-sm)',
    backgroundColor: 'var(--md-sys-color-primary-container)',
    color: 'var(--md-sys-color-on-primary-container)',
  },
  brandBadgeFullscreen: {
    borderRadius: 'var(--radius-pill)',
    backgroundColor:
      'var(--stage-pill-bg-hover, color-mix(in srgb, var(--md-sys-color-on-primary) 18%, transparent))',
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
  },
  brandText: {
    fontFamily: 'var(--font-display)',
    fontSize: '14px',
    lineHeight: '18px',
    fontWeight: 780,
    letterSpacing: '0.01em',
  },
  exitFullscreenBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '32px',
    height: '32px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'var(--stage-pill-bg, color-mix(in srgb, var(--md-sys-color-primary) 54%, color-mix(in srgb, var(--md-sys-color-on-primary) 10%, transparent)))',
      ':hover':
        'var(--stage-pill-bg-hover, color-mix(in srgb, var(--md-sys-color-primary) 42%, color-mix(in srgb, var(--md-sys-color-on-primary) 22%, transparent)))',
    },
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
    cursor: 'pointer',
  },
  centerZone: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: '8px',
    minWidth: 0,
  },
  historyGroup: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '4px',
    flexShrink: 0,
  },
  circleBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '32px',
    height: '32px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container)',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
  },
  circleBtnActive: {
    backgroundColor: 'var(--md-sys-color-secondary-container)',
    color: 'var(--md-sys-color-on-secondary-container)',
  },
  searchWrap: {
    width: {
      default: '340px',
      '@media (max-width: 960px)': '220px',
    },
    minWidth: '170px',
    flexShrink: 1,
  },
  rightZone: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: '6px',
    minWidth: 0,
  },
  actionIconBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '32px',
    height: '32px',
    borderRadius: 'var(--radius-sm)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
  },
  actionIconBtnActive: {
    backgroundColor: 'var(--md-sys-color-secondary-container)',
    color: 'var(--md-sys-color-on-secondary-container)',
  },
  windowControls: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '2px',
    marginLeft: '4px',
  },
  windowControlsFullscreen: {
    paddingInline: '4px',
    height: '32px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor:
      'var(--stage-pill-bg, color-mix(in srgb, var(--md-sys-color-primary) 54%, color-mix(in srgb, var(--md-sys-color-on-primary) 10%, transparent)))',
  },
  winBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '34px',
    height: '30px',
    borderRadius: 'var(--radius-sm)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
  },
  winBtnFullscreen: {
    borderRadius: 'var(--radius-pill)',
    width: '28px',
    height: '26px',
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'var(--stage-pill-bg-hover, color-mix(in srgb, var(--md-sys-color-on-primary) 16%, transparent))',
    },
  },
  winBtnClose: {
    backgroundColor: {
      default: 'transparent',
      ':hover': '#e81123',
    },
    color: {
      default: 'var(--md-sys-color-on-surface-variant)',
      ':hover': '#ffffff',
    },
  },
});
