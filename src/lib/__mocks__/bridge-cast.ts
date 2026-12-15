import { vi } from 'vite-plus/test';

import type {
  CastPackSummary,
  ConnectionGraphData,
  MusicBrainzArtistDna,
  PackImportSummary,
  ResolvedTrackCast,
  SongDnaCatalog,
  UnitFontProfile,
} from '../../generated/typings';

const defaultResolvedTrack = (trackID: string): ResolvedTrackCast => ({
  trackId: trackID,
  versionId: null,
  workId: null,
  workTitle: null,
  unit: null,
  matchTier: null,
  streamIdentity: null,
  offsetMs: 0,
  members: [],
  packCastJson: null,
  userCastJson: null,
  effectiveCastJson: null,
  hasConflict: false,
  packCrc32: null,
  basePackCrc32: null,
});

const defaultImportSummary: PackImportSummary = {
  pack: {
    packId: 'mock-pack',
    schemaVersion: 1,
    name: 'Mock Pack',
    version: '1.0.0',
    franchiseId: null,
    attribution: [],
    packPriority: 100,
    importedAt: '0',
    memberCount: 0,
    unitCount: 0,
    workCount: 0,
  },
  warnings: [],
};

const defaultGraph: ConnectionGraphData = {
  nodes: [],
  edges: [],
};

const defaultSongDnaCatalog: SongDnaCatalog = {
  units: [],
  members: [],
  memberships: [],
  works: [],
  versions: [],
  mbArtists: [],
};

const castBridge = {
  importPack: vi.fn(
    async (): Promise<PackImportSummary> => defaultImportSummary,
  ),
  listPacks: vi.fn(async (): Promise<CastPackSummary[]> => []),
  resolveTrack: vi.fn(
    async (trackID: string): Promise<ResolvedTrackCast> =>
      defaultResolvedTrack(trackID),
  ),
  saveOverride: vi.fn(
    async (trackID: string): Promise<ResolvedTrackCast> =>
      defaultResolvedTrack(trackID),
  ),
  resetOverride: vi.fn(
    async (trackID: string): Promise<ResolvedTrackCast> =>
      defaultResolvedTrack(trackID),
  ),
  setOffset: vi.fn(
    async (trackID: string): Promise<ResolvedTrackCast> =>
      defaultResolvedTrack(trackID),
  ),
  getGraph: vi.fn(async (): Promise<ConnectionGraphData> => defaultGraph),
  listUnitFontProfiles: vi.fn(async (): Promise<UnitFontProfile[]> => []),
  deletePack: vi.fn(async () => undefined),
  getSongDnaCatalog: vi.fn(
    async (): Promise<SongDnaCatalog> => defaultSongDnaCatalog,
  ),
  resolveMusicbrainzArtist: vi.fn(
    async (): Promise<MusicBrainzArtistDna | null> => null,
  ),
};

export default castBridge;
