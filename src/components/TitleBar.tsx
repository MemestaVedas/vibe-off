import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, useState } from 'react';

import SettingsBridge from '../lib/bridge-settings';
import { logAndNotifyError } from '../lib/utils';

type WindowButtonProps = {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
};

function WindowButton({
  label,
  onClick,
  danger = false,
  children,
}: WindowButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      {...stylex.props(
        styles.windowButton,
        danger && styles.windowButtonDanger,
      )}
    >
      {children}
    </button>
  );
}

/**
 * Custom window title bar, drawn instead of the native Windows one
 * (the window is created with `decorations: false`).
 *
 * It holds the app name, the app menu button and the window controls. The whole
 * bar is a drag region, so the window can be moved and maximized by double click.
 */
export default function TitleBar() {
  const { t } = useLingui();
  const [isMaximized, setIsMaximized] = useState(false);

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
      <span {...stylex.props(styles.brand)} data-tauri-drag-region>
        Museeks
      </span>

      <div {...stylex.props(styles.actions)}>
        <WindowButton
          label={t`Menu`}
          onClick={() => {
            SettingsBridge.popupMenu().catch(logAndNotifyError);
          }}
        >
          <svg {...iconProps}>
            <circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" />
            <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
            <circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" />
          </svg>
        </WindowButton>

        <WindowButton
          label={t`Minimize`}
          onClick={() => {
            appWindow.minimize().catch(logAndNotifyError);
          }}
        >
          <svg {...iconProps}>
            <path d="M5 12h14" />
          </svg>
        </WindowButton>

        <WindowButton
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
        </WindowButton>

        <WindowButton
          label={t`Close`}
          danger
          onClick={() => {
            appWindow.close().catch(logAndNotifyError);
          }}
        >
          <svg {...iconProps}>
            <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
          </svg>
        </WindowButton>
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

const styles = stylex.create({
  titleBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 'var(--shell-titlebar-height)',
    flexShrink: 0,
    paddingInlineStart: 14,
    paddingInlineEnd: 4,
    userSelect: 'none',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  brand: {
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    lineHeight: 'var(--md-sys-typescale-label-large-line-height)',
    fontWeight: 700,
    letterSpacing: '0.16em',
    textTransform: 'uppercase',
    color: 'var(--md-sys-color-on-surface)',
    opacity: 0.8,
    pointerEvents: 'none',
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    columnGap: 2,
  },
  windowButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 34,
    height: 28,
    borderRadius: 'var(--md-sys-shape-corner-full)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--md-sys-motion-duration-short)',
    transitionTimingFunction: 'var(--md-sys-motion-easing-standard)',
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
