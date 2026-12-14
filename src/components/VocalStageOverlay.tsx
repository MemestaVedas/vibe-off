import { Slider } from '@base-ui/react/slider';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import aqoursStarterPack from '../../packs/aqours-starter.pack.json';
import liellaStarterPack from '../../packs/liella-starter.pack.json';
import museStarterPack from '../../packs/muse-starter.pack.json';
import type { Track } from '../generated/typings';
import useCover from '../hooks/useCover';
import { parseDuration } from '../hooks/useFormattedDuration';
import { usePlayerState } from '../hooks/usePlayer';
import usePlayingTrack from '../hooks/usePlayingTrack';
import usePlayingTrackCurrentTime from '../hooks/usePlayingTrackCurrentTime';
import CastBridge from '../lib/bridge-cast';
import { buildArtists } from '../lib/library-collections';
import player from '../lib/player';
import {
  allTracksQuery,
  castPacksQuery,
  resolvedTrackCastQuery,
  trackLyricsQuery,
} from '../lib/queries';
import useUIStore from '../lib/ui-store';
import {
  bakeSeekBarGradient,
  type CastMember,
  clearStoredTimeline,
  compactCastToSegments,
  DEMO_STAGE_DURATION_MS,
  DEMO_STAGE_TIMELINE,
  findOshiJumpMs,
  findSliceIndex,
  flattenSegmentsToTimeline,
  getActiveSubUnit,
  getContrastTextColor,
  getMemberInitials,
  getNextSliceStartMs,
  groupSegmentsByLine,
  loadStoredTimeline,
  matchMemberTracks,
  parseCastJson,
  parseCompactCastJson,
  parseEnhancedLrcToCompactCast,
  parseLrcToSegments,
  parseTtmlToCompactCast,
  saveStoredTimeline,
  serializeCastJson,
  serializeCompactCastJson,
  splitPlainLyrics,
  timelineToCompactCast,
  type TrackCastTimeline,
  type VocalSegment,
} from '../lib/vocal-stage';
import Icon from './Icon';
import VocalStageEditor from './VocalStageEditor';

function buildLineAccentGradient(
  lineSegments: VocalSegment[],
  memberMap: Map<string, { colorHex: string }>,
): string {
  if (lineSegments.some((seg) => seg.isAll)) {
    return 'linear-gradient(180deg, var(--md-sys-color-energy-start), var(--md-sys-color-energy-end))';
  }
  const colors: string[] = [];
  for (const seg of lineSegments) {
    for (const memberId of seg.memberIds) {
      const color = memberMap.get(memberId)?.colorHex;
      if (color && !colors.includes(color)) {
        colors.push(color);
      }
    }
  }
  if (colors.length === 0) {
    return 'linear-gradient(180deg, var(--md-sys-color-outline-variant), var(--md-sys-color-outline-variant))';
  }
  if (colors.length === 1) {
    return `linear-gradient(180deg, ${colors[0]}, ${colors[0]})`;
  }
  return `linear-gradient(180deg, ${colors.join(', ')})`;
}

export default function VocalStageOverlay() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const stageOpen = useUIStore((state) => state.stageOpen);
  const closeStage = useUIStore((state) => state.closeStage);

  const track = usePlayingTrack();
  const isPaused = usePlayerState((state) => state.isPaused);
  const liveTimeSec = usePlayingTrackCurrentTime();
  const coverUrl = useCover(track);
  const { data: allTracks = [] } = useQuery(allTracksQuery);
  const { data: liveTrackLyrics } = useQuery(
    trackLyricsQuery(track?.id ?? null),
  );
  const { data: resolvedTrackCast } = useQuery(
    resolvedTrackCastQuery(track?.id ?? null),
  );
  const { data: installedPacks = [] } = useQuery(castPacksQuery);

  const [demoMode, setDemoMode] = useState(false);
  const [demoTimeMs, setDemoTimeMs] = useState(0);
  const [demoPlaying, setDemoPlaying] = useState(true);
  const [syncedTimeMs, setSyncedTimeMs] = useState(0);
  const [offsetMs, setOffsetMs] = useState(0);
  const [oshiMemberId, setOshiMemberId] = useState<string | null>(null);
  const [bakedCoverBlurUrl, setBakedCoverBlurUrl] = useState<string | null>(
    null,
  );
  const [editorOpen, setEditorOpen] = useState(false);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(
    null,
  );
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [liveTimeline, setLiveTimeline] = useState<TrackCastTimeline | null>(
    null,
  );
  const [demoTimeline, setDemoTimeline] = useState<TrackCastTimeline>(
    () =>
      loadStoredTimeline(DEMO_STAGE_TIMELINE.trackKey) ?? DEMO_STAGE_TIMELINE,
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeLineRef = useRef<HTMLButtonElement>(null);
  const manualScrollUntilRef = useRef(0);

  const isUsingDemo = track == null || demoMode;

  // Pre-bake cover blur once per track load into an offscreen 96x96 canvas (no live backdrop-filter over glows)
  useEffect(() => {
    if (!coverUrl || isUsingDemo) {
      setBakedCoverBlurUrl(null);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 96;
        canvas.height = 96;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.filter = 'blur(12px) saturate(1.4)';
        ctx.drawImage(img, -12, -12, 120, 120);
        setBakedCoverBlurUrl(canvas.toDataURL('image/jpeg', 0.8));
      } catch {
        setBakedCoverBlurUrl(null);
      }
    };
    img.onerror = () => {
      if (!cancelled) setBakedCoverBlurUrl(null);
    };
    img.src = coverUrl;

    return () => {
      cancelled = true;
    };
  }, [coverUrl, isUsingDemo]);

  useEffect(() => {
    if (!stageOpen) return;
    if (track == null) {
      setLiveTimeline(null);
      setOffsetMs(0);
      return;
    }

    setOffsetMs(resolvedTrackCast?.offsetMs ?? 0);

    const seededSegments: VocalSegment[] =
      liveTrackLyrics == null
        ? []
        : liveTrackLyrics.synced
          ? parseLrcToSegments(liveTrackLyrics.text, track.duration * 1000)
          : splitPlainLyrics(liveTrackLyrics.text).map((text, index) => ({
              id: `plain-${index}`,
              lineIndex: index,
              startMs: index * 4_000,
              endMs: (index + 1) * 4_000,
              text,
              memberIds: [],
              role: 0,
              source: 'sidecar' as const,
              verified: false,
            }));

    const resolvedMembers: CastMember[] =
      resolvedTrackCast?.members.map((m) => ({
        id: m.id,
        name: m.name,
        displayName: m.displayName,
        colorHex: m.colorOnDark || m.colorCanonical,
        colorOnDark: m.colorOnDark,
        colorOnLight: m.colorOnLight,
        aliases: m.aliases,
      })) ?? [];

    const resolvedSubUnits =
      resolvedTrackCast?.unit != null
        ? [
            {
              id: resolvedTrackCast.unit.id,
              name: resolvedTrackCast.unit.name,
              parentId: resolvedTrackCast.unit.parentId ?? undefined,
              colorHex:
                resolvedTrackCast.unit.colorOnDark ??
                resolvedTrackCast.unit.colorCanonical ??
                '#c084fc',
              memberIds: resolvedMembers.map((m) => m.id),
            },
          ]
        : [];

    if (resolvedTrackCast?.effectiveCastJson) {
      try {
        const doc = parseCompactCastJson(resolvedTrackCast.effectiveCastJson);
        const expanded = compactCastToSegments(doc, seededSegments);
        setLiveTimeline({
          schemaVersion: 1,
          trackKey: track.id,
          title: resolvedTrackCast.workTitle ?? track.title,
          groupName:
            resolvedTrackCast.unit?.name ??
            (track.album_artist || track.artists[0] || ''),
          members: resolvedMembers,
          subUnits: resolvedSubUnits,
          segments: expanded,
        });
        return;
      } catch {
        // Fallback to local stored timeline if compact cast fails validation
      }
    }

    const stored = loadStoredTimeline(track.id);
    if (
      stored != null &&
      (stored.segments.length > 0 || stored.members.length > 0)
    ) {
      setLiveTimeline({
        ...stored,
        members: stored.members.length > 0 ? stored.members : resolvedMembers,
        subUnits:
          stored.subUnits.length > 0 ? stored.subUnits : resolvedSubUnits,
        segments: stored.segments.length > 0 ? stored.segments : seededSegments,
      });
      return;
    }

    setLiveTimeline({
      schemaVersion: 1,
      trackKey: track.id,
      title: resolvedTrackCast?.workTitle ?? track.title,
      groupName:
        resolvedTrackCast?.unit?.name ??
        (track.album_artist || track.artists[0] || ''),
      members: resolvedMembers,
      subUnits: resolvedSubUnits,
      segments: seededSegments,
    });
  }, [stageOpen, track, liveTrackLyrics, resolvedTrackCast]);

  useEffect(() => {
    if (!stageOpen || !isUsingDemo || !demoPlaying) {
      return;
    }
    const id = window.setInterval(() => {
      setDemoTimeMs((prev) => (prev + 250) % DEMO_STAGE_DURATION_MS);
    }, 250);
    return () => window.clearInterval(id);
  }, [stageOpen, isUsingDemo, demoPlaying]);

  useEffect(() => {
    if (!stageOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        target.blur();
        return;
      }
      if (selectedMemberId != null) {
        setSelectedMemberId(null);
        return;
      }
      closeStage();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stageOpen, selectedMemberId, closeStage]);

  const timeline = isUsingDemo
    ? demoTimeline
    : (liveTimeline ?? DEMO_STAGE_TIMELINE);

  useEffect(() => {
    if (!isUsingDemo) {
      setSyncedTimeMs(liveTimeSec * 1000);
    }
  }, [isUsingDemo, liveTimeSec]);

  const castIds = useMemo(
    () => timeline.members.map((member) => member.id),
    [timeline.members],
  );
  const slices = useMemo(
    () =>
      flattenSegmentsToTimeline(timeline.segments, castIds, timeline.subUnits),
    [timeline.segments, castIds, timeline.subUnits],
  );

  // Single event-driven timeout for next slice transition (zero 60fps polling)
  useEffect(() => {
    if (!stageOpen || isUsingDemo || isPaused) return;
    const effective = Math.max(0, syncedTimeMs - offsetMs);
    const nextStart = getNextSliceStartMs(slices, effective);
    if (nextStart == null) return;
    const delayMs = Math.max(
      16,
      Math.min(30_000, nextStart + offsetMs - syncedTimeMs + 8),
    );
    const timer = window.setTimeout(() => {
      setSyncedTimeMs(player.getCurrentTime() * 1000);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [stageOpen, isUsingDemo, isPaused, syncedTimeMs, offsetMs, slices]);

  const rawTimeMs = isUsingDemo ? demoTimeMs : syncedTimeMs;
  const currentTimeMs = Math.max(0, rawTimeMs - (isUsingDemo ? 0 : offsetMs));
  const totalDurationMs = isUsingDemo
    ? DEMO_STAGE_DURATION_MS
    : Math.max((track?.duration ?? 0) * 1000, 1_000);

  const memberMap = useMemo(
    () => new Map(timeline.members.map((member) => [member.id, member])),
    [timeline.members],
  );
  const memberColorMap = useMemo(
    () =>
      new Map(timeline.members.map((member) => [member.id, member.colorHex])),
    [timeline.members],
  );
  const subUnitMap = useMemo(
    () => new Map(timeline.subUnits.map((unit) => [unit.id, unit])),
    [timeline.subUnits],
  );

  const activeSliceIndex = useMemo(
    () => findSliceIndex(slices, currentTimeMs),
    [slices, currentTimeMs],
  );
  const activeSlice = activeSliceIndex >= 0 ? slices[activeSliceIndex] : null;

  const activeLeadIds = useMemo(
    () => new Set(activeSlice?.leadMemberIds ?? []),
    [activeSlice],
  );
  const activeBgIds = useMemo(
    () => new Set(activeSlice?.bgMemberIds ?? []),
    [activeSlice],
  );
  const activeMemberIds = useMemo(
    () => new Set([...activeLeadIds, ...activeBgIds]),
    [activeLeadIds, activeBgIds],
  );

  const activeSegments = useMemo(
    () =>
      timeline.segments.filter(
        (seg) => currentTimeMs >= seg.startMs && currentTimeMs < seg.endMs,
      ),
    [timeline.segments, currentTimeMs],
  );
  const activeSubUnit = useMemo(
    () => getActiveSubUnit(activeSegments, timeline.subUnits),
    [activeSegments, timeline.subUnits],
  );
  const isAllActive = activeSlice?.isAll ?? false;

  const seekGradient = useMemo(
    () =>
      bakeSeekBarGradient(
        slices,
        totalDurationMs,
        memberColorMap,
        oshiMemberId,
      ),
    [slices, totalDurationMs, memberColorMap, oshiMemberId],
  );

  const groupedLines = useMemo(
    () => groupSegmentsByLine(timeline.segments),
    [timeline.segments],
  );

  const activeLineIndex = activeSegments[0]?.lineIndex ?? -1;

  useEffect(() => {
    if (!stageOpen || activeLineIndex < 0) return;
    if (Date.now() < manualScrollUntilRef.current) return;
    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    activeLineRef.current?.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [stageOpen, activeLineIndex]);

  const updateTimeline = useCallback(
    (next: TrackCastTimeline) => {
      saveStoredTimeline(next);
      if (isUsingDemo) {
        setDemoTimeline(next);
      } else {
        setLiveTimeline(next);
        if (track != null) {
          const compact = timelineToCompactCast(
            next,
            resolvedTrackCast?.versionId ?? track.id,
            totalDurationMs,
          );
          void CastBridge.saveOverride(
            track.id,
            serializeCompactCastJson(compact),
          ).then(() =>
            queryClient.invalidateQueries({
              queryKey: ['resolved_track_cast', track.id],
            }),
          );
        }
      }
    },
    [
      isUsingDemo,
      track,
      resolvedTrackCast?.versionId,
      totalDurationMs,
      queryClient,
    ],
  );

  const handleChangeOffsetMs = useCallback(
    (nextOffset: number) => {
      setOffsetMs(nextOffset);
      if (!isUsingDemo && track != null) {
        void CastBridge.setOffset(track.id, nextOffset).then(() =>
          queryClient.invalidateQueries({
            queryKey: ['resolved_track_cast', track.id],
          }),
        );
      }
    },
    [isUsingDemo, track, queryClient],
  );

  const handleLoadStarterPack = useCallback(async () => {
    try {
      for (const pack of [
        liellaStarterPack,
        museStarterPack,
        aqoursStarterPack,
      ]) {
        await CastBridge.importPack(JSON.stringify(pack), 100);
      }
      await queryClient.invalidateQueries({ queryKey: ['cast_packs'] });
      await queryClient.invalidateQueries({
        queryKey: ['resolved_track_cast'],
      });
      setStatusError(null);
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? err.message
          : t`Failed to import Love Live! starter packs.`,
      );
    }
  }, [queryClient, t]);

  const handleResetPackConflict = useCallback(async () => {
    if (track == null) return;
    try {
      await CastBridge.resetOverride(track.id);
      clearStoredTimeline(track.id);
      await queryClient.invalidateQueries({
        queryKey: ['resolved_track_cast', track.id],
      });
      setStatusError(null);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : t`Could not reset track override.`,
      );
    }
  }, [track, queryClient, t]);

  const handleResetDemo = useCallback(() => {
    if (isUsingDemo) {
      clearStoredTimeline(DEMO_STAGE_TIMELINE.trackKey);
      setDemoTimeline(DEMO_STAGE_TIMELINE);
    } else if (track != null) {
      const cloned: TrackCastTimeline = {
        ...DEMO_STAGE_TIMELINE,
        trackKey: track.id,
        title: track.title,
      };
      updateTimeline(cloned);
    }
  }, [isUsingDemo, track, updateTimeline]);

  const handleSeekMs = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(totalDurationMs, ms));
      if (isUsingDemo) {
        setDemoTimeMs(clamped);
      } else {
        const rawTarget = Math.max(0, clamped + offsetMs);
        setSyncedTimeMs(rawTarget);
        player.setCurrentTime(rawTarget / 1000);
      }
    },
    [isUsingDemo, totalDurationMs, offsetMs],
  );

  const handleExportJson = () => {
    const json =
      !isUsingDemo && resolvedTrackCast?.versionId
        ? serializeCompactCastJson(
            timelineToCompactCast(
              timeline,
              resolvedTrackCast.versionId,
              totalDurationMs,
            ),
          )
        : serializeCastJson(timeline);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const safeName = (timeline.title || timeline.groupName || 'vocal-stage')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    anchor.href = url;
    anchor.download = `${safeName || 'vocal-stage'}.cast.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.ttml') || text.trimStart().startsWith('<')) {
        const { segments } = parseTtmlToCompactCast(
          text,
          castIds,
          resolvedTrackCast?.versionId ?? timeline.trackKey,
          totalDurationMs,
        );
        updateTimeline({ ...timeline, segments });
        setStatusError(null);
        return;
      }
      if (lower.endsWith('.lrc')) {
        const { segments } = parseEnhancedLrcToCompactCast(
          text,
          castIds,
          resolvedTrackCast?.versionId ?? timeline.trackKey,
          totalDurationMs,
        );
        updateTimeline({ ...timeline, segments });
        setStatusError(null);
        return;
      }

      const rawObj = JSON.parse(text) as Record<string, unknown>;
      if (rawObj && rawObj.schemaVersion === 1 && 'packId' in rawObj) {
        await CastBridge.importPack(text, 100);
        await queryClient.invalidateQueries({ queryKey: ['cast_packs'] });
        await queryClient.invalidateQueries({
          queryKey: ['resolved_track_cast'],
        });
        setStatusError(null);
        return;
      }

      if (rawObj && rawObj.v === 1 && Array.isArray(rawObj.cast)) {
        const compactDoc = parseCompactCastJson(text);
        const expanded = compactCastToSegments(compactDoc, timeline.segments);
        updateTimeline({ ...timeline, segments: expanded });
        setStatusError(null);
        return;
      }

      const parsed = parseCastJson(text);
      const targetKey = isUsingDemo
        ? DEMO_STAGE_TIMELINE.trackKey
        : (track?.id ?? parsed.trackKey);
      updateTimeline({ ...parsed, trackKey: targetKey });
      setStatusError(null);
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? err.message
          : t`Could not import cast or pack file.`,
      );
    }
  };

  const selectedMember = useMemo(
    () =>
      timeline.members.find((member) => member.id === selectedMemberId) ?? null,
    [timeline.members, selectedMemberId],
  );

  const matchedTracks = useMemo(() => {
    if (!selectedMember) return { soloTracks: [], groupTracks: [] };
    return matchMemberTracks(selectedMember, timeline.groupName, allTracks);
  }, [selectedMember, timeline.groupName, allTracks]);

  const matchingArtistRoute = useMemo(() => {
    if (!selectedMember) return null;
    const artists = buildArtists(allTracks);
    const memberNames = [
      selectedMember.name.toLowerCase(),
      selectedMember.displayName.toLowerCase(),
      ...selectedMember.aliases.map((a) => a.toLowerCase()),
    ];
    const direct = artists.find((a) =>
      memberNames.includes(a.name.toLowerCase()),
    );
    if (direct) return direct.name;
    const group = artists.find(
      (a) => a.name.toLowerCase() === timeline.groupName.toLowerCase(),
    );
    return group?.name ?? null;
  }, [selectedMember, allTracks, timeline.groupName]);

  const handlePlayTrack = (targetTrack: Track) => {
    setDemoMode(false);
    setSelectedMemberId(null);
    void player.start([targetTrack], targetTrack.id, {
      type: 'artist',
      artistID: targetTrack.artists[0] ?? timeline.groupName,
    });
  };

  if (!stageOpen) {
    return null;
  }

  const stageTitle = isUsingDemo
    ? DEMO_STAGE_TIMELINE.title
    : (track?.title ?? timeline.title ?? t`Vocal Stage`);
  const activePlaying = isUsingDemo ? demoPlaying : !isPaused;

  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-label={t`Vocal Stage`}
      {...stylex.props(styles.overlay)}
    >
      {(bakedCoverBlurUrl != null || coverUrl != null) && !isUsingDemo && (
        <img
          src={bakedCoverBlurUrl ?? coverUrl ?? undefined}
          alt=""
          aria-hidden="true"
          draggable={false}
          {...stylex.props(
            styles.backdropCover,
            bakedCoverBlurUrl == null && styles.backdropCoverFallback,
          )}
        />
      )}
      <div aria-hidden="true" {...stylex.props(styles.backdropAura)} />
      <div aria-hidden="true" {...stylex.props(styles.backdropNoise)} />

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.cast.json,.pack.json,.ttml,.lrc,application/json"
        onChange={(e) => void handleImportFile(e)}
        {...stylex.props(styles.hiddenInput)}
      />

      <div {...stylex.props(styles.stageShell)}>
        {/* Calm Header */}
        <header {...stylex.props(styles.header)}>
          <div {...stylex.props(styles.headerLeft)}>
            <div {...stylex.props(styles.thumbWrap)}>
              {coverUrl != null && !isUsingDemo ? (
                <img
                  src={coverUrl}
                  alt={t`Album cover`}
                  {...stylex.props(styles.thumbImg)}
                />
              ) : (
                <Icon name="musicalNotes" size={24} />
              )}
            </div>

            <div {...stylex.props(styles.titleBlock)}>
              <div {...stylex.props(styles.titleRow)}>
                <h1 {...stylex.props(styles.stageTitle)}>{stageTitle}</h1>
                {isAllActive ? (
                  <span {...stylex.props(styles.allBadge)}>
                    {t`ALL`} · {timeline.members.length}
                  </span>
                ) : (
                  activeSubUnit != null && (
                    <span
                      style={
                        {
                          '--badge-bg': activeSubUnit.colorHex,
                          '--badge-fg': getContrastTextColor(
                            activeSubUnit.colorHex,
                          ),
                        } as React.CSSProperties
                      }
                      {...stylex.props(styles.subUnitBadge)}
                    >
                      {activeSubUnit.name}
                    </span>
                  )
                )}
              </div>
              <p {...stylex.props(styles.stageSubtitle)}>
                {timeline.groupName || t`Unknown group`}
                {isUsingDemo ? ` · ${t`Demo`}` : ''}
              </p>
            </div>
          </div>

          <div {...stylex.props(styles.headerActions)}>
            {resolvedTrackCast?.hasConflict && (
              <div {...stylex.props(styles.conflictPill)}>
                <span>{t`Pack updated`}</span>
                <button
                  type="button"
                  onClick={() => void handleResetPackConflict()}
                  {...stylex.props(styles.smallDismiss)}
                >
                  {t`Reset to pack default`}
                </button>
              </div>
            )}

            {installedPacks.length === 0 && (
              <button
                type="button"
                onClick={() => void handleLoadStarterPack()}
                {...stylex.props(styles.pillBtn)}
              >
                {t`Load Love Live! Starter Packs`}
              </button>
            )}

            {track != null && demoMode && (
              <button
                type="button"
                onClick={() => setDemoMode(false)}
                {...stylex.props(styles.pillBtn)}
              >
                {t`Live track`}
              </button>
            )}

            <button
              type="button"
              aria-pressed={editorOpen}
              onClick={() => setEditorOpen((v) => !v)}
              {...stylex.props(
                styles.pillBtn,
                editorOpen && styles.pillBtnActive,
              )}
            >
              {t`Edit`}
            </button>

            <button
              type="button"
              aria-label={t`Close Vocal Stage`}
              onClick={closeStage}
              {...stylex.props(styles.closeBtn)}
            >
              &times;
            </button>
          </div>
        </header>

        {statusError != null && (
          <div role="alert" {...stylex.props(styles.errorBanner)}>
            <span>{statusError}</span>
            <button
              type="button"
              onClick={() => setStatusError(null)}
              {...stylex.props(styles.smallDismiss)}
            >
              {t`Dismiss`}
            </button>
          </div>
        )}

        {/* Main Stage Body + Optional Editor Drawer */}
        <div {...stylex.props(styles.mainSplit)}>
          <div {...stylex.props(styles.stageColumn)}>
            {/* Pre-baked Frosted Member Capsule (zero live backdrop-filter over animating glows) */}
            <section
              aria-label={t`Performers`}
              {...stylex.props(styles.memberStripSection)}
            >
              {bakedCoverBlurUrl != null && (
                <img
                  src={bakedCoverBlurUrl}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  {...stylex.props(styles.capsuleBakedBg)}
                />
              )}
              {timeline.members.length === 0 ? (
                <div {...stylex.props(styles.emptyCastBar)}>
                  <p {...stylex.props(styles.emptyHint)}>
                    {t`No cast configured for this track yet.`}
                  </p>
                  <div {...stylex.props(styles.emptyCastActions)}>
                    <button
                      type="button"
                      onClick={() => void handleLoadStarterPack()}
                      {...stylex.props(styles.pillBtn, styles.pillBtnActive)}
                    >
                      {t`Load Love Live! Starter Packs`}
                    </button>
                    <button
                      type="button"
                      onClick={handleResetDemo}
                      {...stylex.props(styles.pillBtn)}
                    >
                      {t`Load 9-member demo cast`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorOpen(true)}
                      {...stylex.props(styles.pillBtn)}
                    >
                      {t`Open editor`}
                    </button>
                  </div>
                </div>
              ) : (
                <div {...stylex.props(styles.memberStrip)}>
                  {timeline.members.map((member) => {
                    const isLead = activeLeadIds.has(member.id);
                    const isBg = !isLead && activeBgIds.has(member.id);
                    const isActive = activeMemberIds.has(member.id);
                    const isOshi = oshiMemberId === member.id;
                    const hasAnyActive = activeMemberIds.size > 0;
                    const fg = getContrastTextColor(member.colorHex);

                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => setSelectedMemberId(member.id)}
                        aria-pressed={selectedMemberId === member.id}
                        style={
                          {
                            '--member-color': member.colorHex,
                            '--member-fg': fg,
                          } as React.CSSProperties
                        }
                        {...stylex.props(
                          styles.memberTile,
                          hasAnyActive && !isActive && styles.memberTileDim,
                        )}
                      >
                        <span
                          {...stylex.props(
                            styles.memberAvatar,
                            isLead && styles.memberAvatarActive,
                            isBg && styles.memberAvatarBg,
                            isOshi && styles.memberAvatarOshi,
                          )}
                        >
                          {member.avatarUrl ? (
                            <img
                              src={member.avatarUrl}
                              alt={member.name}
                              {...stylex.props(styles.memberAvatarImg)}
                            />
                          ) : (
                            <span {...stylex.props(styles.memberInitials)}>
                              {getMemberInitials(member.name)}
                            </span>
                          )}
                        </span>
                        <span
                          {...stylex.props(
                            styles.memberLabel,
                            isActive && styles.memberLabelActive,
                          )}
                        >
                          {member.displayName}
                          {isBg ? ` (${t`BG`})` : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Feathered Synced Lyrics Stage */}
            <div
              onWheel={() => {
                manualScrollUntilRef.current = Date.now() + 5_000;
              }}
              {...stylex.props(styles.lyricsViewport)}
            >
              {groupedLines.length === 0 ? (
                <div {...stylex.props(styles.lyricsEmpty)}>
                  <p {...stylex.props(styles.emptyTitle)}>
                    {t`No synced lines yet`}
                  </p>
                  <p {...stylex.props(styles.emptyHint)}>
                    {t`Open Edit to paste synced LRC lyrics or import a .cast.json timeline.`}
                  </p>
                </div>
              ) : (
                <div {...stylex.props(styles.lyricsList)}>
                  {groupedLines.map((lineSegments) => {
                    const first = lineSegments[0];
                    const isLineActive = lineSegments.some(
                      (seg) =>
                        currentTimeMs >= seg.startMs &&
                        currentTimeMs < seg.endMs,
                    );
                    const isLineSelected = lineSegments.some(
                      (seg) => seg.id === selectedSegmentId,
                    );
                    const hasAiDraft = lineSegments.some(
                      (seg) => seg.source === 'ai' && !seg.verified,
                    );
                    const lineUnit = first.ensembleId
                      ? subUnitMap.get(first.ensembleId)
                      : null;
                    const accentBg = buildLineAccentGradient(
                      lineSegments,
                      memberMap,
                    );

                    // Show single sub-unit badge when a sub-unit owns the line, otherwise individual singers or ALL
                    const singerBadges: Array<{
                      id: string;
                      label: string;
                      colorHex?: string;
                    }> = [];

                    if (lineSegments.some((s) => s.isAll)) {
                      singerBadges.push({ id: 'all', label: t`ALL` });
                    } else if (lineUnit) {
                      singerBadges.push({
                        id: `unit-${lineUnit.id}`,
                        label: lineUnit.name,
                        colorHex: lineUnit.colorHex,
                      });
                    } else {
                      for (const seg of lineSegments) {
                        for (const memberId of seg.memberIds) {
                          const m = memberMap.get(memberId);
                          if (m && !singerBadges.some((b) => b.id === m.id)) {
                            singerBadges.push({
                              id: m.id,
                              label: m.displayName,
                              colorHex: m.colorHex,
                            });
                          }
                        }
                      }
                    }

                    return (
                      <button
                        key={first.id}
                        ref={isLineActive ? activeLineRef : undefined}
                        type="button"
                        onClick={() => {
                          setSelectedSegmentId(first.id);
                          handleSeekMs(first.startMs);
                        }}
                        style={
                          {
                            '--line-accent-bg': accentBg,
                          } as React.CSSProperties
                        }
                        {...stylex.props(
                          styles.lyricRow,
                          isLineActive && styles.lyricRowActive,
                          isLineSelected &&
                            editorOpen &&
                            styles.lyricRowSelected,
                        )}
                      >
                        <span
                          aria-hidden="true"
                          {...stylex.props(
                            styles.lyricAccentBar,
                            isLineActive && styles.lyricAccentBarActive,
                          )}
                        />
                        <div {...stylex.props(styles.lyricRowBody)}>
                          {(singerBadges.length > 0 || hasAiDraft) && (
                            <div {...stylex.props(styles.lyricMeta)}>
                              {isLineActive
                                ? singerBadges.map((badge) => (
                                    <span
                                      key={badge.id}
                                      style={
                                        badge.colorHex
                                          ? ({
                                              '--badge-bg': badge.colorHex,
                                              '--badge-fg':
                                                getContrastTextColor(
                                                  badge.colorHex,
                                                ),
                                            } as React.CSSProperties)
                                          : undefined
                                      }
                                      {...stylex.props(
                                        styles.singerTag,
                                        badge.colorHex != null &&
                                          styles.singerTagColored,
                                      )}
                                    >
                                      {badge.label}
                                    </span>
                                  ))
                                : singerBadges.map((badge) => (
                                    <span
                                      key={badge.id}
                                      style={
                                        badge.colorHex
                                          ? ({
                                              '--dot-color': badge.colorHex,
                                            } as React.CSSProperties)
                                          : undefined
                                      }
                                      {...stylex.props(styles.quietSingerTag)}
                                    >
                                      <span
                                        aria-hidden="true"
                                        {...stylex.props(
                                          styles.quietDot,
                                          badge.colorHex == null &&
                                            styles.quietDotEnergy,
                                        )}
                                      />
                                      <span>{badge.label}</span>
                                    </span>
                                  ))}
                              {hasAiDraft && (
                                <span {...stylex.props(styles.aiDraftTag)}>
                                  {t`AI draft`}
                                </span>
                              )}
                            </div>
                          )}

                          <p
                            {...stylex.props(
                              styles.lyricText,
                              isLineActive && styles.lyricTextActive,
                            )}
                          >
                            {lineSegments.map((seg) => {
                              const segActive =
                                currentTimeMs >= seg.startMs &&
                                currentTimeMs < seg.endMs;
                              const firstMember = seg.memberIds[0]
                                ? memberMap.get(seg.memberIds[0])
                                : null;
                              const segColor = seg.isAll
                                ? 'var(--md-sys-color-primary)'
                                : (firstMember?.colorHex ??
                                  'var(--md-sys-color-outline)');

                              return (
                                <span
                                  key={seg.id}
                                  style={
                                    {
                                      '--seg-color': segColor,
                                    } as React.CSSProperties
                                  }
                                  {...stylex.props(
                                    styles.lyricSpan,
                                    segActive && styles.lyricSpanActive,
                                  )}
                                >
                                  {seg.text}
                                </span>
                              );
                            })}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {editorOpen && (
            <VocalStageEditor
              timeline={timeline}
              selectedSegmentId={
                selectedSegmentId ?? activeSegments[0]?.id ?? null
              }
              offsetMs={offsetMs}
              onChangeOffsetMs={handleChangeOffsetMs}
              onLoadStarterPack={() => void handleLoadStarterPack()}
              canToggleDemo={track != null}
              demoMode={demoMode}
              onToggleDemo={() => setDemoMode((v) => !v)}
              onImportJson={() => fileInputRef.current?.click()}
              onExportJson={handleExportJson}
              onSelectSegment={setSelectedSegmentId}
              onChangeTimeline={updateTimeline}
              onResetDemo={handleResetDemo}
              onClose={() => setEditorOpen(false)}
            />
          )}
        </div>

        {/* Centered Borealis Transport Capsule */}
        <footer {...stylex.props(styles.transport)}>
          <div {...stylex.props(styles.transportButtons)}>
            <button
              type="button"
              aria-label={t`Previous`}
              onClick={() => {
                if (isUsingDemo) {
                  setDemoTimeMs(0);
                } else {
                  void player.previous();
                }
              }}
              {...stylex.props(styles.transportBtn)}
            >
              <Icon name="skipBack" size={16} />
            </button>
            <button
              type="button"
              aria-label={activePlaying ? t`Pause` : t`Play`}
              onClick={() => {
                if (isUsingDemo) {
                  setDemoPlaying((v) => !v);
                } else {
                  void player.playPause();
                }
              }}
              {...stylex.props(
                styles.playBtn,
                activePlaying && styles.playBtnPlaying,
              )}
            >
              <Icon name={activePlaying ? 'pause' : 'play'} size={20} />
            </button>
            <button
              type="button"
              aria-label={t`Next`}
              onClick={() => {
                if (isUsingDemo) {
                  setDemoTimeMs((prev) =>
                    Math.min(DEMO_STAGE_DURATION_MS - 1_000, prev + 4_000),
                  );
                } else {
                  void player.next();
                }
              }}
              {...stylex.props(styles.transportBtn)}
            >
              <Icon name="skipForward" size={16} />
            </button>
          </div>

          <div {...stylex.props(styles.scrubberWrap)}>
            <span {...stylex.props(styles.timeLabel)}>
              {parseDuration(Math.floor(currentTimeMs / 1000))}
            </span>
            <Slider.Root
              min={0}
              max={totalDurationMs}
              step={100}
              value={Math.min(currentTimeMs, totalDurationMs)}
              onValueChange={handleSeekMs}
              aria-label={t`Stage timeline`}
              {...stylex.props(styles.sliderRoot)}
            >
              <Slider.Control {...stylex.props(styles.sliderControl)}>
                <Slider.Track {...stylex.props(styles.sliderTrack)}>
                  <div
                    style={
                      { '--seek-gradient': seekGradient } as React.CSSProperties
                    }
                    {...stylex.props(styles.sliderRail)}
                  />
                  <Slider.Indicator {...stylex.props(styles.sliderIndicator)}>
                    <div {...stylex.props(styles.sliderFill)} />
                  </Slider.Indicator>
                </Slider.Track>
                <Slider.Thumb {...stylex.props(styles.sliderThumb)} />
              </Slider.Control>
            </Slider.Root>
            <span {...stylex.props(styles.timeLabel)}>
              {parseDuration(Math.floor(totalDurationMs / 1000))}
            </span>
          </div>

          {oshiMemberId != null && memberMap.get(oshiMemberId) != null && (
            <div {...stylex.props(styles.oshiBar)}>
              <span {...stylex.props(styles.oshiTag)}>
                {t`Oshi`}: {memberMap.get(oshiMemberId)?.displayName}
              </span>
              <button
                type="button"
                onClick={() => {
                  const prevMs = findOshiJumpMs(
                    slices,
                    oshiMemberId,
                    currentTimeMs,
                    'prev',
                  );
                  if (prevMs != null) handleSeekMs(prevMs);
                }}
                {...stylex.props(styles.oshiJumpBtn)}
              >
                {t`Prev`}
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextMs = findOshiJumpMs(
                    slices,
                    oshiMemberId,
                    currentTimeMs,
                    'next',
                  );
                  if (nextMs != null) handleSeekMs(nextMs);
                }}
                {...stylex.props(styles.oshiJumpBtn)}
              >
                {t`Next`}
              </button>
              <button
                type="button"
                aria-label={t`Clear Oshi Mode`}
                onClick={() => setOshiMemberId(null)}
                {...stylex.props(styles.oshiJumpBtn)}
              >
                &times;
              </button>
            </div>
          )}
        </footer>
      </div>

      {/* Clickable Member Profile Sheet */}
      {selectedMember != null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedMember.name}
          onClick={() => setSelectedMemberId(null)}
          {...stylex.props(styles.sheetBackdrop)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={
              {
                '--member-color': selectedMember.colorHex,
                '--member-fg': getContrastTextColor(selectedMember.colorHex),
              } as React.CSSProperties
            }
            {...stylex.props(styles.sheetCard)}
          >
            <div {...stylex.props(styles.sheetHeader)}>
              <div {...stylex.props(styles.sheetAvatar)}>
                {selectedMember.avatarUrl ? (
                  <img
                    src={selectedMember.avatarUrl}
                    alt={selectedMember.name}
                    {...stylex.props(styles.memberAvatarImg)}
                  />
                ) : (
                  <span {...stylex.props(styles.sheetInitials)}>
                    {getMemberInitials(selectedMember.name)}
                  </span>
                )}
              </div>

              <div {...stylex.props(styles.sheetTitleBlock)}>
                <h2 {...stylex.props(styles.sheetName)}>
                  {selectedMember.name}
                </h2>
                <p {...stylex.props(styles.sheetMeta)}>
                  {timeline.groupName}
                  {selectedMember.subUnitId &&
                  subUnitMap.get(selectedMember.subUnitId)
                    ? ` · ${subUnitMap.get(selectedMember.subUnitId)?.name}`
                    : ''}
                  {selectedMember.aliases.length > 0
                    ? ` · ${selectedMember.aliases.join(', ')}`
                    : ''}
                </p>
              </div>

              <button
                type="button"
                aria-label={t`Close member profile`}
                onClick={() => setSelectedMemberId(null)}
                {...stylex.props(styles.closeBtn)}
              >
                &times;
              </button>
            </div>

            <div {...stylex.props(styles.sheetActionsRow)}>
              <button
                type="button"
                onClick={() =>
                  setOshiMemberId((prev) =>
                    prev === selectedMember.id ? null : selectedMember.id,
                  )
                }
                {...stylex.props(
                  styles.artistLinkBtn,
                  oshiMemberId === selectedMember.id && styles.oshiBtnActive,
                )}
              >
                {oshiMemberId === selectedMember.id
                  ? t`Pinned as Oshi`
                  : t`Pin as Oshi`}
              </button>

              {matchingArtistRoute != null && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMemberId(null);
                    closeStage();
                    void navigate({
                      to: '/artists/$artistID',
                      params: { artistID: matchingArtistRoute },
                    });
                  }}
                  {...stylex.props(styles.artistLinkBtn)}
                >
                  {t`Open Artist Page`} ({matchingArtistRoute})
                </button>
              )}
            </div>

            <div {...stylex.props(styles.sheetLists)}>
              <div>
                <h3 {...stylex.props(styles.sheetSectionTitle)}>
                  {t`Solo tracks`} ({matchedTracks.soloTracks.length})
                </h3>
                {matchedTracks.soloTracks.length === 0 ? (
                  <p {...stylex.props(styles.emptyHint)}>
                    {t`No solo tracks matched in your library yet.`}
                  </p>
                ) : (
                  <div {...stylex.props(styles.trackList)}>
                    {matchedTracks.soloTracks.slice(0, 6).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handlePlayTrack(item)}
                        {...stylex.props(styles.trackBtn)}
                      >
                        <span {...stylex.props(styles.trackTitle)}>
                          {item.title}
                        </span>
                        <span {...stylex.props(styles.trackAlbum)}>
                          {item.album}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 {...stylex.props(styles.sheetSectionTitle)}>
                  {t`Group tracks`} ({matchedTracks.groupTracks.length})
                </h3>
                {matchedTracks.groupTracks.length === 0 ? (
                  <p {...stylex.props(styles.emptyHint)}>
                    {t`No group tracks matched in your library yet.`}
                  </p>
                ) : (
                  <div {...stylex.props(styles.trackList)}>
                    {matchedTracks.groupTracks.slice(0, 6).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handlePlayTrack(item)}
                        {...stylex.props(styles.trackBtn)}
                      >
                        <span {...stylex.props(styles.trackTitle)}>
                          {item.title}
                        </span>
                        <span {...stylex.props(styles.trackAlbum)}>
                          {item.album}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

const styles = stylex.create({
  overlay: {
    position: 'fixed',
    top: 'var(--shell-titlebar-height)',
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 60,
    isolation: 'isolate',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: 'var(--canvas)',
    color: 'var(--md-sys-color-on-surface)',
  },
  backdropCover: {
    position: 'absolute',
    inset: '-10%',
    width: '120%',
    height: '120%',
    objectFit: 'cover',
    opacity: 0.36,
    pointerEvents: 'none',
    zIndex: 0,
  },
  backdropCoverFallback: {
    filter: 'blur(68px) saturate(1.45)',
  },
  backdropAura: {
    position: 'absolute',
    inset: '-10%',
    pointerEvents: 'none',
    zIndex: 0,
    backgroundImage:
      'radial-gradient(60% 50% at 20% 15%, var(--md-sys-color-energy-wash) 0%, transparent 72%), radial-gradient(50% 50% at 85% 85%, color-mix(in srgb, var(--md-sys-color-tertiary-container) 36%, transparent) 0%, transparent 75%)',
  },
  backdropNoise: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
    backgroundImage: 'var(--noise-svg-url)',
    backgroundRepeat: 'repeat',
    opacity: 'var(--noise-opacity)',
  },
  hiddenInput: {
    display: 'none',
  },
  stageShell: {
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    minHeight: 0,
    paddingBlock: '12px',
    paddingInline: '20px',
    rowGap: '12px',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: '10px',
    columnGap: '14px',
    flexShrink: 0,
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '12px',
    minWidth: 0,
  },
  thumbWrap: {
    width: '44px',
    height: '44px',
    borderRadius: 'var(--radius-md)',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'var(--surface-glass-high)',
    boxShadow: 'var(--elevation-1)',
    flexShrink: 0,
  },
  thumbImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
  titleBlock: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
  },
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '10px',
    flexWrap: 'wrap',
  },
  stageTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'var(--md-sys-typescale-headline-medium-size)',
    lineHeight: 'var(--md-sys-typescale-headline-medium-line-height)',
    fontWeight: 700,
    fontVariationSettings: '"ROND" 40',
    color: 'var(--md-sys-color-on-surface)',
  },
  stageSubtitle: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  allBadge: {
    paddingBlock: '2px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    backgroundImage:
      'linear-gradient(90deg, var(--md-sys-color-energy-start), var(--md-sys-color-energy-end))',
    color: '#0b0a0e',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 700,
  },
  subUnitBadge: {
    paddingBlock: '2px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--badge-bg)',
    color: 'var(--badge-fg)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 700,
  },
  headerActions: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
  },
  pillBtn: {
    minHeight: '32px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--surface-glass-bg)',
      ':hover': 'var(--surface-glass-high)',
    },
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'inset 0 1px 0 var(--surface-sheen)',
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  pillBtnActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-primary-container)',
      ':hover': 'var(--md-sys-color-primary-container)',
    },
    color: 'var(--md-sys-color-on-primary-container)',
  },
  closeBtn: {
    width: '34px',
    height: '34px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--surface-glass-bg)',
      ':hover': 'var(--md-sys-color-secondary-container)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontSize: '20px',
    cursor: 'pointer',
    flexShrink: 0,
  },
  errorBanner: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBlock: '8px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--md-sys-color-error)',
    color: 'var(--md-sys-color-on-error)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    fontWeight: 600,
  },
  smallDismiss: {
    minHeight: '28px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    color: 'inherit',
    cursor: 'pointer',
  },
  mainSplit: {
    display: 'flex',
    flexGrow: 1,
    minHeight: 0,
    columnGap: '16px',
  },
  stageColumn: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    minWidth: 0,
    minHeight: 0,
    rowGap: '10px',
  },
  conflictPill: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '8px',
    minHeight: '32px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-tertiary-container)',
    color: 'var(--md-sys-color-on-tertiary-container)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
  },
  memberStripSection: {
    position: 'relative',
    overflow: 'hidden',
    flexShrink: 0,
    width: 'fit-content',
    maxWidth: '100%',
    marginInline: 'auto',
    paddingBlock: '10px',
    paddingInline: '16px',
    borderRadius: 'var(--radius-xl)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-surface-container) 78%, transparent)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 9%, transparent)',
    boxShadow: 'var(--elevation-1), inset 0 1px 0 var(--surface-sheen)',
  },
  capsuleBakedBg: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    opacity: 0.24,
    pointerEvents: 'none',
    zIndex: 0,
  },
  emptyCastBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    rowGap: '8px',
    columnGap: '12px',
  },
  emptyCastActions: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
  },
  memberStrip: {
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    rowGap: '8px',
    columnGap: '10px',
  },
  memberTile: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    rowGap: '5px',
    minWidth: '62px',
    minHeight: '32px',
    paddingBlock: '4px',
    paddingInline: '6px',
    borderRadius: 'var(--radius-lg)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 8%, transparent)',
    },
    cursor: 'pointer',
    transitionProperty: 'opacity, transform, background-color',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  memberTileDim: {
    opacity: 0.44,
  },
  memberAvatar: {
    width: '46px',
    height: '46px',
    borderRadius: '18px',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'var(--member-color)',
    color: 'var(--member-fg)',
    borderWidth: '1.5px',
    borderStyle: 'solid',
    borderColor: 'rgba(255, 255, 255, 0.28)',
    boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.24)',
    transform: 'scale(1)',
    transitionProperty: 'transform, border-radius, box-shadow, border-color',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  memberAvatarActive: {
    borderRadius: 'var(--radius-pill)',
    transform: {
      default: 'scale(1.14)',
      '@media (prefers-reduced-motion: reduce)': 'scale(1)',
    },
    borderColor: '#ffffff',
    boxShadow: '0 0 0 3px var(--member-color)',
  },
  memberAvatarBg: {
    borderRadius: '14px',
    transform: {
      default: 'scale(1.06)',
      '@media (prefers-reduced-motion: reduce)': 'scale(1)',
    },
    borderStyle: 'dashed',
    borderColor: 'var(--member-color)',
  },
  memberAvatarOshi: {
    outlineWidth: '2px',
    outlineStyle: 'solid',
    outlineColor: 'var(--md-sys-color-tertiary)',
    outlineOffset: '2px',
  },
  memberAvatarImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
  memberInitials: {
    fontFamily: 'var(--font-display)',
    fontSize: '15px',
    fontWeight: 700,
    letterSpacing: '0.02em',
  },
  memberLabel: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 550,
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  memberLabelActive: {
    color: 'var(--md-sys-color-on-surface)',
    fontWeight: 700,
  },
  lyricsViewport: {
    flexGrow: 1,
    minHeight: 0,
    overflowY: 'auto',
    scrollbarWidth: 'none',
    paddingBlock: '28px',
    paddingInline: '8px',
    maskImage:
      'linear-gradient(to bottom, transparent 0%, #000 10%, #000 84%, transparent 100%)',
  },
  lyricsEmpty: {
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    rowGap: '8px',
  },
  emptyTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'var(--md-sys-typescale-title-large-size)',
    color: 'var(--md-sys-color-on-surface)',
  },
  emptyHint: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  lyricsList: {
    maxWidth: '780px',
    marginInline: 'auto',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '8px',
    paddingBlock: '24px',
  },
  lyricRow: {
    display: 'flex',
    alignItems: 'stretch',
    columnGap: '14px',
    width: '100%',
    minHeight: '44px',
    paddingBlock: '10px',
    paddingInline: '16px',
    borderRadius: 'var(--radius-xl)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'transparent',
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 6%, transparent)',
    },
    textAlign: 'left',
    cursor: 'pointer',
    opacity: 0.36,
    transitionProperty:
      'opacity, background-color, transform, border-color, box-shadow',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  lyricRowActive: {
    opacity: 1,
    paddingBlock: '14px',
    backgroundColor: {
      default:
        'color-mix(in srgb, var(--md-sys-color-surface-container-high) 62%, transparent)',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-surface-container-high) 68%, transparent)',
    },
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 10%, transparent)',
    boxShadow: 'var(--elevation-2), inset 0 1px 0 var(--surface-sheen)',
    transform: {
      default: 'scale(1.02)',
      '@media (prefers-reduced-motion: reduce)': 'scale(1)',
    },
  },
  lyricRowSelected: {
    borderColor: 'var(--md-sys-color-primary)',
  },
  lyricAccentBar: {
    width: '3px',
    borderRadius: 'var(--radius-pill)',
    flexShrink: 0,
    backgroundImage: 'var(--line-accent-bg)',
  },
  lyricAccentBarActive: {
    width: '4px',
  },
  lyricRowBody: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '5px',
    minWidth: 0,
  },
  lyricMeta: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    rowGap: '4px',
    columnGap: '8px',
  },
  singerTag: {
    paddingBlock: '2px',
    paddingInline: '9px',
    borderRadius: 'var(--radius-pill)',
    backgroundImage:
      'linear-gradient(90deg, var(--md-sys-color-energy-start), var(--md-sys-color-energy-end))',
    color: '#0b0a0e',
    fontSize: '11px',
    fontWeight: 700,
  },
  singerTagColored: {
    backgroundImage: 'none',
    backgroundColor: 'var(--badge-bg)',
    color: 'var(--badge-fg)',
  },
  quietSingerTag: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '5px',
    fontSize: '11px',
    fontWeight: 600,
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  quietDot: {
    width: '8px',
    height: '8px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--dot-color)',
    flexShrink: 0,
  },
  quietDotEnergy: {
    backgroundImage:
      'linear-gradient(90deg, var(--md-sys-color-energy-start), var(--md-sys-color-energy-end))',
  },
  aiDraftTag: {
    paddingBlock: '1px',
    paddingInline: '7px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-tertiary-container)',
    color: 'var(--md-sys-color-on-tertiary-container)',
    fontSize: '11px',
    fontWeight: 600,
  },
  lyricText: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '20px',
    lineHeight: '28px',
    fontWeight: 550,
    color: 'var(--md-sys-color-on-surface)',
  },
  lyricTextActive: {
    fontSize: '28px',
    lineHeight: '38px',
    fontWeight: 760,
    fontVariationSettings: '"ROND" 40, "opsz" 36',
  },
  lyricSpan: {
    borderBottomWidth: '2px',
    borderBottomStyle: 'solid',
    borderBottomColor: 'transparent',
    paddingBottom: '1px',
  },
  lyricSpanActive: {
    borderBottomColor: 'var(--seg-color)',
  },
  transport: {
    flexShrink: 0,
    width: 'min(760px, 100%)',
    marginInline: 'auto',
    display: 'flex',
    alignItems: 'center',
    columnGap: '16px',
    paddingBlock: '8px',
    paddingInline: '16px',
    borderRadius: 'var(--radius-xl)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-surface-container-high) 58%, transparent)',
    backdropFilter: 'blur(26px)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 9%, transparent)',
    boxShadow: 'var(--elevation-2), inset 0 1px 0 var(--surface-sheen)',
  },
  transportButtons: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '6px',
    flexShrink: 0,
  },
  transportBtn: {
    width: '34px',
    height: '34px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 12%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface)',
    cursor: 'pointer',
  },
  playBtn: {
    width: '40px',
    height: '40px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 'var(--radius-md)',
    borderWidth: 0,
    backgroundColor: 'var(--md-sys-color-primary-container)',
    color: 'var(--md-sys-color-on-primary-container)',
    boxShadow: 'var(--elevation-1), inset 0 1px 0 var(--surface-sheen)',
    cursor: 'pointer',
    transitionProperty: 'border-radius, transform',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  playBtnPlaying: {
    borderRadius: 'var(--radius-pill)',
  },
  scrubberWrap: {
    flexGrow: 1,
    display: 'flex',
    alignItems: 'center',
    columnGap: '10px',
    minWidth: 0,
  },
  sliderRoot: {
    flexGrow: 1,
    minWidth: 0,
  },
  sliderControl: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    userSelect: 'none',
    touchAction: 'none',
    height: '18px',
    width: '100%',
    cursor: 'pointer',
  },
  sliderTrack: {
    display: 'flex',
    alignItems: 'center',
    position: 'relative',
    width: '100%',
    height: '100%',
  },
  sliderRail: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: '6px',
    borderRadius: 'var(--radius-pill)',
    backgroundImage: 'var(--seek-gradient)',
    pointerEvents: 'none',
  },
  sliderIndicator: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    height: '100%',
    pointerEvents: 'none',
  },
  sliderFill: {
    width: '100%',
    height: '6px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  sliderThumb: {
    width: '12px',
    height: '12px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-primary)',
    boxShadow: '0 0 10px var(--md-sys-color-energy-wash)',
    borderWidth: 0,
    cursor: 'pointer',
  },
  timeLabel: {
    fontVariantNumeric: 'tabular-nums',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
    minWidth: '38px',
    textAlign: 'center',
  },
  oshiBar: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '6px',
    flexShrink: 0,
  },
  oshiTag: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 700,
    color: 'var(--md-sys-color-tertiary)',
  },
  oshiJumpBtn: {
    minHeight: '28px',
    minWidth: '28px',
    paddingInline: '8px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 10%, transparent)',
    color: 'var(--md-sys-color-on-surface)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  sheetActionsRow: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: '8px',
    rowGap: '8px',
  },
  oshiBtnActive: {
    backgroundColor: 'var(--md-sys-color-tertiary)',
    color: 'var(--md-sys-color-on-tertiary)',
  },
  sheetBackdrop: {
    position: 'absolute',
    inset: 0,
    zIndex: 80,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '24px',
    backgroundColor: 'color-mix(in srgb, var(--canvas) 74%, transparent)',
    backdropFilter: 'blur(var(--surface-blur-strong))',
  },
  sheetCard: {
    width: 'min(540px, 92vw)',
    maxHeight: '80vh',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '14px',
    padding: '20px',
    borderRadius: 'var(--radius-xl)',
    backgroundColor: 'var(--surface-glass-high)',
    boxShadow: 'var(--elevation-2), inset 0 1px 0 var(--surface-sheen)',
  },
  sheetHeader: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '14px',
  },
  sheetAvatar: {
    width: '56px',
    height: '56px',
    borderRadius: 'var(--radius-pill)',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'var(--member-color)',
    color: 'var(--member-fg)',
    flexShrink: 0,
  },
  sheetInitials: {
    fontFamily: 'var(--font-display)',
    fontSize: '20px',
    fontWeight: 700,
  },
  sheetTitleBlock: {
    flexGrow: 1,
    minWidth: 0,
  },
  sheetName: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'var(--md-sys-typescale-headline-medium-size)',
    color: 'var(--md-sys-color-on-surface)',
  },
  sheetMeta: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  artistLinkBtn: {
    alignSelf: 'flex-start',
    minHeight: '34px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'var(--md-sys-color-primary)',
    color: 'var(--md-sys-color-on-primary)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  sheetLists: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '14px',
  },
  sheetSectionTitle: {
    margin: 0,
    marginBottom: '6px',
    fontSize: 'var(--md-sys-typescale-title-medium-size)',
    color: 'var(--md-sys-color-on-surface)',
  },
  trackList: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '4px',
  },
  trackBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '10px',
    minHeight: '36px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-md)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'color-mix(in srgb, var(--md-sys-color-on-surface) 6%, transparent)',
      ':hover': 'var(--md-sys-color-secondary-container)',
    },
    color: 'var(--md-sys-color-on-surface)',
    cursor: 'pointer',
    textAlign: 'left',
  },
  trackTitle: {
    fontWeight: 600,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  trackAlbum: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
    flexShrink: 0,
  },
});
