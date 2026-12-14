import { Switch } from '@base-ui/react/switch';
import { Trans, useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import SettingsAPI, { DEFAULT_MAIN_COLOR } from '../api/SettingsAPI';
import * as Setting from '../components/Setting';
import CheckboxSetting from '../components/SettingCheckbox';
import type { Config, DefaultView } from '../generated/typings';
import useInvalidate, { useInvalidateCallback } from '../hooks/useInvalidate';
import { clearAllAppCaches } from '../lib/app-cache';
import ConfigBridge from '../lib/bridge-config';
import SettingsBridge from '../lib/bridge-settings';
import { refreshInMemoryCovers } from '../lib/cover';
import { terminateUpscaleWorker } from '../lib/cover-upscaler';
import { configQuery } from '../lib/queries';
import { useSettingsSearch } from '../lib/settings-search';
import toastManager from '../lib/toast-manager';
import { logAndNotifyError } from '../lib/utils';

const APP_COLOR_SWATCHES = [
  { id: 'violet', hex: '#9b82f3', label: 'Violet' },
  { id: 'periwinkle', hex: '#8fa8ff', label: 'Periwinkle' },
  { id: 'sky', hex: '#459ce7', label: 'Sky' },
  { id: 'mint', hex: '#58d69a', label: 'Mint' },
  { id: 'aqua', hex: '#4ecdc4', label: 'Aqua' },
  { id: 'peach', hex: '#f38c6e', label: 'Peach' },
  { id: 'amber', hex: '#ebb34f', label: 'Amber' },
  { id: 'lime', hex: '#a6d96a', label: 'Lime' },
];

export const Route = createFileRoute('/settings/ui')({
  component: ViewSettingsUI,
});

function ToggleRow({
  title,
  description,
  checked,
  onCheckedChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
}) {
  return (
    <div {...stylex.props(styles.row)}>
      <div {...stylex.props(styles.rowText)}>
        <div {...stylex.props(styles.rowTitle)}>{title}</div>
        <div {...stylex.props(styles.rowDesc)}>{description}</div>
      </div>
      <Switch.Root
        checked={checked}
        onCheckedChange={onCheckedChange}
        aria-label={title}
        {...stylex.props(
          styles.switchRoot,
          checked && styles.switchRootChecked,
        )}
      >
        <Switch.Thumb
          {...stylex.props(
            styles.switchThumb,
            checked && styles.switchThumbChecked,
          )}
        />
      </Switch.Root>
    </div>
  );
}

function ViewSettingsUI() {
  const config = useSuspenseQuery(configQuery).data;
  const { t } = useLingui();
  const invalidate = useInvalidate();
  const searchFilter = useSettingsSearch();

  const handleToggleNotifications = useInvalidateCallback(
    SettingsAPI.toggleDisplayNotifications,
  );
  const handleToggleSleepBlocker = useInvalidateCallback((value: boolean) =>
    SettingsBridge.toggleSleepBlocker(value),
  );

  const { data: cacheDir = '' } = useQuery({
    queryKey: ['app_cache_dir'],
    queryFn: () => ConfigBridge.getCacheDir(),
    staleTime: Infinity,
  });

  const activeSeed = (
    config.ui_accent_color ?? DEFAULT_MAIN_COLOR
  ).toLowerCase();
  const zoomPct = Math.round((config.ui_zoom || 1) * 100);

  const matchesSection = (text: string) =>
    !searchFilter || text.toLowerCase().includes(searchFilter);

  return (
    <div {...stylex.props(styles.container)}>
      {matchesSection(
        'theme mode automatic light dark amoled pure black smooth scrolling remember zoom',
      ) && (
        <section {...stylex.props(styles.group)}>
          <h2 {...stylex.props(styles.groupHeading)}>
            <Trans>Theme</Trans>
          </h2>
          <div {...stylex.props(styles.card)}>
            <div {...stylex.props(styles.row)}>
              <div {...stylex.props(styles.rowText)}>
                <div {...stylex.props(styles.rowTitle)}>
                  <Trans>Theme mode</Trans>
                </div>
                <div {...stylex.props(styles.rowDesc)}>
                  <Trans>
                    Automatic follows your system&apos;s light or dark theme.
                  </Trans>
                </div>
              </div>
              <div {...stylex.props(styles.segmented)}>
                {(
                  [
                    { id: '__system', label: t`Automatic` },
                    { id: 'light', label: t`Light` },
                    { id: 'dark', label: t`Dark` },
                  ] as const
                ).map((mode) => {
                  const active = config.theme === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        SettingsAPI.setTheme(mode.id)
                          .then(invalidate)
                          .catch(logAndNotifyError);
                      }}
                      {...stylex.props(
                        styles.segmentBtn,
                        active && styles.segmentBtnActive,
                      )}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div {...stylex.props(styles.divider)} />

            <ToggleRow
              title={t`Pure black background (AMOLED)`}
              description={t`Uses pure black (#000000) for the main surface of the dark theme.`}
              checked={config.ui_amoled}
              onCheckedChange={(next) => {
                SettingsAPI.setAmoled(next)
                  .then(invalidate)
                  .catch(logAndNotifyError);
              }}
            />

            <div {...stylex.props(styles.divider)} />

            <ToggleRow
              title={t`Smooth scrolling`}
              description={t`The mouse wheel glides through lists smoothly instead of jumping.`}
              checked={config.ui_smooth_scrolling}
              onCheckedChange={(next) => {
                SettingsAPI.setSmoothScrolling(next)
                  .then(invalidate)
                  .catch(logAndNotifyError);
              }}
            />

            <div {...stylex.props(styles.divider)} />

            <ToggleRow
              title={t`Remember where you left off`}
              description={t`Saves your active song, cover palette, and playback position on close and restores them on start.`}
              checked={config.ui_remember_position}
              onCheckedChange={(next) => {
                ConfigBridge.set('ui_remember_position', next)
                  .then(invalidate)
                  .catch(logAndNotifyError);
              }}
            />

            <div {...stylex.props(styles.divider)} />

            <div {...stylex.props(styles.row)}>
              <div {...stylex.props(styles.rowText)}>
                <div {...stylex.props(styles.rowTitle)}>
                  <Trans>Zoom</Trans>
                </div>
                <div {...stylex.props(styles.rowDesc)}>
                  <Trans>
                    Everything bigger or smaller. Also with Ctrl + and Ctrl -;
                    Ctrl 0 goes back to 100%.
                  </Trans>
                </div>
              </div>
              <div {...stylex.props(styles.zoomWrap)}>
                <button
                  type="button"
                  aria-label={t`Zoom out`}
                  onClick={() => {
                    SettingsAPI.setZoom((config.ui_zoom || 1) - 0.1)
                      .then(invalidate)
                      .catch(logAndNotifyError);
                  }}
                  {...stylex.props(styles.zoomBtn)}
                >
                  −
                </button>
                <span {...stylex.props(styles.zoomPct)}>{zoomPct} %</span>
                <button
                  type="button"
                  aria-label={t`Zoom in`}
                  onClick={() => {
                    SettingsAPI.setZoom((config.ui_zoom || 1) + 0.1)
                      .then(invalidate)
                      .catch(logAndNotifyError);
                  }}
                  {...stylex.props(styles.zoomBtn)}
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {matchesSection('app colour color accent swatch') && (
        <section {...stylex.props(styles.group)}>
          <h2 {...stylex.props(styles.groupHeading)}>
            <Trans>App colour</Trans>
          </h2>
          <div {...stylex.props(styles.card)}>
            <div {...stylex.props(styles.swatchHeader)}>
              <div {...stylex.props(styles.rowDesc)}>
                <Trans>
                  Choose the interface&apos;s base colour. The player is also
                  tinted with each artwork&apos;s colours.
                </Trans>
              </div>
            </div>
            <div {...stylex.props(styles.swatchGrid)}>
              {APP_COLOR_SWATCHES.map((swatch) => {
                const selected = activeSeed === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    aria-label={swatch.label}
                    aria-pressed={selected}
                    title={swatch.label}
                    onClick={() => {
                      SettingsAPI.applyUIMainColorToUI(swatch.hex);
                      SettingsAPI.setUIMainColor(swatch.hex)
                        .then(invalidate)
                        .catch(logAndNotifyError);
                    }}
                    style={{
                      backgroundImage: `conic-gradient(from 135deg, ${swatch.hex}, color-mix(in srgb, ${swatch.hex} 65%, white), ${swatch.hex})`,
                    }}
                    {...stylex.props(
                      styles.swatch,
                      selected && styles.swatchSelected,
                    )}
                  >
                    {selected && (
                      <span
                        {...stylex.props(styles.swatchCheck)}
                        aria-hidden="true"
                      >
                        ✓
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {matchesSection(
        'quick search microphone voice speech tip cache folder upscaling upscale ai art cover resolution realesrgan',
      ) && (
        <section {...stylex.props(styles.group)}>
          <h2 {...stylex.props(styles.groupHeading)}>
            <Trans>Quick Search &amp; App Cache</Trans>
          </h2>
          <div {...stylex.props(styles.card)}>
            <ToggleRow
              title={t`Voice search in quick curtain (/)`}
              description={t`Shows the microphone button in the / quick-search curtain for hands-free voice lookup.`}
              checked={config.quick_search_mic_enabled}
              onCheckedChange={(next) => {
                ConfigBridge.set('quick_search_mic_enabled', next)
                  .then(invalidate)
                  .catch(logAndNotifyError);
              }}
            />

            <div {...stylex.props(styles.divider)} />

            <ToggleRow
              title={t`AI album art upscaling`}
              description={t`Enhances low-resolution covers (< 1000 px) locally on your GPU using RealESRGAN and caches them in app data.`}
              checked={config.ui_cover_upscaling}
              onCheckedChange={(next) => {
                ConfigBridge.set('ui_cover_upscaling', next)
                  .then(async () => {
                    if (!next) {
                      terminateUpscaleWorker();
                    }
                    await refreshInMemoryCovers();
                    await invalidate();
                  })
                  .catch(logAndNotifyError);
              }}
            />

            <div {...stylex.props(styles.divider)} />

            <div {...stylex.props(styles.row)}>
              <div {...stylex.props(styles.rowText)}>
                <div {...stylex.props(styles.rowTitle)}>
                  <Trans>Quick search onboarding tip</Trans>
                </div>
                <div {...stylex.props(styles.rowDesc)}>
                  <Trans>
                    Show the first-time talk-or-type hint again next time you
                    press /.
                  </Trans>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  ConfigBridge.set('quick_search_hint_seen', false)
                    .then(invalidate)
                    .catch(logAndNotifyError);
                }}
                {...stylex.props(styles.actionPill)}
              >
                <Trans>Reset tip</Trans>
              </button>
            </div>

            <div {...stylex.props(styles.divider)} />

            <div {...stylex.props(styles.row)}>
              <div {...stylex.props(styles.rowText)}>
                <div {...stylex.props(styles.rowTitle)}>
                  <Trans>App-local cache folder</Trans>
                </div>
                <div {...stylex.props(styles.rowDesc)}>
                  {cacheDir ||
                    t`Stored inside app data (never in music folders)`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void clearAllAppCaches().then(() => {
                    toastManager.add({
                      title: t`App cache cleared`,
                      type: 'success',
                    });
                  });
                }}
                {...stylex.props(styles.actionPill)}
              >
                <Trans>Clear cache</Trans>
              </button>
            </div>
          </div>
        </section>
      )}

      {matchesSection('density default view notifications sleep blocker') && (
        <section {...stylex.props(styles.group)}>
          <h2 {...stylex.props(styles.groupHeading)}>
            <Trans>Behaviour</Trans>
          </h2>
          <div {...stylex.props(styles.card)}>
            <Setting.Section>
              <Setting.Select
                label={t`Tracks density`}
                description={t`Change the tracks spacing`}
                value={config.track_view_density}
                onChange={(e) =>
                  SettingsAPI.setTracksDensity(
                    e.currentTarget.value as Config['track_view_density'],
                  )
                    .then(invalidate)
                    .catch(logAndNotifyError)
                }
              >
                <option value="normal">
                  <Trans>Normal (default)</Trans>
                </option>
                <option value="compact">
                  <Trans>Compact</Trans>
                </option>
              </Setting.Select>
            </Setting.Section>
            <div {...stylex.props(styles.divider)} />
            <Setting.Section>
              <Setting.Select
                label={t`Default view`}
                value={config.default_view}
                description={t`Change the default view when starting the application`}
                onChange={(e) =>
                  SettingsBridge.setDefaultView(
                    e.currentTarget.value as DefaultView,
                  )
                    .then(invalidate)
                    .catch(logAndNotifyError)
                }
              >
                <option value="Library">
                  <Trans>Library (default)</Trans>
                </option>
                <option value="Artists">
                  <Trans>Artists</Trans>
                </option>
                <option value="Playlists">
                  <Trans>Playlists</Trans>
                </option>
              </Setting.Select>
            </Setting.Section>
            <div {...stylex.props(styles.divider)} />
            <Setting.Section>
              <CheckboxSetting
                title={t`Display Notifications`}
                description={t`Send notifications when the playing track changes`}
                value={config.notifications}
                onChange={handleToggleNotifications}
              />
            </Setting.Section>
            <div {...stylex.props(styles.divider)} />
            <Setting.Section>
              <CheckboxSetting
                title={t`Sleep mode blocker`}
                description={t`Prevent the computer from going into sleep mode when playing`}
                value={config.sleepblocker}
                onChange={handleToggleSleepBlocker}
              />
            </Setting.Section>
          </div>
        </section>
      )}
    </div>
  );
}

const styles = stylex.create({
  container: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '20px',
  },
  group: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '8px',
  },
  groupHeading: {
    margin: 0,
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 700,
    color: 'var(--md-sys-color-primary)',
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '14px',
    padding: '16px 18px',
    borderRadius: '16px',
    backgroundColor: 'var(--md-sys-color-surface-container)',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '16px',
    flexWrap: 'wrap',
    rowGap: '10px',
  },
  rowText: {
    flexGrow: 1,
    flexBasis: '220px',
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: '2px',
  },
  rowTitle: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    fontWeight: 650,
    color: 'var(--md-sys-color-on-surface)',
  },
  rowDesc: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
    wordBreak: 'break-word',
  },
  divider: {
    height: '1px',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 28%, transparent)',
  },
  segmented: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '4px',
    padding: '3px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-surface-container-low)',
  },
  segmentBtn: {
    height: '30px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  segmentBtnActive: {
    backgroundColor: 'var(--md-sys-color-secondary-container)',
    color: 'var(--md-sys-color-on-secondary-container)',
  },
  switchRoot: {
    position: 'relative',
    width: '44px',
    height: '24px',
    flexShrink: 0,
    borderRadius: 'var(--radius-pill)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'var(--md-sys-color-outline)',
    backgroundColor: 'var(--md-sys-color-surface-container-highest)',
    padding: 0,
    cursor: 'pointer',
    transitionProperty: 'background-color, border-color',
    transitionDuration: '140ms',
  },
  switchRootChecked: {
    borderColor: 'var(--md-sys-color-primary)',
    backgroundColor: 'var(--md-sys-color-primary)',
  },
  switchThumb: {
    display: 'block',
    width: '18px',
    height: '18px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-on-surface)',
    transform: 'translateX(2px)',
    transitionProperty: 'transform, background-color',
    transitionDuration: '140ms',
  },
  switchThumbChecked: {
    backgroundColor: 'var(--md-sys-color-on-primary)',
    transform: 'translateX(22px)',
  },
  zoomWrap: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '10px',
  },
  zoomBtn: {
    width: '32px',
    height: '32px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container-high)',
      ':hover': 'var(--md-sys-color-surface-container-highest)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontSize: '16px',
    fontWeight: 700,
    cursor: 'pointer',
  },
  zoomPct: {
    minWidth: '48px',
    textAlign: 'center',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    fontWeight: 600,
    fontVariantNumeric: 'tabular-nums',
  },
  swatchHeader: {
    marginBottom: '2px',
  },
  swatchGrid: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: '12px',
    rowGap: '12px',
  },
  swatch: {
    width: '40px',
    height: '40px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: '2px',
    borderStyle: 'solid',
    borderColor: 'transparent',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    color: '#111116',
    fontWeight: 800,
  },
  swatchSelected: {
    borderColor: '#ffffff',
    boxShadow: '0 0 0 2px var(--md-sys-color-primary)',
  },
  swatchCheck: {
    fontSize: '16px',
    lineHeight: 1,
  },
  actionPill: {
    height: '32px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container-high)',
      ':hover': 'var(--md-sys-color-surface-container-highest)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    cursor: 'pointer',
    flexShrink: 0,
  },
});
