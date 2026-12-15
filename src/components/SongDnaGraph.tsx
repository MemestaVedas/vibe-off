import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';

import aqoursStarterPack from '../../packs/aqours-starter.pack.json';
import bandoriStarterPack from '../../packs/bandori-starter.pack.json';
import konStarterPack from '../../packs/kon-starter.pack.json';
import liellaStarterPack from '../../packs/liella-starter.pack.json';
import museStarterPack from '../../packs/muse-starter.pack.json';
import type {
  CastMemberSummary,
  SongDnaCatalog,
  Track,
} from '../generated/typings';
import { parseDuration } from '../hooks/useFormattedDuration';
import CastBridge from '../lib/bridge-cast';
import player from '../lib/player';
import { castPacksQuery, configQuery } from '../lib/queries';
import {
  buildSongDnaGraph,
  findSoloVersionForMember,
  type SongDnaNode,
} from '../lib/song-dna';
import toastManager from '../lib/toast-manager';
import { classifyTrackVersion } from '../lib/track-identity';
import { getContrastTextColor } from '../lib/vocal-stage';

const NODE_WIDTH = 210;
const NODE_HEIGHT = 64;

const EMPTY_CATALOG: SongDnaCatalog = {
  units: [],
  members: [],
  memberships: [],
  works: [],
  versions: [],
  mbArtists: [],
};

const STARTER_PACKS = [
  museStarterPack,
  aqoursStarterPack,
  liellaStarterPack,
  bandoriStarterPack,
  konStarterPack,
];

type Props = {
  focusArtist?: string | null;
  currentTrack?: Track | null;
  allTracks: Track[];
};

export default function SongDnaGraph({
  focusArtist,
  currentTrack,
  allTracks,
}: Props) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: config } = useQuery(configQuery);
  const { data: installedPacks = [] } = useQuery(castPacksQuery);

  const { data: catalog = EMPTY_CATALOG } = useQuery({
    queryKey: ['song_dna_catalog'],
    queryFn: () => CastBridge.getSongDnaCatalog(),
    staleTime: 30_000,
  });

  const [selectedSongNode, setSelectedSongNode] = useState<SongDnaNode | null>(
    null,
  );
  const [selectedMember, setSelectedMember] =
    useState<CastMemberSummary | null>(null);
  const [hoveredMemberId, setHoveredMemberId] = useState<string | null>(null);
  const [busyPack, setBusyPack] = useState(false);
  const mbQueriedRef = useRef<Set<string>>(new Set());

  const graph = useMemo(
    () =>
      buildSongDnaGraph({
        focusArtist,
        currentTrack,
        allTracks,
        catalog,
      }),
    [focusArtist, currentTrack, allTracks, catalog],
  );

  // Automatic cached MusicBrainz fallback when artist isn't in installed Idol Packs
  useEffect(() => {
    const artist = focusArtist?.trim();
    if (
      !artist ||
      graph.usedPack ||
      graph.usedMusicBrainz ||
      !(config?.song_dna_musicbrainz_enabled ?? true)
    ) {
      return;
    }
    const key = artist.toLowerCase();
    if (mbQueriedRef.current.has(key)) return;
    mbQueriedRef.current.add(key);

    void CastBridge.resolveMusicbrainzArtist(artist, true)
      .then((res) => {
        if (res != null) {
          void queryClient.invalidateQueries({
            queryKey: ['song_dna_catalog'],
          });
        }
      })
      .catch(() => {});
  }, [
    focusArtist,
    graph.usedPack,
    graph.usedMusicBrainz,
    config?.song_dna_musicbrainz_enabled,
    queryClient,
  ]);

  const handleLoadStarterPacks = async () => {
    setBusyPack(true);
    try {
      for (const pack of STARTER_PACKS) {
        await CastBridge.importPack(JSON.stringify(pack), 100);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['cast_packs'] }),
        queryClient.invalidateQueries({ queryKey: ['song_dna_catalog'] }),
        queryClient.invalidateQueries({ queryKey: ['resolved_track_cast'] }),
      ]);
      toastManager.add({
        title: t`Loaded Love Live!, BanG Dream!, and K-On! starter packs`,
        type: 'success',
      });
    } finally {
      setBusyPack(false);
    }
  };

  const handleRemovePack = async (packId: string, name: string) => {
    setBusyPack(true);
    try {
      await CastBridge.deletePack(packId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['cast_packs'] }),
        queryClient.invalidateQueries({ queryKey: ['song_dna_catalog'] }),
        queryClient.invalidateQueries({ queryKey: ['resolved_track_cast'] }),
      ]);
      toastManager.add({
        title: t`Removed ${name}`,
        type: 'success',
      });
    } finally {
      setBusyPack(false);
    }
  };

  const nodeById = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes],
  );

  const memberDetailTracks = useMemo(() => {
    if (!selectedMember) return [];
    const needles = [
      selectedMember.name.toLowerCase(),
      selectedMember.displayName.toLowerCase(),
      ...selectedMember.aliases.map((a) => a.toLowerCase()),
    ];
    return allTracks.filter((tr) => {
      const titleLower = tr.title.toLowerCase();
      return (
        tr.artists.some((a) => needles.includes(a.toLowerCase())) ||
        needles.some((n) => titleLower.includes(n))
      );
    });
  }, [selectedMember, allTracks]);

  const handleNodeClick = (node: SongDnaNode) => {
    if (node.kind === 'song') {
      setSelectedMember(null);
      setSelectedSongNode((prev) => (prev?.id === node.id ? null : node));
      return;
    }
    if (node.kind === 'member' && node.member) {
      setSelectedSongNode(null);
      setSelectedMember(node.member);
      return;
    }
    if (node.artistRoute) {
      const hasArtist = allTracks.some(
        (tr) =>
          tr.artists.some(
            (a) => a.toLowerCase() === node.artistRoute?.toLowerCase(),
          ) ||
          tr.album_artist?.toLowerCase() === node.artistRoute?.toLowerCase(),
      );
      if (hasArtist) {
        void navigate({
          to: '/artists/$artistID',
          params: { artistID: node.artistRoute },
        });
      }
    }
  };

  return (
    <section aria-label={t`Song DNA`} {...stylex.props(styles.wrapper)}>
      <div {...stylex.props(styles.header)}>
        <div {...stylex.props(styles.headerTitleGroup)}>
          <h2 {...stylex.props(styles.heading)}>{t`Song DNA`}</h2>
          <span {...stylex.props(styles.sourceBadge)}>
            {graph.usedPack
              ? t`Idol Pack`
              : graph.usedMusicBrainz
                ? t`MusicBrainz (cached)`
                : t`Library metadata`}
          </span>
        </div>

        <div {...stylex.props(styles.packToolbar)}>
          <button
            type="button"
            disabled={busyPack}
            onClick={() => {
              void handleLoadStarterPacks();
            }}
            {...stylex.props(styles.pillBtn)}
          >
            {installedPacks.length === 0
              ? t`Load Starter Packs`
              : t`Refresh Starter Packs`}
          </button>
          {installedPacks.map((pack) => (
            <span key={pack.packId} {...stylex.props(styles.packChip)}>
              <span>{pack.name.replace(/ Starter Pack$/i, '')}</span>
              <button
                type="button"
                disabled={busyPack}
                aria-label={t`Remove ${pack.name}`}
                title={t`Remove pack`}
                onClick={() => {
                  void handleRemovePack(pack.packId, pack.name);
                }}
                {...stylex.props(styles.packRemoveBtn)}
              >
                &times;
              </button>
            </span>
          ))}
        </div>
      </div>

      {graph.nodes.length === 0 ? (
        <p {...stylex.props(styles.emptyHint)}>
          {t`Play a track or select an artist to inspect Song DNA connections.`}
        </p>
      ) : (
        <div {...stylex.props(styles.canvasScroll)}>
          <div
            style={{
              width: `${graph.width}px`,
              height: `${graph.height}px`,
            }}
            {...stylex.props(styles.canvasInner)}
          >
            <svg
              width={graph.width}
              height={graph.height}
              aria-hidden="true"
              {...stylex.props(styles.svgLayer)}
            >
              {graph.edges.map((edge) => {
                const fromNode = nodeById.get(edge.from);
                const toNode = nodeById.get(edge.to);
                if (!fromNode || !toNode) return null;

                const x1 = fromNode.x + NODE_WIDTH;
                const y1 = fromNode.y + NODE_HEIGHT / 2;
                const x2 = toNode.x;
                const y2 = toNode.y + NODE_HEIGHT / 2;
                const midX = (x1 + x2) / 2;
                const d =
                  fromNode.layer === toNode.layer
                    ? `M ${fromNode.x + NODE_WIDTH / 2} ${fromNode.y + NODE_HEIGHT} Q ${fromNode.x + NODE_WIDTH + 24} ${(y1 + y2) / 2} ${toNode.x + NODE_WIDTH / 2} ${toNode.y}`
                    : `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;

                return (
                  <path
                    key={edge.id}
                    d={d}
                    fill="none"
                    stroke={
                      edge.highlighted
                        ? 'var(--md-sys-color-primary)'
                        : 'var(--md-sys-color-outline)'
                    }
                    strokeWidth={edge.highlighted ? 2.8 : 1.5}
                    strokeOpacity={edge.highlighted ? 1 : 0.45}
                    strokeDasharray={
                      edge.style === 'dashed' ? '5 4' : undefined
                    }
                  />
                );
              })}
            </svg>

            {graph.nodes.map((node) => {
              const soloPlayable =
                node.kind === 'member' && node.member
                  ? findSoloVersionForMember(
                      currentTrack,
                      node.member,
                      allTracks,
                    )
                  : null;
              const isHovered = hoveredMemberId === node.id;
              const badgeColor = node.colorHex;
              const badgeFg = badgeColor
                ? getContrastTextColor(badgeColor)
                : undefined;

              return (
                <div
                  key={node.id}
                  style={{
                    left: `${node.x}px`,
                    top: `${node.y}px`,
                    width: `${NODE_WIDTH}px`,
                    height: `${NODE_HEIGHT}px`,
                  }}
                  onMouseEnter={() => setHoveredMemberId(node.id)}
                  onMouseLeave={() =>
                    setHoveredMemberId((prev) =>
                      prev === node.id ? null : prev,
                    )
                  }
                  {...stylex.props(styles.nodeAnchor)}
                >
                  <button
                    type="button"
                    onClick={() => handleNodeClick(node)}
                    {...stylex.props(
                      styles.nodeCard,
                      node.highlighted && styles.nodeCardHighlighted,
                    )}
                  >
                    <div {...stylex.props(styles.nodeTop)}>
                      <span
                        style={
                          badgeColor
                            ? { backgroundColor: badgeColor, color: badgeFg }
                            : undefined
                        }
                        {...stylex.props(styles.nodeKindPill)}
                      >
                        {node.kind === 'voice_actor'
                          ? 'CV'
                          : node.kind.toUpperCase()}
                      </span>
                      {soloPlayable && (
                        <span {...stylex.props(styles.soloHintTag)}>
                          {t`Solo ready`}
                        </span>
                      )}
                    </div>
                    <div {...stylex.props(styles.nodeLabel)} title={node.label}>
                      {node.label}
                    </div>
                    {node.subtitle && (
                      <div
                        {...stylex.props(styles.nodeSubtitle)}
                        title={node.subtitle}
                      >
                        {node.subtitle}
                      </div>
                    )}
                  </button>

                  {soloPlayable && isHovered && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void player.start([soloPlayable], soloPlayable.id, {
                          type: 'library',
                        });
                      }}
                      {...stylex.props(styles.soloHoverBtn)}
                    >
                      ▶ {t`Play solo: ${soloPlayable.title}`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {selectedSongNode?.variants && (
        <div {...stylex.props(styles.detailCard)}>
          <div {...stylex.props(styles.detailHeader)}>
            <strong>
              {selectedSongNode.label} ·{' '}
              {t`${selectedSongNode.variants.length} local release(s)`}
            </strong>
            <button
              type="button"
              onClick={() => setSelectedSongNode(null)}
              {...stylex.props(styles.pillBtn)}
            >
              {t`Close`}
            </button>
          </div>
          <div {...stylex.props(styles.variantList)}>
            {selectedSongNode.variants.map((variant) => {
              const ver = classifyTrackVersion(variant.title);
              return (
                <button
                  key={variant.id}
                  type="button"
                  onClick={() =>
                    void player.start([variant], variant.id, {
                      type: 'library',
                    })
                  }
                  {...stylex.props(styles.variantRow)}
                >
                  <div {...stylex.props(styles.variantInfo)}>
                    <span {...stylex.props(styles.variantTitle)}>
                      {variant.title}
                    </span>
                    <span {...stylex.props(styles.variantMeta)}>
                      {variant.album} · {ver.version}
                      {ver.soloLabel ? ` (${ver.soloLabel})` : ''} ·{' '}
                      {parseDuration(variant.duration)}
                    </span>
                  </div>
                  <span {...stylex.props(styles.pillBtn)}>{t`Play`}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {selectedMember && (
        <div {...stylex.props(styles.detailCard)}>
          <div {...stylex.props(styles.detailHeader)}>
            <div>
              <strong>{selectedMember.name}</strong>
              {selectedMember.voiceActor && (
                <span {...stylex.props(styles.detailSub)}>
                  {' '}
                  · CV: {selectedMember.voiceActor.name}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedMember(null)}
              {...stylex.props(styles.pillBtn)}
            >
              {t`Close`}
            </button>
          </div>
          {memberDetailTracks.length === 0 ? (
            <p {...stylex.props(styles.emptyHint)}>
              {t`No local tracks directly credit ${selectedMember.displayName} yet.`}
            </p>
          ) : (
            <div {...stylex.props(styles.variantList)}>
              {memberDetailTracks.slice(0, 8).map((tr) => (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() =>
                    void player.start([tr], tr.id, { type: 'library' })
                  }
                  {...stylex.props(styles.variantRow)}
                >
                  <div {...stylex.props(styles.variantInfo)}>
                    <span {...stylex.props(styles.variantTitle)}>
                      {tr.title}
                    </span>
                    <span {...stylex.props(styles.variantMeta)}>
                      {tr.album} · {parseDuration(tr.duration)}
                    </span>
                  </div>
                  <span {...stylex.props(styles.pillBtn)}>{t`Play`}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

const styles = stylex.create({
  wrapper: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '12px',
    marginBlock: '14px',
    padding: '16px',
    borderRadius: 'var(--radius-lg)',
    backgroundColor: 'var(--md-sys-color-surface-container)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 35%, transparent)',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '10px',
  },
  headerTitleGroup: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '10px',
  },
  heading: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'var(--md-sys-typescale-title-large-size)',
    fontWeight: 700,
    color: 'var(--md-sys-color-on-surface)',
  },
  sourceBadge: {
    paddingBlock: '2px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-secondary-container)',
    color: 'var(--md-sys-color-on-secondary-container)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
  },
  packToolbar: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '6px',
  },
  pillBtn: {
    height: '28px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container-high)',
      ':hover': 'var(--md-sys-color-surface-container-highest)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  packChip: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '4px',
    height: '26px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-surface-container-low)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  packRemoveBtn: {
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
    fontSize: '14px',
    lineHeight: 1,
    padding: '0 2px',
  },
  emptyHint: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  canvasScroll: {
    overflowX: 'auto',
    overflowY: 'hidden',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--md-sys-color-surface-container-low)',
  },
  canvasInner: {
    position: 'relative',
  },
  svgLayer: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
  },
  nodeAnchor: {
    position: 'absolute',
  },
  nodeCard: {
    width: '100%',
    height: '100%',
    paddingBlock: '6px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-md)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 48%, transparent)',
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container)',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
    color: 'var(--md-sys-color-on-surface)',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    rowGap: '2px',
    textAlign: 'left',
    cursor: 'pointer',
  },
  nodeCardHighlighted: {
    borderColor: 'var(--md-sys-color-primary)',
    borderWidth: '2px',
    backgroundColor: 'var(--md-sys-color-primary-container)',
    color: 'var(--md-sys-color-on-primary-container)',
  },
  nodeTop: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '4px',
  },
  nodeKindPill: {
    paddingBlock: '1px',
    paddingInline: '6px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-surface-container-highest)',
    color: 'var(--md-sys-color-on-surface-variant)',
    fontSize: '10px',
    fontWeight: 700,
    letterSpacing: '0.03em',
  },
  soloHintTag: {
    fontSize: '10px',
    fontWeight: 700,
    color: 'var(--md-sys-color-primary)',
  },
  nodeLabel: {
    fontSize: '12px',
    fontWeight: 700,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  nodeSubtitle: {
    fontSize: '11px',
    opacity: 0.78,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  soloHoverBtn: {
    position: 'absolute',
    left: 0,
    top: '-30px',
    zIndex: 8,
    height: '26px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'var(--md-sys-color-primary)',
    color: 'var(--md-sys-color-on-primary)',
    fontSize: '11px',
    fontWeight: 700,
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    boxShadow: 'var(--elevation-1)',
  },
  detailCard: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '8px',
    padding: '12px',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--md-sys-color-surface-container-low)',
  },
  detailHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
  },
  detailSub: {
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  variantList: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '4px',
  },
  variantRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '10px',
    paddingBlock: '6px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-sm)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container)',
      ':hover': 'var(--md-sys-color-surface-container-high)',
    },
    color: 'var(--md-sys-color-on-surface)',
    textAlign: 'left',
    cursor: 'pointer',
  },
  variantInfo: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
  },
  variantTitle: {
    fontSize: '13px',
    fontWeight: 600,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  variantMeta: {
    fontSize: '11px',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
});
