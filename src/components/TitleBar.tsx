import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useRouter } from '@tanstack/react-router';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, useState } from 'react';

import SettingsBridge from '../lib/bridge-settings';
import useUIStore from '../lib/ui-store';
import { logAndNotifyError } from '../lib/utils';
import Search from './Search';

type WindowControlKind = 'min' | 'max' | 'restore' | 'close';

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
      {...stylex.props(
        styles.chromeButton,
        active && styles.chromeButtonActive,
      )}
    >
      {children}
    </button>
  );
}

/**
 * Custom window title bar drawn over the living canvas as three balanced floating
 * frosted capsules: `[vibe-off | < >]`, the Breathing Energy Search pill, and
 * `[Panel Toggle] + M3E Window Controls Pill` with full-pill hover energy ripple.
 */
export default function TitleBar() {
  const { t } = useLingui();
  const router = useRouter();
  const [isMaximized, setIsMaximized] = useState(false);
  const [hoveredControl, setHoveredControl] =
    useState<WindowControlKind | null>(null);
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

  const tooltipText =
    hoveredControl === 'min'
      ? t`Minimize`
      : hoveredControl === 'max'
        ? t`Maximize`
        : hoveredControl === 'restore'
          ? t`Restore`
          : hoveredControl === 'close'
            ? t`Close`
            : null;

  return (
    <header
      {...stylex.props(styles.titleBar, stageOpen && styles.titleBarFullscreen)}
      data-tauri-drag-region
    >
      <div {...stylex.props(styles.leftZone)} data-tauri-drag-region>
        <div
          {...stylex.props(
            styles.brandCapsule,
            stageOpen && styles.brandCapsuleFullscreen,
          )}
        >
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
              <svg {...menuIconProps}>
                <circle cx="12" cy="12" r="3" />
                <path d="M5 7h14M5 17h14" />
              </svg>
            </span>
            <span {...stylex.props(styles.brandText)}>vibe-off</span>
          </button>
        </div>

        {!stageOpen && (
          <div {...stylex.props(styles.historyCapsule)}>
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
        )}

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
          <div {...stylex.props(styles.searchWrap)}>
            <Search />
          </div>
        )}
      </div>

      <div {...stylex.props(styles.rightZone)} data-tauri-drag-region>
        {!stageOpen && (
          <button
            type="button"
            title={t`Toggle now playing panel`}
            aria-label={t`Toggle now playing panel`}
            aria-pressed={panelOpen}
            onClick={togglePanel}
            {...stylex.props(
              styles.panelToggle,
              panelOpen && styles.panelToggleActive,
            )}
          >
            <svg {...iconProps}>
              <rect x="3" y="4" width="18" height="16" rx="3" />
              <path d="M14 4v16" />
            </svg>
          </button>
        )}

        <div {...stylex.props(styles.windowPillOuter)}>
          <div {...stylex.props(styles.windowPill)}>
            <div
              aria-hidden="true"
              {...stylex.props(
                styles.pillRipple,
                hoveredControl === 'min' && styles.pillRippleMin,
                hoveredControl === 'max' && styles.pillRippleMax,
                hoveredControl === 'restore' && styles.pillRippleRestore,
                hoveredControl === 'close' && styles.pillRippleClose,
              )}
            />

            <button
              type="button"
              aria-label={t`Minimize`}
              onMouseEnter={() => setHoveredControl('min')}
              onMouseLeave={() => setHoveredControl(null)}
              onFocus={() => setHoveredControl('min')}
              onBlur={() => setHoveredControl(null)}
              onClick={() => {
                appWindow.minimize().catch(logAndNotifyError);
              }}
              {...stylex.props(
                styles.winCtrlButton,
                styles.winCtrlMin,
                hoveredControl === 'min' && styles.winCtrlButtonHoveredMin,
              )}
            >
              {/* M3E rounded inverted triangle */}
              <svg
                viewBox="0 0 24 24"
                width="15"
                height="15"
                aria-hidden="true"
              >
                <path
                  d="M6.8 6.5h10.4c1.7 0 2.7 1.9 1.8 3.3l-5.2 8.2c-.8 1.3-2.8 1.3-3.6 0L5 9.8C4.1 8.4 5.1 6.5 6.8 6.5Z"
                  fill="currentColor"
                />
              </svg>
            </button>

            <span
              aria-hidden="true"
              {...stylex.props(
                styles.winDivider,
                hoveredControl != null && styles.winDividerSoft,
              )}
            />

            <button
              type="button"
              aria-label={isMaximized ? t`Restore` : t`Maximize`}
              onMouseEnter={() =>
                setHoveredControl(isMaximized ? 'restore' : 'max')
              }
              onMouseLeave={() => setHoveredControl(null)}
              onFocus={() => setHoveredControl(isMaximized ? 'restore' : 'max')}
              onBlur={() => setHoveredControl(null)}
              onClick={() => {
                appWindow.toggleMaximize().catch(logAndNotifyError);
              }}
              {...stylex.props(
                styles.winCtrlButton,
                isMaximized ? styles.winCtrlRestore : styles.winCtrlMax,
                hoveredControl === 'max' && styles.winCtrlButtonHoveredMax,
                hoveredControl === 'restore' &&
                  styles.winCtrlButtonHoveredRestore,
              )}
            >
              {isMaximized ? (
                /* M3E Bun (stacked rounded double-pill) */
                <svg
                  viewBox="0 0 24 24"
                  width="15"
                  height="15"
                  aria-hidden="true"
                >
                  <rect
                    x="4.5"
                    y="4.5"
                    width="15"
                    height="7"
                    rx="3.5"
                    fill="currentColor"
                  />
                  <rect
                    x="4.5"
                    y="12.5"
                    width="15"
                    height="7"
                    rx="3.5"
                    fill="currentColor"
                  />
                </svg>
              ) : (
                /* M3E Very Sunny (8-lobed scalloped sun) */
                <svg
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  aria-hidden="true"
                >
                  <path
                    d="M12 2.2c.8 0 1.4.6 1.8 1.2.4.7 1.3.9 2 .6.7-.3 1.5-.1 1.9.5.5.6.5 1.4.3 2.1-.2.7.2 1.5.9 1.8.7.3 1.2 1 1.1 1.8-.1.8-.7 1.4-1.3 1.8-.6.4-.8 1.3-.4 2 .4.7.2 1.5-.4 2-.6.5-1.4.5-2.1.3-.7-.2-1.5.2-1.8.9-.3.7-1 1.2-1.8 1.1-.8-.1-1.4-.7-1.8-1.3-.4-.6-1.3-.8-2-.4-.7.4-1.5.2-2-.4-.5-.6-.5-1.4-.3-2.1.2-.7-.2-1.5-.9-1.8-.7-.3-1.2-1-1.1-1.8.1-.8.7-1.4 1.3-1.8.6-.4.8-1.3.4-2-.4-.7-.2-1.5.4-2 .6-.5 1.4-.5 2.1-.3.7.2 1.5-.2 1.8-.9.3-.7 1-1.2 1.8-1.2Z"
                    fill="currentColor"
                  />
                </svg>
              )}
            </button>

            <span
              aria-hidden="true"
              {...stylex.props(
                styles.winDivider,
                hoveredControl != null && styles.winDividerSoft,
              )}
            />

            <button
              type="button"
              aria-label={t`Close`}
              onMouseEnter={() => setHoveredControl('close')}
              onMouseLeave={() => setHoveredControl(null)}
              onFocus={() => setHoveredControl('close')}
              onBlur={() => setHoveredControl(null)}
              onClick={() => {
                appWindow.close().catch(logAndNotifyError);
              }}
              {...stylex.props(
                styles.winCtrlButton,
                styles.winCtrlClose,
                hoveredControl === 'close' && styles.winCtrlButtonHoveredClose,
              )}
            >
              {/* M3E 4-sided Cookie scalloped clover */}
              <svg
                viewBox="0 0 24 24"
                width="15"
                height="15"
                aria-hidden="true"
              >
                <path
                  d="M7.6 4.4c1.6 0 2.6.8 4.4.8s2.8-.8 4.4-.8c1.8 0 3.2 1.4 3.2 3.2 0 1.6-.8 2.6-.8 4.4s.8 2.8.8 4.4c0 1.8-1.4 3.2-3.2 3.2-1.6 0-2.6-.8-4.4-.8s-2.8.8-4.4.8c-1.8 0-3.2-1.4-3.2-3.2 0-1.6.8-2.6.8-4.4s-.8-2.8-.8-4.4c0-1.8 1.4-3.2 3.2-3.2Z"
                  fill="currentColor"
                />
              </svg>
            </button>
          </div>

          {tooltipText != null && (
            <div
              role="tooltip"
              {...stylex.props(
                styles.tooltip,
                hoveredControl === 'min' && styles.tooltipMin,
                (hoveredControl === 'max' || hoveredControl === 'restore') &&
                  styles.tooltipMid,
                hoveredControl === 'close' && styles.tooltipClose,
              )}
            >
              {tooltipText}
            </div>
          )}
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

const menuIconProps = {
  viewBox: '0 0 24 24',
  width: 13,
  height: 13,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

const styles = stylex.create({
  titleBar: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 70,
    display: 'grid',
    gridTemplateColumns: '1fr auto 1fr',
    alignItems: 'center',
    columnGap: '12px',
    height: '48px',
    paddingInline: '12px',
    backgroundColor: 'transparent',
    userSelect: 'none',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  titleBarFullscreen: {
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
  },
  leftZone: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-start',
    columnGap: '8px',
    minWidth: 0,
  },
  brandCapsule: {
    display: 'flex',
    alignItems: 'center',
    height: '32px',
    paddingInline: '4px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--surface-glass-bg)',
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'var(--elevation-1), inset 0 1px 0 var(--surface-sheen)',
  },
  brandCapsuleFullscreen: {
    backgroundColor:
      'var(--stage-pill-bg, color-mix(in srgb, var(--md-sys-color-primary) 54%, color-mix(in srgb, var(--md-sys-color-on-primary) 10%, transparent)))',
    boxShadow:
      'var(--elevation-1), inset 0 1px 0 var(--stage-border-tint, color-mix(in srgb, var(--md-sys-color-on-primary) 20%, transparent))',
  },
  historyCapsule: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '2px',
    height: '32px',
    paddingInline: '4px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--surface-glass-bg)',
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'var(--elevation-1), inset 0 1px 0 var(--surface-sheen)',
    flexShrink: 0,
  },
  brandButton: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '7px',
    height: '24px',
    paddingInlineStart: '3px',
    paddingInlineEnd: '8px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 8%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface)',
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
    transitionTimingFunction: 'var(--motion-spring-effects-fast)',
  },
  brandButtonFullscreen: {
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'var(--stage-pill-bg-hover, color-mix(in srgb, var(--md-sys-color-on-primary) 14%, transparent))',
    },
  },
  brandBadge: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '20px',
    height: '20px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-primary-container)',
    color: 'var(--md-sys-color-on-primary-container)',
  },
  brandBadgeFullscreen: {
    backgroundColor:
      'var(--stage-pill-bg-hover, color-mix(in srgb, var(--md-sys-color-on-primary) 18%, transparent))',
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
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
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow:
      'var(--elevation-1), inset 0 1px 0 var(--stage-border-tint, color-mix(in srgb, var(--md-sys-color-on-primary) 20%, transparent))',
    color: 'var(--stage-fg, var(--md-sys-color-on-primary))',
    cursor: 'pointer',
    transform: {
      default: 'scale(1)',
      ':active': 'scale(0.92)',
    },
    transitionProperty: 'background-color, transform',
    transitionDuration: 'var(--motion-duration-effects-fast)',
    transitionTimingFunction: 'var(--motion-spring-effects-fast)',
  },
  brandText: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    lineHeight: 'var(--md-sys-typescale-label-large-line-height)',
    fontWeight: 650,
    fontVariationSettings: '"ROND" 50',
    letterSpacing: '0.02em',
  },
  chromeButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '26px',
    height: '24px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 10%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
    transform: {
      default: 'scale(1)',
      ':active': 'scale(0.92)',
    },
    transitionProperty: 'background-color, color, transform',
    transitionDuration: 'var(--motion-duration-effects-fast)',
    transitionTimingFunction: 'var(--motion-spring-effects-fast)',
  },
  chromeButtonActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-secondary-container)',
      ':hover': 'var(--md-sys-color-secondary-container)',
    },
    color: 'var(--md-sys-color-on-secondary-container)',
  },
  centerZone: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
  },
  searchWrap: {
    width: {
      default: '360px',
      '@media (max-width: 960px)': '240px',
    },
    minWidth: '180px',
    flexShrink: 1,
  },
  rightZone: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: '8px',
    minWidth: 0,
  },
  panelToggle: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '32px',
    height: '32px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--surface-glass-bg)',
      ':hover': 'var(--surface-glass-high)',
    },
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'var(--elevation-1), inset 0 1px 0 var(--surface-sheen)',
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
    transform: {
      default: 'scale(1)',
      ':active': 'scale(0.93)',
    },
    transitionProperty: 'border-radius, background-color, color, transform',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  panelToggleActive: {
    borderRadius: 'var(--radius-md)',
    backgroundColor: {
      default: 'var(--md-sys-color-secondary-container)',
      ':hover': 'var(--md-sys-color-secondary-container)',
    },
    color: 'var(--md-sys-color-on-secondary-container)',
  },
  windowPillOuter: {
    position: 'relative',
    overflow: 'visible',
    flexShrink: 0,
  },
  windowPill: {
    position: 'relative',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    height: '32px',
    paddingInline: '4px',
    columnGap: '2px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--surface-glass-bg)',
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'var(--elevation-1), inset 0 1px 0 var(--surface-sheen)',
  },
  pillRipple: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
    opacity: 0,
    transitionProperty: 'opacity, background-image',
    transitionDuration: 'var(--motion-duration-effects-default)',
    transitionTimingFunction: 'var(--motion-spring-effects-default)',
  },
  pillRippleMin: {
    opacity: 1,
    backgroundImage:
      'radial-gradient(125% 180% at 17% 50%, color-mix(in srgb, var(--win-ctrl-min) 34%, transparent) 0%, color-mix(in srgb, var(--win-ctrl-min) 12%, transparent) 55%, transparent 100%)',
  },
  pillRippleMax: {
    opacity: 1,
    backgroundImage:
      'radial-gradient(125% 180% at 50% 50%, color-mix(in srgb, var(--win-ctrl-max) 34%, transparent) 0%, color-mix(in srgb, var(--win-ctrl-max) 12%, transparent) 58%, transparent 100%)',
  },
  pillRippleRestore: {
    opacity: 1,
    backgroundImage:
      'radial-gradient(125% 180% at 50% 50%, color-mix(in srgb, var(--win-ctrl-restore) 34%, transparent) 0%, color-mix(in srgb, var(--win-ctrl-restore) 12%, transparent) 58%, transparent 100%)',
  },
  pillRippleClose: {
    opacity: 1,
    backgroundImage:
      'radial-gradient(125% 180% at 83% 50%, color-mix(in srgb, var(--win-ctrl-close) 36%, transparent) 0%, color-mix(in srgb, var(--win-ctrl-close) 14%, transparent) 55%, transparent 100%)',
  },
  winDivider: {
    position: 'relative',
    zIndex: 1,
    width: '1px',
    height: '12px',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 55%, transparent)',
    transitionProperty: 'opacity',
    transitionDuration: 'var(--motion-duration-effects-default)',
  },
  winDividerSoft: {
    opacity: 0.25,
  },
  winCtrlButton: {
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '28px',
    height: '24px',
    padding: 0,
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'transparent',
    cursor: 'pointer',
    transform: {
      default: 'scale(1)',
      ':hover': 'scale(1.1)',
      ':active': 'scale(0.92)',
    },
    transitionProperty: 'transform, background-color',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  winCtrlMin: {
    color: 'var(--win-ctrl-min)',
  },
  winCtrlMax: {
    color: 'var(--win-ctrl-max)',
  },
  winCtrlRestore: {
    color: 'var(--win-ctrl-restore)',
  },
  winCtrlClose: {
    color: 'var(--win-ctrl-close)',
  },
  winCtrlButtonHoveredMin: {
    backgroundColor: 'color-mix(in srgb, var(--win-ctrl-min) 22%, transparent)',
  },
  winCtrlButtonHoveredMax: {
    backgroundColor: 'color-mix(in srgb, var(--win-ctrl-max) 22%, transparent)',
  },
  winCtrlButtonHoveredRestore: {
    backgroundColor:
      'color-mix(in srgb, var(--win-ctrl-restore) 22%, transparent)',
  },
  winCtrlButtonHoveredClose: {
    backgroundColor:
      'color-mix(in srgb, var(--win-ctrl-close) 22%, transparent)',
  },
  tooltip: {
    position: 'absolute',
    top: '38px',
    transform: 'translateX(-50%)',
    paddingBlock: '3px',
    paddingInline: '9px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--surface-glass-high)',
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'var(--elevation-2), inset 0 1px 0 var(--surface-sheen)',
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: 'var(--md-sys-typescale-label-medium-line-height)',
    fontWeight: 550,
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
    zIndex: 60,
  },
  tooltipMin: {
    left: '18%',
  },
  tooltipMid: {
    left: '50%',
  },
  tooltipClose: {
    left: '82%',
  },
});
