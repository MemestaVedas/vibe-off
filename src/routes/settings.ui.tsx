import { Switch } from '@base-ui/react/switch';
import { Trans, useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import {
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useState } from 'react';

import SettingsAPI, { DEFAULT_MAIN_COLOR } from '../api/SettingsAPI';
import * as Setting from '../components/Setting';
import CheckboxSetting from '../components/SettingCheckbox';
import type {
  Config,
  DefaultView,
  MetadataDisplayMode,
} from '../generated/typings';
import {
  useInvalidateConfig,
  useInvalidateConfigCallback,
} from '../hooks/useInvalidate';
import { clearAllAppCaches } from '../lib/app-cache';
import ConfigBridge from '../lib/bridge-config';
import LyricsBridge from '../lib/bridge-lyrics';
import SettingsBridge from '../lib/bridge-settings';
import { refreshInMemoryCovers } from '../lib/cover';
import { terminateUpscaleWorker } from '../lib/cover-upscaler';
import player from '../lib/player';
import {
  allTracksQuery,
  configQuery,
  disabledProvidersQuery,
  lyricsCacheStatsQuery,
} from '../lib/queries';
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
  const invalidate = useInvalidateConfig();
  const rqClient = useQueryClient();
  const searchFilter = useSettingsSearch();

  const handleToggleNotifications = useInvalidateConfigCallback(
    SettingsAPI.toggleDisplayNotifications,
  );
  const handleToggleSleepBlocker = useInvalidateConfigCallback(
    (value: boolean) => SettingsBridge.toggleSleepBlocker(value),
  );

  const { data: cacheDir = '' } = useQuery({
    queryKey: ['app_cache_dir'],
    queryFn: () => ConfigBridge.getCacheDir(),
    staleTime: Infinity,
  });
  const { data: lyricsStats } = useQuery(lyricsCacheStatsQuery);
  const { data: disabledSessionProviders = [] } = useQuery(
    disabledProvidersQuery,
  );
  const [romanisingNames, setRomanisingNames] = useState(false);

  const handleRomaniseLibraryNames = useCallback(async () => {
    if (romanisingNames) return;
    setRomanisingNames(true);
    try {
      let totalUpdated = 0;
      for (let pass = 0; pass < 8; pass += 1) {
        const res = await LyricsBridge.enrichMetadataRomaji(true, 500);
        totalUpdated += res.tracksUpdated;
        if (res.remainingPending === 0 || res.uniqueResolved === 0) {
          break;
        }
      }
      await rqClient.invalidateQueries({ queryKey: allTracksQuery.queryKey });
      const fresh = await rqClient.fetchQuery(allTracksQuery);
      player.refreshTrackMetadata(fresh);
      toastManager.add({
        title:
          totalUpdated > 0
            ? t`Romanised metadata for ${totalUpdated} track(s)`
            : t`All Japanese metadata names are already up to date`,
        type: 'success',
      });
    } catch (err) {
      logAndNotifyError(err);
    } finally {
      setRomanisingNames(false);
    }
  }, [romanisingNames, rqClient, t]);

  const moveProvider = (index: number, delta: -1 | 1) => {
    const order = [...config.lyrics_provider_order];
    const target = index + delta;
    if (target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    void ConfigBridge.set('lyrics_provider_order', order)
      .then(invalidate)
      .catch(logAndNotifyError);
  };

  const toggleProviderEnabled = (provider: string, enabled: boolean) => {
    const nextDisabled = enabled
      ? config.lyrics_disabled_providers.filter((p) => p !== provider)
      : Array.from(new Set([...config.lyrics_disabled_providers, provider]));
    void ConfigBridge.set('lyrics_disabled_providers', nextDisabled)
      .then(invalidate)
      .catch(logAndNotifyError);
  };

  const activeSeed = (
    config.ui_accent_color ?? DEFAULT_MAIN_COLOR
  ).toLowerCase();
  const zoomPct = Math.round((config.ui_zoom || 1) * 100);

  const matchesSection = (text: string) =>
    !searchFilter || text.toLowerCase().includes(searchFilter);

  return (
    <div {...stylex.props(styles.container)}>
      {matchesSection(
        'theme mode automatic light dark smooth scrolling remember zoom reduced motion',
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
              title={t`Reduced motion`}
              description={t`Replaces spring motion and slide transitions with short crossfades.`}
              checked={config.ui_reduced_motion}
              onCheckedChange={(next) => {
                SettingsAPI.setReducedMotion(next)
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

      {matchesSection(
        'lyrics lrclib netease fandom provider timeout romaji translation google libretranslate cache musicbrainz song dna display names romanisation japanese original',
      ) && (
        <section {...stylex.props(styles.group)}>
          <h2 {...stylex.props(styles.groupHeading)}>
            <Trans>Lyrics, Romaji, Translation &amp; Song DNA</Trans>
          </h2>
          <div {...stylex.props(styles.card)}>
            <Setting.Section>
              <Setting.Select
                label={t`Japanese display names`}
                description={t`Choose how Japanese track, album, and artist names appear across the library, queue, and search.`}
                value={config.metadata_display_mode ?? 'original_romaji'}
                onChange={(e) => {
                  ConfigBridge.set(
                    'metadata_display_mode',
                    e.currentTarget.value as MetadataDisplayMode,
                  )
                    .then(invalidate)
                    .catch(logAndNotifyError);
                }}
              >
                <option value="original">
                  <Trans>Original</Trans>
                </option>
                <option value="romaji">
                  <Trans>Romaji only</Trans>
                </option>
                <option value="original_romaji">
                  <Trans>Original - Romaji (default)</Trans>
                </option>
              </Setting.Select>
            </Setting.Section>

            <div {...stylex.props(styles.row)}>
              <div {...stylex.props(styles.rowText)}>
                <div {...stylex.props(styles.rowTitle)}>
                  <Trans>Romanise library names</Trans>
                </div>
                <div {...stylex.props(styles.rowDesc)}>
                  <Trans>
                    Generate and cache Romaji for Japanese song, album, and
                    artist names so both Original and Romaji appear in search
                    and lists.
                  </Trans>
                </div>
              </div>
              <button
                type="button"
                disabled={romanisingNames}
                onClick={() => void handleRomaniseLibraryNames()}
                {...stylex.props(styles.actionPill)}
              >
                {romanisingNames ? (
                  <Trans>Romanising...</Trans>
                ) : (
                  <Trans>Romanise now</Trans>
                )}
              </button>
            </div>

            <div {...stylex.props(styles.divider)} />

            <ToggleRow
              title={t`Online lyrics lookup`}
              description={t`Fetch lyrics from configured providers when not embedded or cached locally.`}
              checked={config.lyrics_network_enabled}
              onCheckedChange={(next) => {
                ConfigBridge.set('lyrics_network_enabled', next)
                  .then(invalidate)
                  .catch(logAndNotifyError);
              }}
            />

            <div {...stylex.props(styles.divider)} />

            <div {...stylex.props(styles.row)}>
              <div {...stylex.props(styles.rowText)}>
                <div {...stylex.props(styles.rowTitle)}>
                  <Trans>Provider order &amp; enabled sources</Trans>
                </div>
                <div {...stylex.props(styles.rowDesc)}>
                  <Trans>
                    Providers run top-to-bottom; synced lyrics are preferred
                    over plain text.
                  </Trans>
                </div>
              </div>
              {disabledSessionProviders.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    void LyricsBridge.resetDisabledProviders().then(() =>
                      rqClient.invalidateQueries({
                        queryKey: disabledProvidersQuery.queryKey,
                      }),
                    );
                  }}
                  {...stylex.props(styles.actionPill)}
                >
                  {t`Reset failed (${disabledSessionProviders.join(', ')})`}
                </button>
              )}
            </div>

            <div {...stylex.props(styles.providerList)}>
              {config.lyrics_provider_order.map((provider, idx) => {
                const enabled =
                  !config.lyrics_disabled_providers.includes(provider);
                return (
                  <div key={provider} {...stylex.props(styles.providerRow)}>
                    <span {...stylex.props(styles.providerName)}>
                      {idx + 1}. {provider}
                    </span>
                    <div {...stylex.props(styles.providerControls)}>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveProvider(idx, -1)}
                        aria-label={t`Move ${provider} up`}
                        {...stylex.props(styles.zoomBtn)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={
                          idx === config.lyrics_provider_order.length - 1
                        }
                        onClick={() => moveProvider(idx, 1)}
                        aria-label={t`Move ${provider} down`}
                        {...stylex.props(styles.zoomBtn)}
                      >
                        ↓
                      </button>
                      <Switch.Root
                        checked={enabled}
                        onCheckedChange={(next) =>
                          toggleProviderEnabled(provider, next)
                        }
                        aria-label={t`Enable ${provider}`}
                        {...stylex.props(
                          styles.switchRoot,
                          enabled && styles.switchRootChecked,
                        )}
                      >
                        <Switch.Thumb
                          {...stylex.props(
                            styles.switchThumb,
                            enabled && styles.switchThumbChecked,
                          )}
                        />
                      </Switch.Root>
                    </div>
                  </div>
                );
              })}
            </div>

            <div {...stylex.props(styles.divider)} />

            <div {...stylex.props(styles.row)}>
              <div {...stylex.props(styles.rowText)}>
                <div {...stylex.props(styles.rowTitle)}>
                  <Trans>Provider timeout (ms)</Trans>
                </div>
                <div {...stylex.props(styles.rowDesc)}>
                  <Trans>
                    Default 4000 ms; timed-out providers fail over cleanly.
                  </Trans>
                </div>
              </div>
              <input
                type="number"
                min={500}
                max={15000}
                step={500}
                defaultValue={config.lyrics_timeout_ms}
                onBlur={(e) => {
                  const val = Number.parseInt(e.currentTarget.value, 10);
                  if (Number.isFinite(val)) {
                    ConfigBridge.set(
                      'lyrics_timeout_ms',
                      Math.max(500, Math.min(15000, val)),
                    )
                      .then(invalidate)
                      .catch(logAndNotifyError);
                  }
                }}
                aria-label={t`Provider timeout (ms)`}
                {...stylex.props(styles.textInputSmall)}
              />
            </div>

            <div {...stylex.props(styles.divider)} />

            <div {...stylex.props(styles.row)}>
              <div {...stylex.props(styles.rowText)}>
                <div {...stylex.props(styles.rowTitle)}>
                  <Trans>Lyrics cache (SQLite LRU)</Trans>
                </div>
                <div {...stylex.props(styles.rowDesc)}>
                  {lyricsStats
                    ? t`${lyricsStats.lyricsCount} lyrics · ${lyricsStats.romajiCount} romaji · ${lyricsStats.translationCount} translations (${(lyricsStats.totalBytes / (1024 * 1024)).toFixed(2)} MB)`
                    : t`Caches lyrics, Japanese romaji, and translations offline.`}
                </div>
              </div>
              <div {...stylex.props(styles.providerControls)}>
                <button
                  type="button"
                  onClick={() => {
                    ConfigBridge.multiSet({
                      lyrics_cache_lyrics: true,
                      lyrics_cache_romaji: true,
                      lyrics_cache_translation: true,
                    })
                      .then(invalidate)
                      .catch(logAndNotifyError);
                  }}
                  {...stylex.props(styles.actionPill)}
                >
                  <Trans>Cache all three</Trans>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void LyricsBridge.clearCache().then(async () => {
                      await rqClient.invalidateQueries({
                        queryKey: lyricsCacheStatsQuery.queryKey,
                      });
                      toastManager.add({
                        title: t`Lyrics cache cleared`,
                        type: 'success',
                      });
                    });
                  }}
                  {...stylex.props(styles.actionPill)}
                >
                  <Trans>Clear</Trans>
                </button>
              </div>
            </div>

            <ToggleRow
              title={t`Cache fetched lyrics`}
              description={t`Keep downloaded lyrics offline by artist, title, duration bucket, and version.`}
              checked={config.lyrics_cache_lyrics}
              onCheckedChange={(next) => {
                ConfigBridge.set('lyrics_cache_lyrics', next)
                  .then(invalidate)
                  .catch(logAndNotifyError);
              }}
            />

            <ToggleRow
              title={t`Cache Japanese romaji`}
              description={t`Persist kanji-to-romaji readings keyed by lyrics content hash.`}
              checked={config.lyrics_cache_romaji}
              onCheckedChange={(next) => {
                ConfigBridge.set('lyrics_cache_romaji', next)
                  .then(invalidate)
                  .catch(logAndNotifyError);
              }}
            />

            <ToggleRow
              title={t`Cache Japanese translations`}
              description={t`Persist translated lyric lines keyed by content hash, target language, and translator.`}
              checked={config.lyrics_cache_translation}
              onCheckedChange={(next) => {
                ConfigBridge.set('lyrics_cache_translation', next)
                  .then(invalidate)
                  .catch(logAndNotifyError);
              }}
            />

            <div {...stylex.props(styles.row)}>
              <div {...stylex.props(styles.rowText)}>
                <div {...stylex.props(styles.rowTitle)}>
                  <Trans>Lyrics cache size limit (MB)</Trans>
                </div>
                <div {...stylex.props(styles.rowDesc)}>
                  <Trans>
                    Evicts least-recently-used entries above this limit (default
                    100 MB).
                  </Trans>
                </div>
              </div>
              <input
                type="number"
                min={10}
                max={2048}
                step={10}
                defaultValue={config.lyrics_cache_max_mb}
                onBlur={(e) => {
                  const val = Number.parseInt(e.currentTarget.value, 10);
                  if (Number.isFinite(val)) {
                    ConfigBridge.set(
                      'lyrics_cache_max_mb',
                      Math.max(10, Math.min(2048, val)),
                    )
                      .then(invalidate)
                      .catch(logAndNotifyError);
                  }
                }}
                aria-label={t`Lyrics cache size limit (MB)`}
                {...stylex.props(styles.textInputSmall)}
              />
            </div>

            <div {...stylex.props(styles.divider)} />

            <div {...stylex.props(styles.row)}>
              <div {...stylex.props(styles.rowText)}>
                <div {...stylex.props(styles.rowTitle)}>
                  <Trans>Translation language</Trans>
                </div>
                <div {...stylex.props(styles.rowDesc)}>
                  <Trans>
                    ISO target language code for Japanese lyric translation
                    (default en).
                  </Trans>
                </div>
              </div>
              <input
                type="text"
                defaultValue={config.translation_target_lang}
                onBlur={(e) => {
                  const val = e.currentTarget.value.trim() || 'en';
                  ConfigBridge.set('translation_target_lang', val)
                    .then(invalidate)
                    .catch(logAndNotifyError);
                }}
                aria-label={t`Translation language`}
                {...stylex.props(styles.textInputSmall)}
              />
            </div>

            <div {...stylex.props(styles.row)}>
              <div {...stylex.props(styles.rowText)}>
                <div {...stylex.props(styles.rowTitle)}>
                  <Trans>Google Translate API key (optional)</Trans>
                </div>
                <div {...stylex.props(styles.rowDesc)}>
                  <Trans>
                    Uses Google Cloud Translate v2 when set; otherwise falls
                    back to custom endpoint or default web translator.
                  </Trans>
                </div>
              </div>
              <input
                type="password"
                defaultValue={config.translation_google_api_key ?? ''}
                placeholder={t`API key`}
                onBlur={(e) => {
                  const val = e.currentTarget.value.trim();
                  ConfigBridge.set(
                    'translation_google_api_key',
                    val ? val : null,
                  )
                    .then(invalidate)
                    .catch(logAndNotifyError);
                }}
                aria-label={t`Google Translate API key`}
                {...stylex.props(styles.textInputWide)}
              />
            </div>

            <div {...stylex.props(styles.row)}>
              <div {...stylex.props(styles.rowText)}>
                <div {...stylex.props(styles.rowTitle)}>
                  <Trans>Custom / LibreTranslate endpoint (optional)</Trans>
                </div>
                <div {...stylex.props(styles.rowDesc)}>
                  <Trans>
                    JSON POST endpoint accepting q, source, target, format.
                  </Trans>
                </div>
              </div>
              <input
                type="url"
                defaultValue={config.translation_custom_endpoint ?? ''}
                placeholder="https://libretranslate.example/translate"
                onBlur={(e) => {
                  const val = e.currentTarget.value.trim();
                  ConfigBridge.set(
                    'translation_custom_endpoint',
                    val ? val : null,
                  )
                    .then(invalidate)
                    .catch(logAndNotifyError);
                }}
                aria-label={t`Custom translation endpoint`}
                {...stylex.props(styles.textInputWide)}
              />
            </div>

            <div {...stylex.props(styles.row)}>
              <div {...stylex.props(styles.rowText)}>
                <div {...stylex.props(styles.rowTitle)}>
                  <Trans>Custom Romaji endpoint (optional)</Trans>
                </div>
                <div {...stylex.props(styles.rowDesc)}>
                  <Trans>
                    Overrides default online Japanese kanji-to-romaji lookup.
                  </Trans>
                </div>
              </div>
              <input
                type="url"
                defaultValue={config.romaji_endpoint ?? ''}
                placeholder="https://..."
                onBlur={(e) => {
                  const val = e.currentTarget.value.trim();
                  ConfigBridge.set('romaji_endpoint', val ? val : null)
                    .then(invalidate)
                    .catch(logAndNotifyError);
                }}
                aria-label={t`Custom Romaji endpoint`}
                {...stylex.props(styles.textInputWide)}
              />
            </div>

            <div {...stylex.props(styles.divider)} />

            <ToggleRow
              title={t`Song DNA MusicBrainz fallback`}
              description={t`Resolves group and member links online for artists outside installed Idol Packs and caches them permanently.`}
              checked={config.song_dna_musicbrainz_enabled}
              onCheckedChange={(next) => {
                ConfigBridge.set('song_dna_musicbrainz_enabled', next)
                  .then(invalidate)
                  .catch(logAndNotifyError);
              }}
            />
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
  providerList: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '6px',
  },
  providerRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBlock: '6px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-sm)',
    backgroundColor: 'var(--md-sys-color-surface-container-low)',
  },
  providerName: {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    fontWeight: 600,
    textTransform: 'capitalize',
  },
  providerControls: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
  },
  textInputSmall: {
    width: '96px',
    height: '32px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-sm)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'var(--md-sys-color-outline-variant)',
    backgroundColor: 'var(--md-sys-color-surface-container-low)',
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
  },
  textInputWide: {
    width: 'min(260px, 100%)',
    height: '32px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-sm)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'var(--md-sys-color-outline-variant)',
    backgroundColor: 'var(--md-sys-color-surface-container-low)',
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
  },
});
