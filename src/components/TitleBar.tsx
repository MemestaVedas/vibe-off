import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useRouter } from '@tanstack/react-router';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, useState } from 'react';

import SettingsBridge from '../lib/bridge-settings';
import useUIStore from '../lib/ui-store';
import { logAndNotifyError } from '../lib/utils';
import Search from './Search';

type ChromeButtonProps = {
  label: string;
  onClick: () => void;
  active?: boolean;
  round?: boolean;
  danger?: boolean;
  children: React.ReactNode;
};

function ChromeButton({
  label,
  onClick,
  active = false,
  round = false,
  danger = false,
  children,
}: ChromeButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active ? true : undefined}
      {...stylex.props(
        styles.chromeButton,
        round && styles.chromeButtonRound,
        active && styles.chromeButtonActive,
        danger && styles.windowButtonDanger,
      )}
    >
      {children}
    </button>
  );
}

/**
 * Custom window title bar drawn on the canvas instead of the native Windows frame.
 * Holds the app menu button, back/forward history, search pill, now-playing panel
 * toggle, and window controls.
 */
export default function TitleBar() {
  const { t } = useLingui();
  const router = useRouter();
  const [isMaximized, setIsMaximized] = useState(false);
  const panelOpen = useUIStore((state) => state.panelOpen);
  const togglePanel = useUIStore((state) => state.togglePanel);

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
    <header {...stylex.props(styles.titleBar)} data-tauri-drag-region>
      <div {...stylex.props(styles.leftZone)} data-tauri-drag-region>
        <button
          type="button"
          onClick={() => {
            SettingsBridge.popupMenu().catch(logAndNotifyError);
          }}
          title={t`Menu`}
          aria-label={t`Menu`}
          {...stylex.props(styles.brandButton)}
        >
          <span {...stylex.props(styles.brandBadge)} aria-hidden="true">
            <svg {...menuIconProps}>
              <circle cx="12" cy="12" r="3" />
              <path d="M5 7h14M5 17h14" />
            </svg>
          </span>
          <span {...stylex.props(styles.brandText)}>Museeks</span>
        </button>
      </div>

      <div {...stylex.props(styles.centerZone)}>
        <div {...stylex.props(styles.navButtons)}>
          <ChromeButton
            label={t`Back`}
            round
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
            round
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
      </div>

      <div {...stylex.props(styles.rightZone)} data-tauri-drag-region>
        <ChromeButton
          label={t`Toggle now playing panel`}
          active={panelOpen}
          onClick={togglePanel}
        >
          <svg {...iconProps}>
            <rect x="3" y="4" width="18" height="16" rx="3" />
            <path d="M14 4v16" />
          </svg>
        </ChromeButton>

        <ChromeButton
          label={t`Minimize`}
          onClick={() => {
            appWindow.minimize().catch(logAndNotifyError);
          }}
        >
          <svg {...iconProps}>
            <path d="M5 12h14" />
          </svg>
        </ChromeButton>

        <ChromeButton
          label={isMaximized ? t`Restore` : t`Maximize`}
          onClick={() => {
            appWindow.toggleMaximize().catch(logAndNotifyError);
          }}
        >
          {isMaximized ? (
            <svg {...iconProps}>
              <rect x="4" y="8" width="12" height="12" rx="3.5" />
              <path d="M8 8V6.5A2.5 2.5 0 0 1 10.5 4H17.5A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H16" />
            </svg>
          ) : (
            <svg {...iconProps}>
              <rect x="5" y="5" width="14" height="14" rx="4" />
            </svg>
          )}
        </ChromeButton>

        <ChromeButton
          label={t`Close`}
          danger
          onClick={() => {
            appWindow.close().catch(logAndNotifyError);
          }}
        >
          <svg {...iconProps}>
            <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
          </svg>
        </ChromeButton>
      </div>
    </header>
  );
}

const iconProps = {
  viewBox: '0 0 24 24',
  width: 16,
  height: 16,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

const menuIconProps = {
  viewBox: '0 0 24 24',
  width: 14,
  height: 14,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

const styles = stylex.create({
  titleBar: {
    display: 'grid',
    gridTemplateColumns: '1fr auto 1fr',
    alignItems: 'center',
    columnGap: '8px',
    height: 'var(--shell-titlebar-height)',
    flexShrink: 0,
    paddingInline: 'var(--shell-gutter)',
    backgroundColor: 'transparent',
    userSelect: 'none',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  leftZone: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-start',
    minWidth: 0,
  },
  brandButton: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
    height: '28px',
    paddingInlineStart: '4px',
    paddingInlineEnd: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
    color: 'var(--md-sys-color-on-surface)',
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--md-sys-motion-duration-hover)',
    transitionTimingFunction: 'var(--md-sys-motion-easing-standard)',
  },
  brandBadge: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '22px',
    height: '22px',
    borderRadius: 'var(--radius-sm)',
    backgroundColor: 'var(--md-sys-color-primary-container)',
    color: 'var(--md-sys-color-on-primary-container)',
  },
  brandText: {
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    lineHeight: 'var(--md-sys-typescale-label-large-line-height)',
    fontWeight: 700,
    letterSpacing: '0.12em',
    textTransform: 'uppercase',
  },
  centerZone: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
    minWidth: 0,
  },
  navButtons: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '4px',
    flexShrink: 0,
  },
  searchWrap: {
    width: {
      default: '340px',
      '@media (max-width: 900px)': '220px',
    },
    minWidth: '180px',
    flexShrink: 1,
  },
  rightZone: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: '2px',
    minWidth: 0,
  },
  chromeButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '32px',
    height: '28px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--md-sys-motion-duration-hover)',
    transitionTimingFunction: 'var(--md-sys-motion-easing-standard)',
  },
  chromeButtonRound: {
    width: '28px',
    height: '28px',
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container)',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
  },
  chromeButtonActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-secondary-container)',
      ':hover': 'var(--md-sys-color-secondary-container)',
    },
    color: 'var(--md-sys-color-on-secondary-container)',
  },
  windowButtonDanger: {
    color: {
      default: 'var(--md-sys-color-on-surface-variant)',
      ':hover': 'var(--md-sys-color-error)',
    },
    backgroundColor: {
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-error) 20%, transparent)',
    },
  },
});
