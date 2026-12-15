import { vi } from 'vite-plus/test';

import type {
  LyricsCacheStats,
  LyricsCandidate,
  MetadataRomajiEnrichResult,
  ResolvedLyrics,
  RomajiResult,
  TranslationResult,
} from '../../generated/typings';

const LyricsBridge = {
  resolveLyrics: vi.fn(async (): Promise<ResolvedLyrics | null> => null),
  searchCandidates: vi.fn(async (): Promise<LyricsCandidate[]> => []),
  saveUserLyrics: vi.fn(
    async (_trackID: string, text: string): Promise<ResolvedLyrics> => ({
      source: 'user',
      provider: 'user',
      format: 'plain',
      text,
      synced: false,
      contentHash: '0000000000000000',
      isUserEdited: true,
      fromCache: true,
    }),
  ),
  getRomaji: vi.fn(async (): Promise<RomajiResult | null> => null),
  saveUserRomaji: vi.fn(
    async (contentHash: string, lines: string[]): Promise<RomajiResult> => ({
      contentHash,
      romaniserVersion: 'v2-jp-delimited',
      lines,
      isUserEdited: true,
      fromCache: true,
    }),
  ),
  getTranslation: vi.fn(async (): Promise<TranslationResult | null> => null),
  getCacheStats: vi.fn(
    async (): Promise<LyricsCacheStats> => ({
      lyricsCount: 0,
      romajiCount: 0,
      translationCount: 0,
      overridesCount: 0,
      totalBytes: 0,
    }),
  ),
  clearCache: vi.fn(async () => undefined),
  getDisabledProviders: vi.fn(async (): Promise<string[]> => []),
  resetDisabledProviders: vi.fn(async () => undefined),
  enrichMetadataRomaji: vi.fn(
    async (): Promise<MetadataRomajiEnrichResult> => ({
      tracksUpdated: 0,
      uniqueResolved: 0,
      remainingPending: 0,
    }),
  ),
};

export default LyricsBridge;
