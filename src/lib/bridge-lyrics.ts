import { invoke } from '@tauri-apps/api/core';

import type {
  LyricsCacheStats,
  LyricsCandidate,
  MetadataRomajiEnrichResult,
  ResolvedLyrics,
  RomajiResult,
  TranslationResult,
} from '../generated/typings';

const LyricsBridge = {
  async resolveLyrics(
    trackID: string,
    allowNetwork = true,
  ): Promise<ResolvedLyrics | null> {
    return invoke<ResolvedLyrics | null>('plugin:lyrics|resolve_lyrics', {
      trackId: trackID,
      allowNetwork,
    });
  },

  async searchCandidates(params: {
    title: string;
    artist: string;
    album?: string;
    durationSecs?: number;
  }): Promise<LyricsCandidate[]> {
    return invoke<LyricsCandidate[]>('plugin:lyrics|search_lyrics_candidates', {
      title: params.title,
      artist: params.artist,
      album: params.album ?? null,
      durationSecs: params.durationSecs ?? null,
    });
  },

  async saveUserLyrics(trackID: string, text: string): Promise<ResolvedLyrics> {
    return invoke<ResolvedLyrics>('plugin:lyrics|save_user_lyrics', {
      trackId: trackID,
      text,
    });
  },

  async getRomaji(
    contentHash: string,
    lines: string[],
    allowNetwork = true,
  ): Promise<RomajiResult | null> {
    return invoke<RomajiResult | null>('plugin:lyrics|get_romaji', {
      contentHash,
      lines,
      allowNetwork,
    });
  },

  async saveUserRomaji(
    contentHash: string,
    lines: string[],
  ): Promise<RomajiResult> {
    return invoke<RomajiResult>('plugin:lyrics|save_user_romaji', {
      contentHash,
      lines,
    });
  },

  async getTranslation(
    contentHash: string,
    originalLines: string[],
    targetLang?: string,
    allowNetwork = true,
  ): Promise<TranslationResult | null> {
    return invoke<TranslationResult | null>('plugin:lyrics|get_translation', {
      contentHash,
      originalLines,
      targetLang: targetLang ?? null,
      allowNetwork,
    });
  },

  async getCacheStats(): Promise<LyricsCacheStats> {
    return invoke<LyricsCacheStats>('plugin:lyrics|get_lyrics_cache_stats');
  },

  async clearCache(): Promise<void> {
    return invoke('plugin:lyrics|clear_lyrics_cache');
  },

  async getDisabledProviders(): Promise<string[]> {
    return invoke<string[]>('plugin:lyrics|get_disabled_providers');
  },

  async resetDisabledProviders(): Promise<void> {
    return invoke('plugin:lyrics|reset_disabled_providers');
  },

  async enrichMetadataRomaji(
    allowNetwork = true,
    maxUnique?: number,
  ): Promise<MetadataRomajiEnrichResult> {
    return invoke<MetadataRomajiEnrichResult>(
      'plugin:lyrics|enrich_metadata_romaji',
      {
        allowNetwork,
        maxUnique: maxUnique ?? null,
      },
    );
  },
};

export default LyricsBridge;
