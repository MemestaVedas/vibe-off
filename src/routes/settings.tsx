import { Trans, useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useNavigate,
} from '@tanstack/react-router';
import { getTauriVersion, getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { useMemo, useState } from 'react';

import Icon, { type IconName } from '../components/Icon';
import Scrollable from '../elements/Scrollable';
import View from '../elements/View';
import { SettingsSearchContext } from '../lib/settings-search';

export const Route = createFileRoute('/settings')({
  component: ViewSettings,
  beforeLoad: async ({ location }) => {
    if (location.pathname === '/settings') {
      throw redirect({ to: '/settings/library' });
    }
  },
  async loader() {
    const [version, tauriVersion, appStorageDir] = await Promise.all([
      getVersion(),
      getTauriVersion(),
      invoke<string>('plugin:config|get_storage_dir'),
    ]);

    return { version, tauriVersion, appStorageDir };
  },
});

type NavEntry = {
  to:
    | '/settings/ui'
    | '/settings/library'
    | '/settings/audio'
    | '/settings/about';
  icon: IconName;
  label: string;
  keywords: string;
};

function ViewSettings() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');

  const navEntries: NavEntry[] = useMemo(
    () => [
      {
        to: '/settings/ui',
        icon: 'settings',
        label: t`Appearance`,
        keywords:
          'theme automatic light dark smooth scroll remember position zoom app colour color quick search voice mic cache upscale upscaling ai cover resolution reduced motion lyrics lrclib netease fandom romaji translation google libretranslate musicbrainz song dna display names romanisation japanese original',
      },
      {
        to: '/settings/library',
        icon: 'folder',
        label: t`Local library`,
        keywords: 'folders scan refresh reset import m3u',
      },
      {
        to: '/settings/audio',
        icon: 'disc',
        label: t`Playback`,
        keywords: 'playback rate speed follow playing track audio',
      },
      {
        to: '/settings/about',
        icon: 'globe',
        label: t`About`,
        keywords: 'version update contributors tauri storage directory',
      },
    ],
    [t],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredNav = useMemo(() => {
    if (!normalizedQuery) return navEntries;
    return navEntries.filter(
      (entry) =>
        entry.label.toLowerCase().includes(normalizedQuery) ||
        entry.keywords.toLowerCase().includes(normalizedQuery),
    );
  }, [navEntries, normalizedQuery]);

  return (
    <View>
      <div {...stylex.props(styles.shell)}>
        <aside {...stylex.props(styles.leftCol)}>
          <div {...stylex.props(styles.topRow)}>
            <h1 {...stylex.props(styles.heading)}>
              <Trans>Settings</Trans>
            </h1>
            <button
              type="button"
              onClick={() => {
                void navigate({ to: '/library' });
              }}
              title={t`Close settings`}
              aria-label={t`Close settings`}
              {...stylex.props(styles.closeBtn)}
            >
              &times;
            </button>
          </div>

          <div {...stylex.props(styles.searchPill)}>
            <Icon name="search" size={16} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const next = e.currentTarget.value;
                setSearchQuery(next);
                const q = next.trim().toLowerCase();
                if (q) {
                  const first = navEntries.find(
                    (entry) =>
                      entry.label.toLowerCase().includes(q) ||
                      entry.keywords.toLowerCase().includes(q),
                  );
                  if (first) {
                    void navigate({ to: first.to });
                  }
                }
              }}
              placeholder={t`Search settings`}
              aria-label={t`Search settings`}
              {...stylex.props(styles.searchInput)}
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t`Clear search`}
                {...stylex.props(styles.clearBtn)}
              >
                &times;
              </button>
            )}
          </div>

          <nav aria-label={t`Settings sections`} {...stylex.props(styles.nav)}>
            {filteredNav.map((entry) => (
              <Link
                key={entry.to}
                to={entry.to}
                draggable={false}
                {...stylex.props(styles.navLink)}
              >
                <Icon name={entry.icon} size={16} />
                <span>{entry.label}</span>
              </Link>
            ))}
          </nav>
        </aside>

        <div {...stylex.props(styles.rightCol)}>
          <Scrollable>
            <div {...stylex.props(styles.rightInner)}>
              <SettingsSearchContext.Provider value={normalizedQuery}>
                <Outlet />
              </SettingsSearchContext.Provider>
            </div>
          </Scrollable>
        </div>
      </div>
    </View>
  );
}

const styles = stylex.create({
  shell: {
    display: 'flex',
    height: '100%',
    minHeight: 0,
    backgroundColor: 'var(--md-sys-color-surface-container-low)',
  },
  leftCol: {
    width: {
      default: '240px',
      '@media (max-width: 820px)': '190px',
    },
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: '14px',
    padding: '20px 14px',
    borderRightWidth: '1px',
    borderRightStyle: 'solid',
    borderRightColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 26%, transparent)',
  },
  topRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingInline: '6px',
  },
  heading: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '28px',
    lineHeight: '34px',
    fontWeight: 820,
    letterSpacing: '-0.02em',
    color: 'var(--md-sys-color-on-surface)',
  },
  closeBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '28px',
    height: '28px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    fontSize: '18px',
    cursor: 'pointer',
  },
  searchPill: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
    height: '36px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-surface-container)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  searchInput: {
    flexGrow: 1,
    minWidth: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    outlineStyle: 'none',
  },
  clearBtn: {
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--md-sys-color-on-surface-variant)',
    fontSize: '16px',
    cursor: 'pointer',
    padding: 0,
  },
  nav: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '4px',
  },
  navLink: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '12px',
    height: '38px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-md)',
    textDecorationLine: 'none',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    fontWeight: 550,
    color: {
      default: 'var(--md-sys-color-on-surface-variant)',
      ':hover': 'var(--md-sys-color-on-surface)',
      '[data-status="active"]': 'var(--md-sys-color-on-secondary-container)',
    },
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container)',
      '[data-status="active"]': 'var(--md-sys-color-secondary-container)',
    },
  },
  rightCol: {
    flexGrow: 1,
    minWidth: 0,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
  },
  rightInner: {
    padding: '22px 26px',
    maxWidth: '720px',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '20px',
  },
});
