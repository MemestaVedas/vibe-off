import type {
  CastMemberSummary,
  SongDnaCatalog,
  SongDnaUnit,
  Track,
} from '../generated/typings';
import { buildTrackIdentity, normalizeText } from './track-identity';

export type SongDnaNodeKind =
  | 'song'
  | 'subunit'
  | 'group'
  | 'member'
  | 'voice_actor';

export interface SongDnaNode {
  id: string;
  kind: SongDnaNodeKind;
  label: string;
  subtitle?: string;
  colorHex?: string;
  franchiseId?: string;
  trackCount: number;
  highlighted: boolean;
  layer: number;
  x: number;
  y: number;
  /** Consolidated local variants when kind === 'song' */
  variants?: Track[];
  /** Member summary when kind === 'member' */
  member?: CastMemberSummary;
  /** Target artist route name when clickable */
  artistRoute?: string;
}

export interface SongDnaEdge {
  id: string;
  from: string;
  to: string;
  style: 'solid' | 'dashed';
  label?: string;
  highlighted: boolean;
}

export interface SongDnaGraphModel {
  nodes: SongDnaNode[];
  edges: SongDnaEdge[];
  width: number;
  height: number;
  focusLabel: string;
  usedPack: boolean;
  usedMusicBrainz: boolean;
}

export interface ConsolidatedSong {
  songId: string;
  title: string;
  variants: Track[];
}

/**
 * Groups local tracks sharing the same normalized songId so duplicates across
 * singles, best-of albums, live, remix, and solo releases appear as one node.
 */
export function consolidateSongsBySongId(
  tracks: readonly Track[],
): ConsolidatedSong[] {
  const bySong = new Map<string, ConsolidatedSong>();
  for (const track of tracks) {
    const ident = buildTrackIdentity(track);
    const existing = bySong.get(ident.songId);
    if (existing) {
      existing.variants.push(track);
      if (
        ident.version === 'full' &&
        track.title.length < existing.title.length
      ) {
        existing.title = track.title;
      }
    } else {
      bySong.set(ident.songId, {
        songId: ident.songId,
        title: track.title,
        variants: [track],
      });
    }
  }
  return Array.from(bySong.values());
}

function namesMatch(a: string, b: string): boolean {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  return na.length > 0 && na === nb;
}

function unitMatchesName(unit: SongDnaUnit, needle: string): boolean {
  return (
    namesMatch(unit.name, needle) ||
    unit.aliases.some((alias) => namesMatch(alias, needle))
  );
}

function memberMatchesName(member: CastMemberSummary, needle: string): boolean {
  return (
    namesMatch(member.name, needle) ||
    namesMatch(member.displayName, needle) ||
    member.aliases.some((alias) => namesMatch(alias, needle))
  );
}

function voiceActorMatchesName(
  member: CastMemberSummary,
  needle: string,
): boolean {
  if (!member.voiceActor) return false;
  return (
    namesMatch(member.voiceActor.name, needle) ||
    member.voiceActor.aliases.some((alias) => namesMatch(alias, needle))
  );
}

function trackCreditsUnit(track: Track, unit: SongDnaUnit): boolean {
  const candidates = [
    ...track.artists,
    ...(track.album_artist ? [track.album_artist] : []),
  ];
  return candidates.some((c) => unitMatchesName(unit, c));
}

function trackCreditsMember(track: Track, member: CastMemberSummary): boolean {
  const ident = buildTrackIdentity(track);
  if (ident.soloLabel && memberMatchesName(member, ident.soloLabel)) {
    return true;
  }
  return track.artists.some((a) => memberMatchesName(member, a));
}

function countTracksForUnit(
  tracks: readonly Track[],
  unit: SongDnaUnit,
): number {
  let count = 0;
  for (const track of tracks) {
    if (trackCreditsUnit(track, unit)) {
      count += 1;
    }
  }
  return count;
}

function countTracksForVoiceActor(
  tracks: readonly Track[],
  member: CastMemberSummary,
): number {
  if (!member.voiceActor) return 0;
  let count = 0;
  for (const track of tracks) {
    if (track.artists.some((a) => voiceActorMatchesName(member, a))) {
      count += 1;
    }
  }
  return count;
}

/**
 * Finds a playable local solo variant of `currentTrack` sung by `member`, if present.
 */
export function findSoloVersionForMember(
  currentTrack: Track | null | undefined,
  member: CastMemberSummary,
  allTracks: readonly Track[],
): Track | null {
  if (!currentTrack) return null;
  const targetSongId = buildTrackIdentity(currentTrack).songId;

  for (const candidate of allTracks) {
    const ident = buildTrackIdentity(candidate);
    if (ident.songId !== targetSongId) continue;
    if (ident.version !== 'solo') continue;
    if (trackCreditsMember(candidate, member)) {
      return candidate;
    }
  }
  return null;
}

export function buildSongDnaGraph(params: {
  focusArtist?: string | null;
  currentTrack?: Track | null;
  allTracks: readonly Track[];
  catalog: SongDnaCatalog;
}): SongDnaGraphModel {
  const { focusArtist, currentTrack, allTracks, catalog } = params;
  const focusNeedle =
    focusArtist?.trim() ||
    currentTrack?.artists[0] ||
    currentTrack?.album_artist ||
    '';

  const unitById = new Map(catalog.units.map((u) => [u.id, u]));
  const memberById = new Map(catalog.members.map((m) => [m.id, m]));

  const nodesMap = new Map<string, SongDnaNode>();
  const edgesMap = new Map<string, SongDnaEdge>();

  const addEdge = (edge: SongDnaEdge) => {
    const existing = edgesMap.get(edge.id);
    if (existing) {
      existing.highlighted = existing.highlighted || edge.highlighted;
      if (edge.style === 'solid') existing.style = 'solid';
    } else {
      edgesMap.set(edge.id, edge);
    }
  };

  // Resolve focused pack units/members (1-2 hop neighbourhood)
  const matchedUnits: SongDnaUnit[] = [];
  if (focusNeedle) {
    for (const u of catalog.units) {
      if (u.kind !== 'franchise' && unitMatchesName(u, focusNeedle)) {
        matchedUnits.push(u);
      }
    }
  }
  if (currentTrack) {
    for (const u of catalog.units) {
      if (
        u.kind !== 'franchise' &&
        trackCreditsUnit(currentTrack, u) &&
        !matchedUnits.some((m) => m.id === u.id)
      ) {
        matchedUnits.push(u);
      }
    }
  }

  let matchedMembers: CastMemberSummary[] = [];
  if (focusNeedle) {
    matchedMembers = catalog.members.filter((m) =>
      memberMatchesName(m, focusNeedle),
    );
  }

  // Expand 1-hop memberships between matched units and members
  const neighbourhoodUnits = new Map<string, SongDnaUnit>();
  const neighbourhoodMembers = new Map<string, CastMemberSummary>();

  for (const unit of matchedUnits) {
    neighbourhoodUnits.set(unit.id, unit);
    if (unit.parentId) {
      const parent = unitById.get(unit.parentId);
      if (parent && parent.kind !== 'franchise') {
        neighbourhoodUnits.set(parent.id, parent);
      }
    }
    // Include sub-units of matched group (1 hop)
    for (const child of catalog.units) {
      if (child.parentId === unit.id && child.kind === 'subunit') {
        neighbourhoodUnits.set(child.id, child);
      }
    }
  }

  for (const member of matchedMembers) {
    neighbourhoodMembers.set(member.id, member);
    for (const ms of catalog.memberships) {
      if (ms.memberId === member.id) {
        const unit = unitById.get(ms.unitId);
        if (unit && unit.kind !== 'franchise') {
          neighbourhoodUnits.set(unit.id, unit);
          if (unit.parentId) {
            const parent = unitById.get(unit.parentId);
            if (parent && parent.kind !== 'franchise') {
              neighbourhoodUnits.set(parent.id, parent);
            }
          }
        }
      }
    }
  }

  for (const unit of neighbourhoodUnits.values()) {
    for (const ms of catalog.memberships) {
      if (ms.unitId === unit.id) {
        const mem = memberById.get(ms.memberId);
        if (mem) {
          neighbourhoodMembers.set(mem.id, mem);
        }
      }
    }
  }

  // If currentTrack matches a pack work/version, ensure its unit (e.g. Printemps -> μ's) is included & highlighted
  let highlightedSubunitId: string | null = null;
  let highlightedGroupId: string | null = null;

  if (currentTrack) {
    const currentSongId = buildTrackIdentity(currentTrack).songId;
    const matchedWork = catalog.works.find(
      (w) =>
        normalizeText(w.title) === currentSongId ||
        w.aliases.some((a) => normalizeText(a) === currentSongId),
    );
    const workVersions = matchedWork
      ? catalog.versions.filter((v) => v.workId === matchedWork.id)
      : [];

    for (const unit of neighbourhoodUnits.values()) {
      const creditsCurrent =
        trackCreditsUnit(currentTrack, unit) ||
        workVersions.some((v) => v.unitId === unit.id);
      if (creditsCurrent) {
        if (unit.kind === 'subunit') {
          highlightedSubunitId = unit.id;
          if (unit.parentId && neighbourhoodUnits.has(unit.parentId)) {
            highlightedGroupId = unit.parentId;
          }
        } else if (unit.kind === 'group' && !highlightedGroupId) {
          highlightedGroupId = unit.id;
        }
      }
    }
  }

  const usedPack = neighbourhoodUnits.size > 0 || neighbourhoodMembers.size > 0;

  // Build unit nodes (groups + subunits)
  for (const unit of neighbourhoodUnits.values()) {
    const nodeId = `unit:${unit.id}`;
    const isSubunit = unit.kind === 'subunit';
    const parentUnit = unit.parentId ? unitById.get(unit.parentId) : undefined;
    const isHighlighted =
      unit.id === highlightedSubunitId || unit.id === highlightedGroupId;

    nodesMap.set(nodeId, {
      id: nodeId,
      kind: isSubunit ? 'subunit' : 'group',
      label: unit.name,
      subtitle:
        isSubunit && parentUnit && parentUnit.kind !== 'franchise'
          ? `${parentUnit.name} sub-unit`
          : `${countTracksForUnit(allTracks, unit)} tracks`,
      colorHex: unit.colorOnDark ?? unit.colorCanonical ?? undefined,
      franchiseId:
        parentUnit?.kind === 'franchise'
          ? parentUnit.id
          : (parentUnit?.parentId ?? undefined),
      trackCount: countTracksForUnit(allTracks, unit),
      highlighted: isHighlighted,
      layer: isSubunit ? 1 : 2,
      x: 0,
      y: 0,
      artistRoute: unit.name,
    });

    if (isSubunit && unit.parentId && neighbourhoodUnits.has(unit.parentId)) {
      addEdge({
        id: `edge:${nodeId}->unit:${unit.parentId}`,
        from: nodeId,
        to: `unit:${unit.parentId}`,
        style: 'solid',
        label: 'sub-unit of',
        highlighted:
          unit.id === highlightedSubunitId &&
          unit.parentId === highlightedGroupId,
      });
    }
  }

  // Franchise lineage dashed edges between sibling groups in the neighbourhood
  const groupUnits = Array.from(neighbourhoodUnits.values()).filter(
    (u) => u.kind === 'group',
  );
  for (let i = 0; i < groupUnits.length; i++) {
    for (let j = i + 1; j < groupUnits.length; j++) {
      const a = groupUnits[i];
      const b = groupUnits[j];
      if (a.parentId && a.parentId === b.parentId) {
        addEdge({
          id: `edge:franchise:${a.id}<->${b.id}`,
          from: `unit:${a.id}`,
          to: `unit:${b.id}`,
          style: 'dashed',
          label: a.parentId,
          highlighted: false,
        });
      }
    }
  }

  // Build member nodes (`Character (CV: Voice Actor)`) & conditional VA nodes
  const membersList = Array.from(neighbourhoodMembers.values());
  const vaToMembers = new Map<string, CastMemberSummary[]>();

  for (const member of membersList) {
    const nodeId = `member:${member.id}`;
    const cvSuffix = member.voiceActor
      ? ` (CV: ${member.voiceActor.name})`
      : '';
    nodesMap.set(nodeId, {
      id: nodeId,
      kind: 'member',
      label: `${member.name}${cvSuffix}`,
      subtitle: member.displayName,
      colorHex: member.colorOnDark || member.colorCanonical,
      franchiseId: member.franchiseId,
      trackCount: allTracks.filter((t) => trackCreditsMember(t, member)).length,
      highlighted: false,
      layer: 3,
      x: 0,
      y: 0,
      member,
      artistRoute: member.name,
    });

    if (member.voiceActor) {
      const vaKey = member.voiceActor.id;
      const list = vaToMembers.get(vaKey) ?? [];
      list.push(member);
      vaToMembers.set(vaKey, list);

      // Conditional Voice Actor node: ONLY materialize when >= 1 local tracks are credited directly to this VA
      const vaTrackCount = countTracksForVoiceActor(allTracks, member);
      if (vaTrackCount >= 1) {
        const vaNodeId = `va:${vaKey}`;
        if (!nodesMap.has(vaNodeId)) {
          nodesMap.set(vaNodeId, {
            id: vaNodeId,
            kind: 'voice_actor',
            label: member.voiceActor.name,
            subtitle: `${vaTrackCount} VA track${vaTrackCount === 1 ? '' : 's'}`,
            trackCount: vaTrackCount,
            highlighted: false,
            layer: 4,
            x: 0,
            y: 0,
            artistRoute: member.voiceActor.name,
          });
        }
        addEdge({
          id: `edge:${nodeId}->${vaNodeId}`,
          from: nodeId,
          to: vaNodeId,
          style: 'dashed',
          label: 'CV',
          highlighted: false,
        });
      }
    }
  }

  // Membership solid edges (unit -> member)
  for (const ms of catalog.memberships) {
    if (
      neighbourhoodUnits.has(ms.unitId) &&
      neighbourhoodMembers.has(ms.memberId)
    ) {
      addEdge({
        id: `edge:unit:${ms.unitId}->member:${ms.memberId}`,
        from: `unit:${ms.unitId}`,
        to: `member:${ms.memberId}`,
        style: 'solid',
        highlighted: false,
      });
    }
  }

  // Shared Voice Actor dashed edges between characters in neighbourhood
  for (const sharedMembers of vaToMembers.values()) {
    if (sharedMembers.length < 2) continue;
    const sorted = [...sharedMembers].sort((a, b) => a.id.localeCompare(b.id));
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        addEdge({
          id: `edge:va-shared:${sorted[i].id}<->${sorted[j].id}`,
          from: `member:${sorted[i].id}`,
          to: `member:${sorted[j].id}`,
          style: 'dashed',
          label: sorted[i].voiceActor?.name,
          highlighted: false,
        });
      }
    }
  }

  // Consolidate local songs in this neighbourhood into unified Song nodes
  const relevantTracks = allTracks.filter((track) => {
    if (
      currentTrack &&
      buildTrackIdentity(track).songId ===
        buildTrackIdentity(currentTrack).songId
    ) {
      return true;
    }
    if (
      focusNeedle &&
      (track.artists.some((a) => namesMatch(a, focusNeedle)) ||
        (track.album_artist && namesMatch(track.album_artist, focusNeedle)))
    ) {
      return true;
    }
    for (const unit of neighbourhoodUnits.values()) {
      if (trackCreditsUnit(track, unit)) return true;
    }
    for (const member of membersList) {
      if (trackCreditsMember(track, member)) return true;
    }
    return false;
  });

  const consolidatedSongs = consolidateSongsBySongId(relevantTracks);
  const currentSongId = currentTrack
    ? buildTrackIdentity(currentTrack).songId
    : null;

  // Limit song nodes shown cleanly to keep canvas legible (current song always first)
  consolidatedSongs.sort((a, b) => {
    if (a.songId === currentSongId) return -1;
    if (b.songId === currentSongId) return 1;
    return b.variants.length - a.variants.length;
  });

  for (const song of consolidatedSongs.slice(0, 8)) {
    const songNodeId = `song:${song.songId}`;
    const isCurrentSong = song.songId === currentSongId;
    nodesMap.set(songNodeId, {
      id: songNodeId,
      kind: 'song',
      label: song.title,
      subtitle:
        song.variants.length > 1
          ? `${song.variants.length} versions`
          : song.variants[0]?.album || 'Single',
      trackCount: song.variants.length,
      highlighted: isCurrentSong,
      layer: 0,
      x: 0,
      y: 0,
      variants: song.variants,
    });

    // Connect song to matching pack units and solo members
    for (const variant of song.variants) {
      const ident = buildTrackIdentity(variant);

      for (const unit of neighbourhoodUnits.values()) {
        if (trackCreditsUnit(variant, unit)) {
          const isPathEdge =
            isCurrentSong &&
            (unit.id === highlightedSubunitId ||
              (highlightedSubunitId == null && unit.id === highlightedGroupId));
          addEdge({
            id: `edge:${songNodeId}->unit:${unit.id}`,
            from: songNodeId,
            to: `unit:${unit.id}`,
            style: 'solid',
            highlighted: isPathEdge,
          });
        }
      }

      if (ident.version === 'solo') {
        for (const member of membersList) {
          if (trackCreditsMember(variant, member)) {
            addEdge({
              id: `edge:${songNodeId}->member:${member.id}`,
              from: songNodeId,
              to: `member:${member.id}`,
              style: 'solid',
              label: 'solo',
              highlighted: isCurrentSong,
            });
          }
        }
      }
    }
  }

  // Fallback when no Idol Pack matched: MusicBrainz cached DNA + library tracks
  let usedMusicBrainz = false;
  if (!usedPack && focusNeedle) {
    const focusTracks = allTracks.filter(
      (t) =>
        t.artists.some((a) => namesMatch(a, focusNeedle)) ||
        (t.album_artist && namesMatch(t.album_artist, focusNeedle)),
    );
    const groupNodeId = `group:${normalizeText(focusNeedle)}`;
    nodesMap.set(groupNodeId, {
      id: groupNodeId,
      kind: 'group',
      label: focusNeedle,
      subtitle: `${focusTracks.length} tracks`,
      trackCount: focusTracks.length,
      highlighted: Boolean(currentTrack),
      layer: 2,
      x: 0,
      y: 0,
      artistRoute: focusNeedle,
    });

    for (const song of consolidatedSongs.slice(0, 8)) {
      const songNodeId = `song:${song.songId}`;
      const isCurrentSong = song.songId === currentSongId;
      if (!nodesMap.has(songNodeId)) {
        nodesMap.set(songNodeId, {
          id: songNodeId,
          kind: 'song',
          label: song.title,
          subtitle:
            song.variants.length > 1
              ? `${song.variants.length} versions`
              : song.variants[0]?.album || 'Single',
          trackCount: song.variants.length,
          highlighted: isCurrentSong,
          layer: 0,
          x: 0,
          y: 0,
          variants: song.variants,
        });
      }
      addEdge({
        id: `edge:${songNodeId}->${groupNodeId}`,
        from: songNodeId,
        to: groupNodeId,
        style: 'solid',
        highlighted: isCurrentSong,
      });
    }

    const mbRecord = catalog.mbArtists.find(
      (mb) =>
        mb.normArtist === normalizeText(focusNeedle) ||
        namesMatch(mb.artistName, focusNeedle),
    );
    if (mbRecord && mbRecord.relations.length > 0) {
      usedMusicBrainz = true;
      for (const rel of mbRecord.relations.slice(0, 12)) {
        const targetId = `mb:${normalizeText(rel.targetName)}`;
        const isGroupRel =
          rel.relationType === 'subgroup' ||
          rel.targetType.toLowerCase() === 'group';
        nodesMap.set(targetId, {
          id: targetId,
          kind: isGroupRel ? 'subunit' : 'member',
          label: rel.targetName,
          subtitle: rel.relationType,
          trackCount: allTracks.filter((t) =>
            t.artists.some((a) => namesMatch(a, rel.targetName)),
          ).length,
          highlighted: false,
          layer: isGroupRel ? 1 : 3,
          x: 0,
          y: 0,
          artistRoute: rel.targetName,
        });
        addEdge({
          id: `edge:${groupNodeId}->${targetId}`,
          from: groupNodeId,
          to: targetId,
          style: rel.relationType === 'collaboration' ? 'dashed' : 'solid',
          label: rel.relationType,
          highlighted: false,
        });
      }
    }
  }

  // Deterministic fixed layered layout
  const layerBuckets = new Map<number, SongDnaNode[]>();
  for (const node of nodesMap.values()) {
    const bucket = layerBuckets.get(node.layer) ?? [];
    bucket.push(node);
    layerBuckets.set(node.layer, bucket);
  }

  const activeLayers = Array.from(layerBuckets.keys()).sort((a, b) => a - b);
  const NODE_WIDTH = 210;
  const NODE_HEIGHT = 64;
  const COL_GAP = 56;
  const ROW_GAP = 20;
  const PAD_X = 24;
  const PAD_Y = 24;

  let maxRows = 1;
  for (const layerIdx of activeLayers) {
    const bucket = layerBuckets.get(layerIdx) ?? [];
    bucket.sort((a, b) => {
      if (a.highlighted !== b.highlighted) return a.highlighted ? -1 : 1;
      return a.label.localeCompare(b.label);
    });
    maxRows = Math.max(maxRows, bucket.length);
  }

  const totalHeight = Math.max(
    260,
    PAD_Y * 2 + maxRows * NODE_HEIGHT + Math.max(0, maxRows - 1) * ROW_GAP,
  );
  const totalWidth = Math.max(
    520,
    PAD_X * 2 +
      activeLayers.length * NODE_WIDTH +
      Math.max(0, activeLayers.length - 1) * COL_GAP,
  );

  activeLayers.forEach((layerIdx, colIdx) => {
    const bucket = layerBuckets.get(layerIdx) ?? [];
    const bucketHeight =
      bucket.length * NODE_HEIGHT + Math.max(0, bucket.length - 1) * ROW_GAP;
    const startY = Math.max(PAD_Y, (totalHeight - bucketHeight) / 2);
    const x = PAD_X + colIdx * (NODE_WIDTH + COL_GAP);

    bucket.forEach((node, rowIdx) => {
      node.x = x;
      node.y = startY + rowIdx * (NODE_HEIGHT + ROW_GAP);
    });
  });

  return {
    nodes: Array.from(nodesMap.values()),
    edges: Array.from(edgesMap.values()),
    width: totalWidth,
    height: totalHeight,
    focusLabel: focusNeedle || 'Song DNA',
    usedPack,
    usedMusicBrainz,
  };
}
