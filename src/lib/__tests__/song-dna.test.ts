import { describe, expect, test } from 'vite-plus/test';

import type {
  CastMemberSummary,
  SongDnaCatalog,
  Track,
} from '../../generated/typings';
import {
  buildSongDnaGraph,
  consolidateSongsBySongId,
  findSoloVersionForMember,
} from '../song-dna';

function makeTrack(overrides: Partial<Track>): Track {
  return {
    id: 't-1',
    path: 'C:/Music/t-1.flac',
    title: 'Snow halation',
    album: 'Snow halation',
    album_artist: "μ's",
    artists: ["μ's"],
    genres: ['Anime'],
    year: 2010,
    duration: 259,
    track_no: 1,
    track_of: 2,
    disk_no: 1,
    disk_of: 1,
    is_compilation: false,
    sample_rate: 48000,
    bit_depth: 24,
    bitrate: null,
    format_label: 'FLAC',
    is_lossless: true,
    is_hires: true,
    isrc: null,
    lyrics: null,
    title_romaji: '',
    album_romaji: '',
    album_artist_romaji: '',
    artists_romaji: [],
    ...overrides,
  };
}

function makeMember(
  id: string,
  name: string,
  displayName: string,
  vaId: string,
  vaName: string,
  franchiseId = 'love-live',
): CastMemberSummary {
  return {
    id,
    franchiseId,
    mbid: null,
    name,
    displayName,
    aliases: [],
    voiceActor: {
      id: vaId,
      mbid: null,
      name: vaName,
      aliases: [],
    },
    colorCanonical: '#FFA500',
    colorOnDark: '#FFB84D',
    colorOnLight: '#995500',
  };
}

const SAMPLE_CATALOG: SongDnaCatalog = {
  units: [
    {
      id: 'love-live',
      kind: 'franchise',
      parentId: null,
      name: 'love-live',
      aliases: [],
      colorCanonical: null,
      colorOnDark: null,
      colorOnLight: null,
    },
    {
      id: 'll-muse',
      kind: 'group',
      parentId: 'love-live',
      name: "μ's",
      aliases: ['Muse'],
      colorCanonical: '#E4007F',
      colorOnDark: '#FF66B2',
      colorOnLight: '#B30062',
    },
    {
      id: 'll-printemps',
      kind: 'subunit',
      parentId: 'll-muse',
      name: 'Printemps',
      aliases: [],
      colorCanonical: '#FF9EBE',
      colorOnDark: '#FFB8D0',
      colorOnLight: '#A8325B',
    },
    {
      id: 'k-on',
      kind: 'franchise',
      parentId: null,
      name: 'k-on',
      aliases: [],
      colorCanonical: null,
      colorOnDark: null,
      colorOnLight: null,
    },
    {
      id: 'kon-htt',
      kind: 'group',
      parentId: 'k-on',
      name: 'Ho-kago Tea Time',
      aliases: ['放課後ティータイム', 'HTT'],
      colorCanonical: '#F97316',
      colorOnDark: '#FB923C',
      colorOnLight: '#9A3412',
    },
  ],
  members: [
    makeMember(
      'll-honoka',
      'Kousaka Honoka',
      'Honoka',
      'va-emitsun',
      'Nitta Emi',
    ),
    makeMember('ll-nico', 'Yazawa Nico', 'Nico', 'va-soramaru', 'Tokui Sora'),
    makeMember(
      'll-hanayo',
      'Koizumi Hanayo',
      'Hanayo',
      'va-shikaco',
      'Kubo Yurika',
    ),
    makeMember('alt-char', 'Sample Twin', 'Twin', 'va-soramaru', 'Tokui Sora'),
    makeMember(
      'kon-yui',
      'Hirasawa Yui',
      'Yui',
      'va-toyosaki',
      'Toyosaki Aki',
      'k-on',
    ),
  ],
  memberships: [
    {
      unitId: 'll-muse',
      memberId: 'll-honoka',
      joined: '2010-06-30',
      left: null,
    },
    {
      unitId: 'll-muse',
      memberId: 'll-nico',
      joined: '2010-06-30',
      left: null,
    },
    {
      unitId: 'll-muse',
      memberId: 'll-hanayo',
      joined: '2010-06-30',
      left: null,
    },
    {
      unitId: 'll-printemps',
      memberId: 'll-honoka',
      joined: '2011-05-25',
      left: null,
    },
    {
      unitId: 'll-printemps',
      memberId: 'll-hanayo',
      joined: '2011-05-25',
      left: null,
    },
    {
      unitId: 'll-printemps',
      memberId: 'alt-char',
      joined: '2011-05-25',
      left: null,
    },
    {
      unitId: 'kon-htt',
      memberId: 'kon-yui',
      joined: '2009-04-03',
      left: null,
    },
  ],
  works: [
    {
      id: 'll-snow-halation',
      franchiseId: 'love-live',
      title: 'Snow halation',
      aliases: [],
      originalVersionId: 'll-snow-halation--orig',
    },
  ],
  versions: [
    {
      id: 'll-snow-halation--orig',
      workId: 'll-snow-halation',
      kind: 'original',
      unitId: 'll-printemps',
      creditKind: 'subunit',
      memberIds: ['ll-honoka', 'll-hanayo'],
    },
  ],
  mbArtists: [
    {
      normArtist: 'claris',
      mbid: 'mb-claris',
      artistName: 'ClariS',
      relations: [
        {
          relationType: 'member of band',
          direction: 'backward',
          targetName: 'Clara',
          targetMbid: null,
          targetType: 'Person',
        },
      ],
      fetchedAt: 1000,
    },
  ],
};

describe('song-dna', () => {
  test('consolidates cross-album duplicates and solo variants under one Song node', () => {
    const tSingle = makeTrack({
      id: '1',
      title: 'Snow halation',
      album: 'Snow halation Single',
    });
    const tBestOf = makeTrack({
      id: '2',
      title: 'Snow halation',
      album: "μ's Best Album Best Live!",
    });
    const tSolo = makeTrack({
      id: '3',
      title: 'Snow halation (Honoka Solo)',
      album: 'Memorial Solo',
    });

    const consolidated = consolidateSongsBySongId([tSingle, tBestOf, tSolo]);
    expect(consolidated).toHaveLength(1);
    expect(consolidated[0].variants).toHaveLength(3);

    const graph = buildSongDnaGraph({
      focusArtist: "μ's",
      currentTrack: tSingle,
      allTracks: [tSingle, tBestOf, tSolo],
      catalog: SAMPLE_CATALOG,
    });

    const songNodes = graph.nodes.filter((n) => n.kind === 'song');
    expect(songNodes).toHaveLength(1);
    expect(songNodes[0].variants).toHaveLength(3);

    // Solo variant links directly to member node
    expect(
      graph.edges.some(
        (e) =>
          e.from === 'song:snow halation' &&
          e.to === 'member:ll-honoka' &&
          e.label === 'solo',
      ),
    ).toBe(true);
  });

  test('highlights active path (Song -> Sub-unit -> Group) and omits Voice Actor node when 0 VA tracks exist', () => {
    const tSnow = makeTrack({
      id: '1',
      title: 'Snow halation',
      artists: ['Printemps'],
      album_artist: 'Printemps',
    });

    const graph = buildSongDnaGraph({
      focusArtist: 'Printemps',
      currentTrack: tSnow,
      allTracks: [tSnow],
      catalog: SAMPLE_CATALOG,
    });

    const nicoNode = graph.nodes.find((n) => n.id === 'member:ll-nico');
    expect(nicoNode?.label).toBe('Yazawa Nico (CV: Tokui Sora)');

    // No VA standalone tracks -> zero voice_actor nodes!
    expect(graph.nodes.some((n) => n.kind === 'voice_actor')).toBe(false);

    // Shared CV dashed edge between Yazawa Nico and Sample Twin
    expect(
      graph.edges.some(
        (e) =>
          e.style === 'dashed' &&
          ((e.from === 'member:ll-nico' && e.to === 'member:alt-char') ||
            (e.from === 'member:alt-char' && e.to === 'member:ll-nico')),
      ),
    ).toBe(true);

    // Active path highlight: Printemps and μ's highlighted
    expect(
      graph.nodes.find((n) => n.id === 'unit:ll-printemps')?.highlighted,
    ).toBe(true);
    expect(graph.nodes.find((n) => n.id === 'unit:ll-muse')?.highlighted).toBe(
      true,
    );
  });

  test('materializes Voice Actor node only when >= 1 local tracks credit that VA', () => {
    const tSnow = makeTrack({ id: '1', title: 'Snow halation' });
    const tVaSingle = makeTrack({
      id: 'va-1',
      title: 'Soramaru Solo Song',
      artists: ['Tokui Sora'],
      album_artist: 'Tokui Sora',
    });

    const graph = buildSongDnaGraph({
      focusArtist: "μ's",
      currentTrack: tSnow,
      allTracks: [tSnow, tVaSingle],
      catalog: SAMPLE_CATALOG,
    });

    const vaNode = graph.nodes.find((n) => n.kind === 'voice_actor');
    expect(vaNode).toBeDefined();
    expect(vaNode?.label).toBe('Tokui Sora');
    expect(vaNode?.trackCount).toBe(1);
  });

  test('keeps Ho-kago Tea Time strictly in k-on franchise and finds solo version on member hover', () => {
    const tFuwa = makeTrack({
      id: 'k1',
      title: 'Fuwa Fuwa Time',
      artists: ['Ho-kago Tea Time'],
      album_artist: 'Ho-kago Tea Time',
    });
    const konGraph = buildSongDnaGraph({
      focusArtist: 'Ho-kago Tea Time',
      currentTrack: tFuwa,
      allTracks: [tFuwa],
      catalog: SAMPLE_CATALOG,
    });
    const httNode = konGraph.nodes.find((n) => n.id === 'unit:kon-htt');
    expect(httNode?.franchiseId).toBe('k-on');

    const tSnow = makeTrack({ id: '1', title: 'Snow halation' });
    const tHonokaSolo = makeTrack({
      id: '2',
      title: 'Snow halation (Honoka Solo)',
    });
    const soloMatch = findSoloVersionForMember(
      tSnow,
      SAMPLE_CATALOG.members[0],
      [tSnow, tHonokaSolo],
    );
    expect(soloMatch?.id).toBe('2');
  });

  test('falls back cleanly to MusicBrainz cached DNA and library tracks when no pack is installed', () => {
    const emptyPackCatalog: SongDnaCatalog = {
      units: [],
      members: [],
      memberships: [],
      works: [],
      versions: [],
      mbArtists: SAMPLE_CATALOG.mbArtists,
    };
    const tClaris = makeTrack({
      id: 'c1',
      title: 'Connect',
      artists: ['ClariS'],
      album_artist: 'ClariS',
    });

    const graph = buildSongDnaGraph({
      focusArtist: 'ClariS',
      currentTrack: tClaris,
      allTracks: [tClaris],
      catalog: emptyPackCatalog,
    });

    expect(graph.usedPack).toBe(false);
    expect(graph.usedMusicBrainz).toBe(true);
    expect(graph.nodes.some((n) => n.label === 'ClariS')).toBe(true);
    expect(graph.nodes.some((n) => n.label === 'Clara')).toBe(true);
    expect(graph.nodes.some((n) => n.label === 'Connect')).toBe(true);
  });
});
