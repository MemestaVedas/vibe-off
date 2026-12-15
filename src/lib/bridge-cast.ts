import { invoke } from '@tauri-apps/api/core';

import type {
  CastPackSummary,
  ConnectionGraphData,
  MusicBrainzArtistDna,
  PackImportSummary,
  ResolvedTrackCast,
  SongDnaCatalog,
  UnitFontProfile,
} from '../generated/typings';

const castBridge = {
  async importPack(
    packJson: string,
    packPriority?: number,
  ): Promise<PackImportSummary> {
    return invoke<PackImportSummary>('plugin:cast|import_pack', {
      packJson,
      packPriority: packPriority ?? null,
    });
  },

  async listPacks(): Promise<CastPackSummary[]> {
    return invoke<CastPackSummary[]>('plugin:cast|list_packs');
  },

  async resolveTrack(trackID: string): Promise<ResolvedTrackCast> {
    return invoke<ResolvedTrackCast>('plugin:cast|resolve_track', {
      trackId: trackID,
    });
  },

  async saveOverride(
    trackID: string,
    userCastJson: string,
  ): Promise<ResolvedTrackCast> {
    return invoke<ResolvedTrackCast>('plugin:cast|save_override', {
      trackId: trackID,
      userCastJson,
    });
  },

  async resetOverride(trackID: string): Promise<ResolvedTrackCast> {
    return invoke<ResolvedTrackCast>('plugin:cast|reset_override', {
      trackId: trackID,
    });
  },

  async setOffset(
    trackID: string,
    offsetMs: number,
  ): Promise<ResolvedTrackCast> {
    return invoke<ResolvedTrackCast>('plugin:cast|set_offset', {
      trackId: trackID,
      offsetMs,
    });
  },

  async getGraph(): Promise<ConnectionGraphData> {
    return invoke<ConnectionGraphData>('plugin:cast|get_graph');
  },

  async listUnitFontProfiles(): Promise<UnitFontProfile[]> {
    return invoke<UnitFontProfile[]>('plugin:cast|list_unit_font_profiles');
  },

  async deletePack(packID: string): Promise<void> {
    return invoke('plugin:cast|delete_pack', { packId: packID });
  },

  async getSongDnaCatalog(): Promise<SongDnaCatalog> {
    return invoke<SongDnaCatalog>('plugin:cast|get_song_dna_catalog');
  },

  async resolveMusicbrainzArtist(
    artistName: string,
    allowNetwork = true,
  ): Promise<MusicBrainzArtistDna | null> {
    return invoke<MusicBrainzArtistDna | null>(
      'plugin:cast|resolve_musicbrainz_artist',
      {
        artistName,
        allowNetwork,
      },
    );
  },
};

export default castBridge;
