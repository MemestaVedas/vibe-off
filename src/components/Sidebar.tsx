import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import type { LinkProps } from '@tanstack/react-router';
import { useState } from 'react';

import useLibraryStore from '../lib/store';
import Icon from './Icon';
import type { IconName } from './Icon';
import ProgressBar from './ProgressBar';
import TrackListStatus from './TrackListStatus';

type NavItemProps = {
  to: LinkProps['to'];
  label: string;
  icon: IconName;
  collapsed: boolean;
};

function NavItem({ to, label, icon, collapsed }: NavItemProps) {
  return (
    <li {...stylex.props(styles.navItem)}>
      <Link
        to={to}
        title={label}
        aria-label={label}
        draggable={false}
        {...stylex.props(styles.navLink, collapsed && styles.navLinkCollapsed)}
      >
        <Icon name={icon} size={16} />
        {!collapsed && <span {...stylex.props(styles.navLabel)}>{label}</span>}
      </Link>
    </li>
  );
}

/**
 * Left column of the desktop shell: a pill-shaped navigation rail
 */
export default function Sidebar() {
  const { t } = useLingui();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      {...stylex.props(styles.sidebar, collapsed && styles.sidebarCollapsed)}
    >
      <div
        {...stylex.props(styles.sidebarHeader, collapsed && styles.centered)}
      >
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          title={collapsed ? t`Expand` : t`Collapse`}
          aria-label={collapsed ? t`Expand` : t`Collapse`}
          aria-expanded={!collapsed}
          {...stylex.props(styles.collapseButton)}
        >
          <Icon name={collapsed ? 'chevronDown' : 'chevronUp'} size={16} />
        </button>
      </div>

      <nav aria-label={t`Main navigation`} {...stylex.props(styles.nav)}>
        <ul {...stylex.props(styles.navList)}>
          <NavItem
            to="/library"
            label={t`Library`}
            icon="musicalNotes"
            collapsed={collapsed}
          />
          <NavItem
            to="/search"
            label={t`Search`}
            icon="search"
            collapsed={collapsed}
          />
          <NavItem
            to="/artists"
            label={t`Artists`}
            icon="microphone"
            collapsed={collapsed}
          />
          <NavItem
            to="/playlists"
            label={t`Playlists`}
            icon="playlist"
            collapsed={collapsed}
          />
          <NavItem
            to="/settings"
            label={t`Settings`}
            icon="settings"
            collapsed={collapsed}
          />
        </ul>
      </nav>

      <div
        {...stylex.props(styles.sidebarFooter, collapsed && styles.centered)}
      >
        <SidebarStatus />
      </div>
    </aside>
  );
}

function SidebarStatus() {
  const refresh = useLibraryStore((state) => state.refresh);
  const refreshing = useLibraryStore((state) => state.refreshing);
  const status = useLibraryStore((state) => state.tracksStatus);
  const { t } = useLingui();

  const { current, total } = refresh;

  if (refreshing) {
    const isScanning = total === 0;
    const progress = total > 0 ? Math.round((current / total) * 100) : 100;

    return (
      <div {...stylex.props(styles.status)}>
        {isScanning ? (
          <span
            {...stylex.props(styles.statusText)}
          >{t`scanning tracks...`}</span>
        ) : (
          <ProgressBar
            progress={progress}
            label={total > 0 ? `${current} / ${total}` : ''}
          />
        )}
      </div>
    );
  }

  if (status != null) {
    return (
      <div {...stylex.props(styles.status)}>
        <TrackListStatus {...status} />
      </div>
    );
  }

  return null;
}

const styles = stylex.create({
  sidebar: {
    width: 'var(--shell-sidebar-width)',
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    borderRadius: 'var(--shell-radius)',
    backgroundColor: 'var(--md-sys-color-surface-container)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'var(--md-sys-color-outline-variant)',
    overflow: 'hidden',
    transitionProperty: 'width',
    transitionDuration: 'var(--md-sys-motion-duration-medium)',
    transitionTimingFunction: 'var(--md-sys-motion-easing-emphasized)',
  },
  sidebarCollapsed: {
    width: 'var(--shell-sidebar-collapsed-width)',
  },
  sidebarHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBlock: 8,
    paddingInline: 10,
    flexShrink: 0,
  },
  centered: {
    justifyContent: 'center',
  },
  collapseButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 32,
    height: 32,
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
  },
  nav: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minHeight: 0,
    overflowY: 'auto',
    paddingBlock: 4,
    paddingInline: 10,
  },
  navList: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: 4,
    margin: 0,
    padding: 0,
    listStyle: 'none',
  },
  navItem: {
    display: 'flex',
  },
  navLink: {
    display: 'flex',
    alignItems: 'center',
    columnGap: 14,
    height: 44,
    paddingInline: 16,
    borderRadius: 'var(--md-sys-shape-corner-full)',
    color: {
      default: 'var(--md-sys-color-on-surface-variant)',
      ':hover': 'var(--md-sys-color-on-surface)',
      '[data-status="active"]': 'var(--md-sys-color-on-secondary-container)',
    },
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container-high)',
      '[data-status="active"]': 'var(--md-sys-color-secondary-container)',
    },
    fontWeight: 500,
    fontSize: 'var(--md-sys-typescale-title-medium-size)',
    textDecorationLine: 'none',
    whiteSpace: 'nowrap',
    flexGrow: 1,
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--md-sys-motion-duration-short)',
    transitionTimingFunction: 'var(--md-sys-motion-easing-standard)',
  },
  navLinkCollapsed: {
    justifyContent: 'center',
    paddingInline: 0,
    columnGap: 0,
  },
  navLabel: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  sidebarFooter: {
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    paddingBlock: 12,
    paddingInline: 16,
  },
  status: {
    width: '100%',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  statusText: {
    display: 'block',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
});
