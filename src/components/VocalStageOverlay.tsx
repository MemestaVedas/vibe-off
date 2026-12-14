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
import useProgressiveBlur from '../hooks/useProgressiveBlur';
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
import { stopPropagation } from '../lib/utils-events';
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
import Icon, { type IconName } from './Icon';
import StageQueuePanel from './StageQueuePanel';
import VocalStageEditor from './VocalStageEditor';

type StageSideView = 'none' | 'lyrics' | 'queue';

const VOLUME_SMOOTHING_FACTOR = 2.5;
const smoothifyVolume = (value: number): number =>
  value ** VOLUME_SMOOTHING_FACTOR;
const unsmoothifyVolume = (value: number): number =>
  value ** (1.0 / VOLUME_SMOOTHING_FACTOR);

function getVolumeIcon(volume: number, muted: boolean): IconName {
  if (muted) return 'volumeMute';
  if (volume === 0) return 'volumeOff';
  if (volume < 0.33) return 'volumeLow';
  if (volume < 0.67) return 'volumeMedium';
  return 'volumeHigh';
}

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
  const queue = usePlayerState((state) => state.queue);
  const queueCursor = usePlayerState((state) => state.queueCursor);
  const shuffle = usePlayerState((state) => state.shuffle);
  const repeat = usePlayerState((state) => state.repeat);
  const volume = usePlayerState((state) => state.volume);
  const muted = usePlayerState((state) => state.muted);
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
  const [editorOpen, setEditorOpen] = useState(false);
  const [sideView, setSideView] = useState<StageSideView>('none');
  const [volumeOpen, setVolumeOpen] = useState(false);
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
  const volumeWrapRef = useRef<HTMLDivElement>(null);
  const manualScrollUntilRef = useRef(0);

  const isUsingDemo = track == null || demoMode;
  const progressiveBlur = useProgressiveBlur(isUsingDemo ? null : coverUrl);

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
    if (!stageOpen) {
      setVolumeOpen(false);
      return;
    }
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
      if (volumeOpen) {
        setVolumeOpen(false);
        return;
      }
      closeStage();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stageOpen, selectedMemberId, volumeOpen, closeStage]);

  useEffect(() => {
    if (!volumeOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        volumeWrapRef.current != null &&
        !volumeWrapRef.current.contains(event.target as Node)
      ) {
        setVolumeOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [volumeOpen]);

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
    if (!stageOpen || sideView !== 'lyrics' || activeLineIndex < 0) return;
    if (Date.now() < manualScrollUntilRef.current) return;
    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    activeLineRef.current?.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [stageOpen, sideView, activeLineIndex]);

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

  const handleVolumeChange = useCallback((value: number) => {
    const smoothVolume = smoothifyVolume(value);
    void player.unmute();
    player.setVolume(smoothVolume);
  }, []);

  const toggleSideView = useCallback(
    (nextView: Exclude<StageSideView, 'none'>) => {
      setSideView((prev) => (prev === nextView ? 'none' : nextView));
    },
    [],
  );

  if (!stageOpen) {
    return null;
  }

  const stageTitle = isUsingDemo
    ? DEMO_STAGE_TIMELINE.title
    : (track?.title ?? timeline.title ?? t`Vocal Stage`);
  const artistLabel = isUsingDemo
    ? DEMO_STAGE_TIMELINE.groupName
    : track?.artists.join(', ') || timeline.groupName || t`Unknown artist`;
  const activePlaying = isUsingDemo ? demoPlaying : !isPaused;
  const isSplit = sideView !== 'none';
  const hasCastMembers = timeline.members.length > 0;
  const hasSeekSlices = slices.some(
    (s) => s.leadMemberIds.length > 0 || s.isAll,
  );
  const queuePositionText =
    !isUsingDemo && queue.length > 0 && queueCursor != null
      ? `${queueCursor + 1} / ${queue.length}`
      : null;
  const footerMetaText = isUsingDemo
    ? t`Demo vocal stage · Love Live! 9-member prototype`
    : [track?.album, track?.format_label].filter(Boolean).join(' · ');

  const renderMemberStrip = (compact: boolean) => {
    if (!hasCastMembers && !editorOpen) {
      return null;
    }

    return (
      <section
        aria-label={t`Performers`}
        {...stylex.props(
          styles.memberStripSection,
          compact && styles.memberStripCompact,
        )}
      >
        {!hasCastMembers ? (
          <div {...stylex.props(styles.emptyCastBar)}>
            <p {...stylex.props(styles.stageMutedText)}>
              {t`No cast configured for this track yet.`}
            </p>
            <div {...stylex.props(styles.emptyCastActions)}>
              <button
                type="button"
                onClick={() => void handleLoadStarterPack()}
                {...stylex.props(
                  styles.stagePillBtn,
                  styles.stagePillBtnActive,
                )}
              >
                {t`Load Love Live! Starter Packs`}
              </button>
              <button
                type="button"
                onClick={handleResetDemo}
                {...stylex.props(styles.stagePillBtn)}
              >
                {t`Load 9-member demo cast`}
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
                      compact && styles.memberAvatarCompact,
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
    );
  };

  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-label={t`Vocal Stage`}
      {...stylex.props(styles.overlay)}
    >
      {/* Seamless edge-to-edge artwork stage: full-width by default, compresses to left half in split mode */}
      <div
        aria-hidden="true"
        {...stylex.props(
          styles.artworkStage,
          isSplit && styles.artworkStageSplit,
        )}
      >
        {/* Layer 0: Crisp edge-to-edge album artwork */}
        {coverUrl != null && !isUsingDemo && (
          <img
            src={coverUrl}
            alt=""
            aria-hidden="true"
            draggable={false}
            {...stylex.props(styles.backdropArt)}
          />
        )}

        {/* Layer 1a: Pre-baked soft cover blur band (bridges sharp artwork -> deep blur) */}
        {progressiveBlur != null && !isUsingDemo && (
          <img
            src={progressiveBlur.softUrl}
            alt=""
            aria-hidden="true"
            draggable={false}
            {...stylex.props(styles.backdropSoftBlur)}
          />
        )}

        {/* Layer 1b: Pre-baked deep cover blur band in a concentric hemisphere dome */}
        {(progressiveBlur != null || coverUrl != null) && !isUsingDemo && (
          <img
            src={progressiveBlur?.deepUrl ?? coverUrl ?? undefined}
            alt=""
            aria-hidden="true"
            draggable={false}
            {...stylex.props(
              styles.backdropDeepBlur,
              progressiveBlur == null && styles.backdropBlurFallback,
            )}
          />
        )}

        {/* Layer 2: Material primary hemisphere dome veil (guarantees on-primary contrast) */}
        <div aria-hidden="true" {...stylex.props(styles.backdropPrimaryVeil)} />

        {/* Layer 3: Seamless feather dissolving the right edge into solid material.primary in split mode */}
        <div
          aria-hidden="true"
          {...stylex.props(
            styles.artworkSeamFeather,
            isSplit && styles.artworkSeamFeatherVisible,
          )}
        />
      </div>

      {/* Layer 4: Fine micro-noise anti-banding grain across the entire stage */}
      <div aria-hidden="true" {...stylex.props(styles.backdropNoise)} />

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.cast.json,.pack.json,.ttml,.lrc,application/json"
        onChange={(e) => void handleImportFile(e)}
        {...stylex.props(styles.hiddenInput)}
      />

      <div {...stylex.props(styles.stageShell)}>
        {queuePositionText != null && (
          <div {...stylex.props(styles.topMetaRow)}>
            <span {...stylex.props(styles.queueCounter)}>
              {queuePositionText}
            </span>
          </div>
        )}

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

        <div
          {...stylex.props(styles.stageBody, isSplit && styles.stageBodySplit)}
        >
          {/* Hero / Transport Column: centered over the lower hemisphere, smoothly pushed left in split mode */}
          <div
            {...stylex.props(
              styles.heroColumn,
              isSplit && styles.heroColumnSplit,
            )}
          >
            {!isSplit && hasCastMembers && renderMemberStrip(true)}

            {/* Artist / Sub-unit Pill */}
            <div {...stylex.props(styles.metaPillRow)}>
              <span {...stylex.props(styles.artistPill)}>
                <svg
                  viewBox="0 0 24 24"
                  width="14"
                  height="14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="2" />
                  <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14" />
                </svg>
                <span>{artistLabel}</span>
              </span>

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

            {/* Hero Track Title */}
            <h1
              {...stylex.props(
                styles.heroTitle,
                isSplit && styles.heroTitleSplit,
              )}
            >
              {stageTitle}
            </h1>

            {/* Centered Transport + Stage Panel Toggles */}
            <div {...stylex.props(styles.controlsRow)}>
              <button
                type="button"
                title={t`Lyrics`}
                aria-label={t`Lyrics`}
                aria-pressed={sideView === 'lyrics'}
                onClick={() => toggleSideView('lyrics')}
                {...stylex.props(
                  styles.controlBtn,
                  sideView === 'lyrics' && styles.controlBtnActive,
                )}
              >
                <Icon name="microphone" size={20} />
              </button>

              <button
                type="button"
                title={t`Queue`}
                aria-label={t`Queue`}
                aria-pressed={sideView === 'queue'}
                onClick={() => toggleSideView('queue')}
                {...stylex.props(
                  styles.controlBtn,
                  sideView === 'queue' && styles.controlBtnActive,
                )}
              >
                <Icon name="list" size={20} />
              </button>

              <button
                type="button"
                title={t`Shuffle`}
                aria-label={t`Shuffle`}
                aria-pressed={shuffle}
                disabled={isUsingDemo}
                onClick={() => {
                  void player.toggleShuffle();
                }}
                {...stylex.props(
                  styles.controlBtn,
                  shuffle && !isUsingDemo && styles.controlBtnActive,
                  isUsingDemo && styles.controlBtnDisabled,
                )}
              >
                <Icon name="shuffle" size={20} />
              </button>

              <button
                type="button"
                title={t`Previous`}
                aria-label={t`Previous`}
                onClick={() => {
                  if (isUsingDemo) {
                    setDemoTimeMs(0);
                  } else {
                    void player.previous();
                  }
                }}
                {...stylex.props(styles.controlBtn)}
              >
                <Icon name="skipBack" size={20} />
              </button>

              <button
                type="button"
                title={activePlaying ? t`Pause` : t`Play`}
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
                <Icon name={activePlaying ? 'pause' : 'play'} size={24} />
              </button>

              <button
                type="button"
                title={t`Next`}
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
                {...stylex.props(styles.controlBtn)}
              >
                <Icon name="skipForward" size={20} />
              </button>

              <button
                type="button"
                title={t`Repeat`}
                aria-label={t`Repeat`}
                aria-pressed={
                  repeat === 'All' ? true : repeat === 'One' ? 'mixed' : false
                }
                disabled={isUsingDemo}
                onClick={() => {
                  void player.toggleRepeat();
                }}
                {...stylex.props(
                  styles.controlBtn,
                  styles.repeatWrap,
                  (repeat === 'All' || repeat === 'One') &&
                    !isUsingDemo &&
                    styles.controlBtnActive,
                  isUsingDemo && styles.controlBtnDisabled,
                )}
              >
                <Icon
                  name={repeat === 'One' ? 'repeatOne' : 'repeat'}
                  size={20}
                />
                {repeat === 'One' && !isUsingDemo && (
                  <span
                    aria-hidden="true"
                    {...stylex.props(styles.repeatOnePip)}
                  >
                    1
                  </span>
                )}
              </button>

              <div ref={volumeWrapRef} {...stylex.props(styles.volumeWrap)}>
                <button
                  type="button"
                  title={t`Volume`}
                  aria-label={t`Volume`}
                  aria-expanded={volumeOpen}
                  onClick={() => setVolumeOpen((v) => !v)}
                  {...stylex.props(
                    styles.controlBtn,
                    volumeOpen && styles.controlBtnActive,
                  )}
                >
                  <Icon
                    name={getVolumeIcon(unsmoothifyVolume(volume), muted)}
                    size={20}
                  />
                </button>

                {volumeOpen && (
                  <div
                    role="region"
                    aria-label={t`Volume control`}
                    {...stylex.props(styles.volumePopover)}
                  >
                    <button
                      type="button"
                      title={muted ? t`Unmute` : t`Mute`}
                      aria-label={muted ? t`Unmute` : t`Mute`}
                      aria-pressed={muted}
                      onClick={() => {
                        void player.toggleMute();
                      }}
                      {...stylex.props(styles.volumeMuteBtn)}
                    >
                      <Icon
                        name={getVolumeIcon(unsmoothifyVolume(volume), muted)}
                        size={16}
                      />
                    </button>

                    <Slider.Root
                      value={unsmoothifyVolume(volume)}
                      min={0}
                      max={1}
                      step={0.01}
                      onKeyDown={stopPropagation}
                      onValueChange={handleVolumeChange}
                      aria-label={t`Volume`}
                      {...stylex.props(styles.volumeSliderRoot)}
                    >
                      <Slider.Control
                        {...stylex.props(
                          styles.volumeSliderControl,
                          muted && styles.volumeSliderMuted,
                        )}
                      >
                        <Slider.Track {...stylex.props(styles.volumeTrack)}>
                          <Slider.Indicator
                            {...stylex.props(styles.volumeFill)}
                          />
                        </Slider.Track>
                        <Slider.Thumb {...stylex.props(styles.volumeThumb)} />
                      </Slider.Control>
                    </Slider.Root>
                  </div>
                )}
              </div>
            </div>

            {/* Scrubber Row */}
            <div
              {...stylex.props(
                styles.scrubberWrap,
                isSplit && styles.scrubberWrapSplit,
              )}
            >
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
                        hasSeekSlices
                          ? ({
                              '--seek-gradient': seekGradient,
                            } as React.CSSProperties)
                          : undefined
                      }
                      {...stylex.props(
                        styles.sliderRail,
                        hasSeekSlices && styles.sliderRailCast,
                      )}
                    />
                    <Slider.Indicator {...stylex.props(styles.sliderIndicator)}>
                      <div
                        {...stylex.props(
                          styles.sliderFill,
                          hasSeekSlices && styles.sliderFillCast,
                        )}
                      />
                    </Slider.Indicator>
                  </Slider.Track>
                  <Slider.Thumb {...stylex.props(styles.sliderThumb)} />
                </Slider.Control>
              </Slider.Root>
              <span {...stylex.props(styles.timeLabel)}>
                {parseDuration(Math.floor(totalDurationMs / 1000))}
              </span>
            </div>

            {/* Subtle Bottom Caption */}
            {footerMetaText && (
              <p {...stylex.props(styles.bottomCaption)}>{footerMetaText}</p>
            )}
          </div>

          {/* Right Split Column: Lyrics (with F11 Vocal Stage) or Queue */}
          {isSplit && (
            <div {...stylex.props(styles.sideColumn)}>
              <div {...stylex.props(styles.sideHeader)}>
                <div {...stylex.props(styles.sideTabs)}>
                  <button
                    type="button"
                    aria-pressed={sideView === 'lyrics'}
                    onClick={() => setSideView('lyrics')}
                    {...stylex.props(
                      styles.sideTabBtn,
                      sideView === 'lyrics' && styles.sideTabBtnActive,
                    )}
                  >
                    <Icon name="microphone" size={16} />
                    <span>{t`Lyrics`}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={sideView === 'queue'}
                    onClick={() => setSideView('queue')}
                    {...stylex.props(
                      styles.sideTabBtn,
                      sideView === 'queue' && styles.sideTabBtnActive,
                    )}
                  >
                    <Icon name="list" size={16} />
                    <span>{t`Queue`}</span>
                  </button>
                </div>

                <div {...stylex.props(styles.sideActions)}>
                  {sideView === 'lyrics' && (
                    <>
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
                          {...stylex.props(styles.stagePillBtn)}
                        >
                          {t`Load Love Live! Starter Packs`}
                        </button>
                      )}

                      {track != null && demoMode && (
                        <button
                          type="button"
                          onClick={() => setDemoMode(false)}
                          {...stylex.props(styles.stagePillBtn)}
                        >
                          {t`Live track`}
                        </button>
                      )}

                      <button
                        type="button"
                        aria-pressed={editorOpen}
                        onClick={() => setEditorOpen((v) => !v)}
                        {...stylex.props(
                          styles.stagePillBtn,
                          editorOpen && styles.stagePillBtnActive,
                        )}
                      >
                        {t`Edit`}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    aria-label={t`Close panel`}
                    title={t`Close panel`}
                    onClick={() => {
                      setSideView('none');
                      setEditorOpen(false);
                    }}
                    {...stylex.props(styles.sideCloseBtn)}
                  >
                    &times;
                  </button>
                </div>
              </div>

              {sideView === 'queue' ? (
                <StageQueuePanel queue={queue} queueCursor={queueCursor} />
              ) : (
                <div {...stylex.props(styles.lyricsSplit)}>
                  <div {...stylex.props(styles.lyricsColumn)}>
                    {oshiMemberId != null &&
                      memberMap.get(oshiMemberId) != null && (
                        <div {...stylex.props(styles.oshiBar)}>
                          <span {...stylex.props(styles.oshiTag)}>
                            {t`Oshi`}:{' '}
                            {memberMap.get(oshiMemberId)?.displayName}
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

                    {renderMemberStrip(true)}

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
                          <p {...stylex.props(styles.stageMutedText)}>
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
                                  if (
                                    m &&
                                    !singerBadges.some((b) => b.id === m.id)
                                  ) {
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
                                {hasCastMembers && (
                                  <span
                                    aria-hidden="true"
                                    {...stylex.props(
                                      styles.lyricAccentBar,
                                      isLineActive &&
                                        styles.lyricAccentBarActive,
                                    )}
                                  />
                                )}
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
                                                      '--badge-bg':
                                                        badge.colorHex,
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
                                                      '--dot-color':
                                                        badge.colorHex,
                                                    } as React.CSSProperties)
                                                  : undefined
                                              }
                                              {...stylex.props(
                                                styles.quietSingerTag,
                                              )}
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
                                        <span
                                          {...stylex.props(styles.aiDraftTag)}
                                        >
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
                                        ? 'var(--md-sys-color-on-primary)'
                                        : (firstMember?.colorHex ??
                                          'transparent');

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
                                            segActive &&
                                              hasCastMembers &&
                                              styles.lyricSpanActive,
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
              )}
            </div>
          )}
        </div>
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
                {...stylex.props(styles.sheetCloseBtn)}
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
                  <p {...stylex.props(styles.sheetEmptyHint)}>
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
                  <p {...stylex.props(styles.sheetEmptyHint)}>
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
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 60,
    isolation: 'isolate',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: 'var(--md-sys-color-primary)',
    color: 'var(--md-sys-color-on-primary)',
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--motion-duration-ambient)',
  },
  artworkStage: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    pointerEvents: 'none',
    zIndex: 0,
    transitionProperty: 'width, height',
    transitionDuration: {
      default: 'var(--motion-duration-spatial-default)',
      '@media (prefers-reduced-motion: reduce)': '60ms',
    },
    transitionTimingFunction: 'var(--motion-spring-spatial-default)',
  },
  artworkStageSplit: {
    width: {
      default: '50%',
      '@media (max-width: 860px)': '100%',
    },
    height: {
      default: '100%',
      '@media (max-width: 860px)': '42%',
    },
    bottom: {
      default: 0,
      '@media (max-width: 860px)': 'auto',
    },
  },
  backdropArt: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    objectPosition: 'center 24%',
    opacity: 0.96,
    pointerEvents: 'none',
  },
  backdropSoftBlur: {
    position: 'absolute',
    inset: '-4%',
    width: '108%',
    height: '108%',
    objectFit: 'cover',
    objectPosition: 'center 24%',
    opacity: 0.94,
    maskImage:
      'radial-gradient(ellipse 84% 84% at 50% 108%, #000 0%, #000 44%, rgba(0, 0, 0, 0.72) 64%, rgba(0, 0, 0, 0.25) 82%, transparent 100%)',
    pointerEvents: 'none',
  },
  backdropDeepBlur: {
    position: 'absolute',
    inset: '-6%',
    width: '112%',
    height: '112%',
    objectFit: 'cover',
    objectPosition: 'center 24%',
    opacity: 0.98,
    maskImage:
      'radial-gradient(ellipse 76% 70% at 50% 110%, #000 0%, #000 38%, rgba(0, 0, 0, 0.7) 58%, rgba(0, 0, 0, 0.18) 78%, transparent 100%)',
    pointerEvents: 'none',
  },
  backdropBlurFallback: {
    filter: 'blur(48px) saturate(1.35)',
  },
  backdropPrimaryVeil: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    backgroundImage:
      'radial-gradient(ellipse 82% 76% at 50% 112%, var(--md-sys-color-primary) 0%, var(--md-sys-color-primary) 34%, color-mix(in srgb, var(--md-sys-color-primary) 92%, transparent) 48%, color-mix(in srgb, var(--md-sys-color-primary) 64%, transparent) 62%, color-mix(in srgb, var(--md-sys-color-primary) 28%, transparent) 76%, color-mix(in srgb, var(--md-sys-color-primary) 6%, transparent) 89%, transparent 100%), linear-gradient(0deg, color-mix(in srgb, var(--md-sys-color-primary) 94%, transparent) 0%, color-mix(in srgb, var(--md-sys-color-primary) 42%, transparent) 12%, transparent 24%)',
  },
  artworkSeamFeather: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    opacity: 0,
    backgroundImage: {
      default:
        'linear-gradient(90deg, transparent 0%, transparent 66%, color-mix(in srgb, var(--md-sys-color-primary) 20%, transparent) 76%, color-mix(in srgb, var(--md-sys-color-primary) 58%, transparent) 86%, color-mix(in srgb, var(--md-sys-color-primary) 90%, transparent) 94%, var(--md-sys-color-primary) 100%)',
      '@media (max-width: 860px)':
        'linear-gradient(180deg, transparent 0%, transparent 54%, color-mix(in srgb, var(--md-sys-color-primary) 68%, transparent) 80%, var(--md-sys-color-primary) 100%)',
    },
    transitionProperty: 'opacity',
    transitionDuration: 'var(--motion-duration-ambient)',
  },
  artworkSeamFeatherVisible: {
    opacity: 1,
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
    paddingTop: '48px',
    paddingBottom: '20px',
    paddingInline: 'clamp(20px, 4vw, 56px)',
    rowGap: '10px',
  },
  topMetaRow: {
    display: 'flex',
    justifyContent: 'flex-end',
    flexShrink: 0,
    minHeight: '18px',
  },
  queueCounter: {
    fontVariantNumeric: 'tabular-nums',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 650,
    letterSpacing: '0.03em',
    color:
      'color-mix(in srgb, var(--md-sys-color-on-primary) 76%, transparent)',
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
    flexShrink: 0,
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
  stageBody: {
    display: 'flex',
    flexGrow: 1,
    minHeight: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
    columnGap: 'clamp(24px, 4vw, 56px)',
    rowGap: '18px',
  },
  stageBodySplit: {
    alignItems: 'stretch',
    justifyContent: 'space-between',
    columnGap: 'clamp(28px, 4vw, 56px)',
    flexDirection: {
      default: 'row',
      '@media (max-width: 860px)': 'column',
    },
  },
  heroColumn: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'flex-end',
    textAlign: 'center',
    width: 'min(700px, 100%)',
    marginInline: 'auto',
    paddingBottom: '8px',
    rowGap: '14px',
    transitionProperty: 'width, max-width, transform',
    transitionDuration: {
      default: 'var(--motion-duration-spatial-default)',
      '@media (prefers-reduced-motion: reduce)': '60ms',
    },
    transitionTimingFunction: 'var(--motion-spring-spatial-default)',
  },
  heroColumnSplit: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    textAlign: 'center',
    marginInline: 0,
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: {
      default: '50%',
      '@media (max-width: 860px)': 'auto',
    },
    width: {
      default: '50%',
      '@media (max-width: 860px)': '100%',
    },
    maxWidth: {
      default: '50%',
      '@media (max-width: 860px)': '100%',
    },
    minWidth: {
      default: '260px',
      '@media (max-width: 860px)': 0,
    },
    paddingInlineEnd: {
      default: 'clamp(16px, 2.5vw, 36px)',
      '@media (max-width: 860px)': 0,
    },
    paddingBottom: '12px',
    rowGap: '12px',
  },
  metaPillRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    rowGap: '6px',
    columnGap: '8px',
  },
  artistPill: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '7px',
    minHeight: '28px',
    paddingBlock: '4px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-on-primary) 16%, transparent)',
    boxShadow:
      'inset 0 1px 0 color-mix(in srgb, var(--md-sys-color-on-primary) 18%, transparent)',
    color: 'var(--md-sys-color-on-primary)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    maxWidth: '100%',
  },
  allBadge: {
    paddingBlock: '3px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-on-primary)',
    color: 'var(--md-sys-color-primary)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 700,
  },
  subUnitBadge: {
    paddingBlock: '3px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--badge-bg)',
    color: 'var(--badge-fg)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 700,
  },
  heroTitle: {
    margin: 0,
    maxWidth: '100%',
    fontFamily: 'var(--font-display)',
    fontSize: 'clamp(34px, 4.8vw, 56px)',
    lineHeight: 1.06,
    fontWeight: 800,
    fontVariationSettings: '"ROND" 40, "opsz" 72',
    letterSpacing: '-0.02em',
    color: 'var(--md-sys-color-on-primary)',
  },
  heroTitleSplit: {
    fontSize: 'clamp(24px, 2.7vw, 34px)',
    lineHeight: 1.12,
    fontWeight: 760,
  },
  controlsRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    rowGap: '8px',
    columnGap: '8px',
  },
  controlBtn: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '38px',
    height: '38px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-primary) 16%, transparent)',
    },
    color:
      'color-mix(in srgb, var(--md-sys-color-on-primary) 88%, transparent)',
    cursor: 'pointer',
    transform: {
      default: 'scale(1)',
      ':active': 'scale(0.92)',
    },
    transitionProperty: 'background-color, color, transform, border-radius',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  controlBtnActive: {
    borderRadius: 'var(--radius-md)',
    backgroundColor: {
      default: 'var(--md-sys-color-on-primary)',
      ':hover': 'var(--md-sys-color-on-primary)',
    },
    color: 'var(--md-sys-color-primary)',
  },
  controlBtnDisabled: {
    opacity: 0.36,
    cursor: 'default',
    pointerEvents: 'none',
  },
  playBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '48px',
    height: '48px',
    marginInline: '4px',
    borderRadius: 'var(--radius-lg)',
    borderWidth: 0,
    backgroundColor: 'var(--md-sys-color-on-primary)',
    color: 'var(--md-sys-color-primary)',
    boxShadow: 'var(--elevation-2)',
    cursor: 'pointer',
    transform: {
      default: 'scale(1)',
      ':hover': 'scale(1.06)',
      ':active': 'scale(0.94)',
    },
    transitionProperty: 'border-radius, transform, box-shadow',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  playBtnPlaying: {
    borderRadius: 'var(--radius-pill)',
  },
  repeatWrap: {
    position: 'relative',
  },
  repeatOnePip: {
    position: 'absolute',
    top: '3px',
    right: '3px',
    minWidth: '14px',
    height: '14px',
    paddingInline: '3px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-primary)',
    color: 'var(--md-sys-color-on-primary)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'var(--md-sys-color-on-primary)',
    fontSize: '9px',
    lineHeight: '12px',
    fontWeight: 800,
    textAlign: 'center',
    pointerEvents: 'none',
  },
  volumeWrap: {
    position: 'relative',
  },
  volumePopover: {
    position: 'absolute',
    bottom: '46px',
    right: 0,
    zIndex: 25,
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
    paddingBlock: '8px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-primary) 74%, color-mix(in srgb, var(--md-sys-color-on-primary) 12%, transparent))',
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow:
      'var(--elevation-2), inset 0 1px 0 color-mix(in srgb, var(--md-sys-color-on-primary) 22%, transparent)',
  },
  volumeMuteBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '28px',
    height: '28px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-primary) 16%, transparent)',
    },
    color: 'var(--md-sys-color-on-primary)',
    cursor: 'pointer',
    flexShrink: 0,
  },
  volumeSliderRoot: {
    width: '96px',
  },
  volumeSliderControl: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    userSelect: 'none',
    touchAction: 'none',
    height: '18px',
    width: '100%',
    cursor: 'pointer',
  },
  volumeSliderMuted: {
    opacity: 0.45,
  },
  volumeTrack: {
    position: 'relative',
    flexGrow: 1,
    height: '4px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-on-primary) 26%, transparent)',
  },
  volumeFill: {
    position: 'absolute',
    height: '100%',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-on-primary)',
  },
  volumeThumb: {
    width: '12px',
    height: '12px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-on-primary)',
    borderWidth: 0,
    cursor: 'pointer',
  },
  scrubberWrap: {
    width: 'min(480px, 100%)',
    display: 'flex',
    alignItems: 'center',
    columnGap: '10px',
    minWidth: 0,
  },
  scrubberWrapSplit: {
    width: 'min(440px, 100%)',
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
    height: '20px',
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
    height: '5px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-on-primary) 24%, transparent)',
    pointerEvents: 'none',
  },
  sliderRailCast: {
    backgroundColor: 'transparent',
    backgroundImage: 'var(--seek-gradient)',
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
    height: '5px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-on-primary)',
  },
  sliderFillCast: {
    backgroundColor: 'rgba(255, 255, 255, 0.36)',
  },
  sliderThumb: {
    width: '12px',
    height: '12px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-on-primary)',
    boxShadow: 'var(--elevation-1)',
    borderWidth: 0,
    cursor: 'pointer',
  },
  timeLabel: {
    fontVariantNumeric: 'tabular-nums',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    color:
      'color-mix(in srgb, var(--md-sys-color-on-primary) 76%, transparent)',
    minWidth: '38px',
    textAlign: 'center',
  },
  bottomCaption: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 550,
    color:
      'color-mix(in srgb, var(--md-sys-color-on-primary) 72%, transparent)',
    maxWidth: '100%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  sideColumn: {
    flexGrow: 1,
    minWidth: 0,
    minHeight: 0,
    paddingInlineStart: {
      default: 'clamp(8px, 1.5vw, 24px)',
      '@media (max-width: 860px)': 0,
    },
    display: 'flex',
    flexDirection: 'column',
    rowGap: '12px',
  },
  sideHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: '8px',
    columnGap: '12px',
    flexShrink: 0,
  },
  sideTabs: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '4px',
    padding: '4px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-on-primary) 12%, transparent)',
    boxShadow:
      'inset 0 1px 0 color-mix(in srgb, var(--md-sys-color-on-primary) 16%, transparent)',
  },
  sideTabBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '6px',
    minHeight: '30px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-primary) 12%, transparent)',
    },
    color:
      'color-mix(in srgb, var(--md-sys-color-on-primary) 82%, transparent)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    cursor: 'pointer',
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  sideTabBtnActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-on-primary)',
      ':hover': 'var(--md-sys-color-on-primary)',
    },
    color: 'var(--md-sys-color-primary)',
  },
  sideActions: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    rowGap: '6px',
    columnGap: '8px',
  },
  stagePillBtn: {
    minHeight: '32px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'color-mix(in srgb, var(--md-sys-color-on-primary) 14%, transparent)',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-primary) 24%, transparent)',
    },
    boxShadow:
      'inset 0 1px 0 color-mix(in srgb, var(--md-sys-color-on-primary) 18%, transparent)',
    color: 'var(--md-sys-color-on-primary)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  stagePillBtnActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-on-primary)',
      ':hover': 'var(--md-sys-color-on-primary)',
    },
    color: 'var(--md-sys-color-primary)',
  },
  sideCloseBtn: {
    width: '32px',
    height: '32px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'color-mix(in srgb, var(--md-sys-color-on-primary) 14%, transparent)',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-primary) 26%, transparent)',
    },
    color: 'var(--md-sys-color-on-primary)',
    fontSize: '19px',
    cursor: 'pointer',
    flexShrink: 0,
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
  lyricsSplit: {
    display: 'flex',
    flexGrow: 1,
    minHeight: 0,
    columnGap: '14px',
  },
  lyricsColumn: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    minWidth: 0,
    minHeight: 0,
    rowGap: '10px',
  },
  memberStripSection: {
    flexShrink: 0,
    width: 'fit-content',
    maxWidth: '100%',
    marginInline: 'auto',
    paddingBlock: '8px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-xl)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-on-primary) 12%, transparent)',
    boxShadow:
      'inset 0 1px 0 color-mix(in srgb, var(--md-sys-color-on-primary) 16%, transparent)',
  },
  memberStripCompact: {
    paddingBlock: '6px',
    paddingInline: '10px',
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
  stageMutedText: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color:
      'color-mix(in srgb, var(--md-sys-color-on-primary) 76%, transparent)',
  },
  memberStrip: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    rowGap: '6px',
    columnGap: '8px',
  },
  memberTile: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    rowGap: '4px',
    minWidth: '54px',
    minHeight: '32px',
    paddingBlock: '4px',
    paddingInline: '5px',
    borderRadius: 'var(--radius-lg)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-primary) 12%, transparent)',
    },
    cursor: 'pointer',
    transitionProperty: 'opacity, transform, background-color',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  memberTileDim: {
    opacity: 0.45,
  },
  memberAvatar: {
    width: '42px',
    height: '42px',
    borderRadius: '16px',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'var(--member-color)',
    color: 'var(--member-fg)',
    borderWidth: '1.5px',
    borderStyle: 'solid',
    borderColor: 'rgba(255, 255, 255, 0.28)',
    transform: 'scale(1)',
    transitionProperty: 'transform, border-radius, box-shadow, border-color',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  memberAvatarCompact: {
    width: '36px',
    height: '36px',
    borderRadius: '14px',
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
    outlineColor: 'var(--md-sys-color-on-primary)',
    outlineOffset: '2px',
  },
  memberAvatarImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
  memberInitials: {
    fontFamily: 'var(--font-display)',
    fontSize: '14px',
    fontWeight: 700,
    letterSpacing: '0.02em',
  },
  memberLabel: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 550,
    color:
      'color-mix(in srgb, var(--md-sys-color-on-primary) 78%, transparent)',
  },
  memberLabelActive: {
    color: 'var(--md-sys-color-on-primary)',
    fontWeight: 700,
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
    color: 'var(--md-sys-color-on-primary)',
  },
  oshiJumpBtn: {
    minHeight: '28px',
    minWidth: '28px',
    paddingInline: '8px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'color-mix(in srgb, var(--md-sys-color-on-primary) 16%, transparent)',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-primary) 26%, transparent)',
    },
    color: 'var(--md-sys-color-on-primary)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  lyricsViewport: {
    flexGrow: 1,
    minHeight: 0,
    overflowY: 'auto',
    scrollbarWidth: 'none',
    paddingBlock: '24px',
    paddingInline: '4px',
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
    fontWeight: 650,
    color: 'var(--md-sys-color-on-primary)',
  },
  lyricsList: {
    maxWidth: '720px',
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
        'color-mix(in srgb, var(--md-sys-color-on-primary) 10%, transparent)',
    },
    textAlign: 'left',
    cursor: 'pointer',
    opacity: 0.46,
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
        'color-mix(in srgb, var(--md-sys-color-on-primary) 14%, transparent)',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-primary) 18%, transparent)',
    },
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-on-primary) 18%, transparent)',
    boxShadow: 'var(--elevation-1)',
    transform: {
      default: 'scale(1.015)',
      '@media (prefers-reduced-motion: reduce)': 'scale(1)',
    },
  },
  lyricRowSelected: {
    borderColor: 'var(--md-sys-color-on-primary)',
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
    backgroundColor: 'var(--md-sys-color-on-primary)',
    color: 'var(--md-sys-color-primary)',
    fontSize: '11px',
    fontWeight: 700,
  },
  singerTagColored: {
    backgroundColor: 'var(--badge-bg)',
    color: 'var(--badge-fg)',
  },
  quietSingerTag: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '5px',
    fontSize: '11px',
    fontWeight: 600,
    color:
      'color-mix(in srgb, var(--md-sys-color-on-primary) 80%, transparent)',
  },
  quietDot: {
    width: '8px',
    height: '8px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--dot-color)',
    flexShrink: 0,
  },
  quietDotEnergy: {
    backgroundColor: 'var(--md-sys-color-on-primary)',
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
    fontWeight: 600,
    color: 'var(--md-sys-color-on-primary)',
  },
  lyricTextActive: {
    fontSize: '26px',
    lineHeight: '36px',
    fontWeight: 780,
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
    color: 'var(--md-sys-color-on-surface)',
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
  sheetCloseBtn: {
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
  sheetEmptyHint: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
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
