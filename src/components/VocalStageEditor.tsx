import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useCallback, useEffect, useState } from 'react';

import {
  type CastMember,
  getContrastTextColor,
  parseLrcToSegments,
  splitSegmentMidLine,
  type TrackCastTimeline,
  type VocalSegment,
} from '../lib/vocal-stage';

type EditorTab = 'lines' | 'cast';

type Props = {
  timeline: TrackCastTimeline;
  selectedSegmentId: string | null;
  offsetMs?: number;
  onChangeOffsetMs?: (nextOffsetMs: number) => void;
  onLoadStarterPack?: () => void;
  canToggleDemo?: boolean;
  demoMode?: boolean;
  onToggleDemo?: () => void;
  onImportJson: () => void;
  onExportJson: () => void;
  onSelectSegment: (id: string | null) => void;
  onChangeTimeline: (next: TrackCastTimeline) => void;
  onResetDemo: () => void;
  onClose: () => void;
};

const TAP_TO_TAG_CODES: Record<string, number> = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
  Digit4: 3,
  Digit5: 4,
  Digit6: 5,
  Digit7: 6,
  Digit8: 7,
  Digit9: 8,
  Digit0: 9,
  Minus: 10,
  Equal: 11,
};

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function splitTextNearMiddle(text: string): [string, string] {
  const trimmed = text.trim();
  if (trimmed.length < 2) {
    return [trimmed, trimmed];
  }
  const mid = Math.floor(trimmed.length / 2);
  let splitIdx = trimmed.indexOf(' ', mid);
  if (splitIdx === -1) {
    splitIdx = trimmed.lastIndexOf(' ', mid);
  }
  if (splitIdx <= 0 || splitIdx >= trimmed.length - 1) {
    return [trimmed.slice(0, mid), trimmed.slice(mid)];
  }
  return [trimmed.slice(0, splitIdx + 1), trimmed.slice(splitIdx + 1)];
}

export default function VocalStageEditor({
  timeline,
  selectedSegmentId,
  offsetMs = 0,
  onChangeOffsetMs,
  onLoadStarterPack,
  canToggleDemo = false,
  demoMode = false,
  onToggleDemo,
  onImportJson,
  onExportJson,
  onSelectSegment,
  onChangeTimeline,
  onResetDemo,
  onClose,
}: Props) {
  const { t } = useLingui();
  const [tab, setTab] = useState<EditorTab>('lines');
  const [lrcDraft, setLrcDraft] = useState('');
  const [lrcError, setLrcError] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newColor, setNewColor] = useState('#ff7f27');
  const [newAliases, setNewAliases] = useState('');
  const [newSubUnitId, setNewSubUnitId] = useState('');

  const selectedSegment =
    timeline.segments.find((seg) => seg.id === selectedSegmentId) ??
    timeline.segments[0] ??
    null;

  const updateSegment = useCallback(
    (segId: string, updater: (seg: VocalSegment) => VocalSegment) => {
      onChangeTimeline({
        ...timeline,
        segments: timeline.segments.map((seg) =>
          seg.id === segId ? updater(seg) : seg,
        ),
      });
    },
    [onChangeTimeline, timeline],
  );

  // Keyboard Tap-to-Tag: 1-9, 0, -, = for cast 0..11; A for ALL; Shift + key assigns BG (role: 1)
  useEffect(() => {
    if (!selectedSegment) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      const role: 0 | 1 = event.shiftKey ? 1 : 0;
      if (event.code === 'KeyA') {
        event.preventDefault();
        updateSegment(selectedSegment.id, (seg) => ({
          ...seg,
          isAll: !seg.isAll,
          ensembleId: null,
          memberIds: !seg.isAll ? [] : seg.memberIds,
          role,
          source: 'user',
          verified: true,
        }));
        return;
      }

      const castIdx = TAP_TO_TAG_CODES[event.code];
      if (castIdx === undefined) return;
      const member = timeline.members[castIdx];
      if (!member) return;

      event.preventDefault();
      updateSegment(selectedSegment.id, (seg) => {
        const exists = seg.memberIds.includes(member.id);
        const nextIds = exists
          ? seg.memberIds.filter((id) => id !== member.id)
          : [...seg.memberIds, member.id];
        return {
          ...seg,
          memberIds: nextIds,
          isAll: false,
          ensembleId: null,
          role,
          source: 'user',
          verified: true,
        };
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedSegment, timeline.members, updateSegment]);

  const handleToggleMember = (memberId: string) => {
    if (!selectedSegment) return;
    updateSegment(selectedSegment.id, (seg) => {
      const exists = seg.memberIds.includes(memberId);
      const nextIds = exists
        ? seg.memberIds.filter((id) => id !== memberId)
        : [...seg.memberIds, memberId];
      return {
        ...seg,
        memberIds: nextIds,
        isAll: false,
        ensembleId: null,
        source: 'user',
        verified: true,
      };
    });
  };

  const handleToggleAll = () => {
    if (!selectedSegment) return;
    updateSegment(selectedSegment.id, (seg) => ({
      ...seg,
      isAll: !seg.isAll,
      ensembleId: null,
      memberIds: !seg.isAll ? [] : seg.memberIds,
      source: 'user',
      verified: true,
    }));
  };

  const handleToggleSubUnit = (unitId: string) => {
    if (!selectedSegment) return;
    const unit = timeline.subUnits.find((u) => u.id === unitId);
    if (!unit) return;
    updateSegment(selectedSegment.id, (seg) => {
      const active = seg.ensembleId === unitId;
      return {
        ...seg,
        isAll: false,
        ensembleId: active ? null : unitId,
        memberIds: active ? [] : [...unit.memberIds],
        source: 'user',
        verified: true,
      };
    });
  };

  const handleConfirmAi = () => {
    if (!selectedSegment) return;
    updateSegment(selectedSegment.id, (seg) => ({
      ...seg,
      source: 'user',
      verified: true,
    }));
  };

  const handleSplitMidLine = () => {
    if (!selectedSegment) return;
    const midpoint = Math.round(
      (selectedSegment.startMs + selectedSegment.endMs) / 2,
    );
    if (
      midpoint <= selectedSegment.startMs ||
      midpoint >= selectedSegment.endMs
    ) {
      return;
    }
    const [firstText, secondText] = splitTextNearMiddle(selectedSegment.text);
    const [first, second] = splitSegmentMidLine(
      selectedSegment,
      midpoint,
      firstText,
      secondText,
    );
    const idx = timeline.segments.findIndex(
      (seg) => seg.id === selectedSegment.id,
    );
    const nextSegments = [...timeline.segments];
    nextSegments.splice(idx, 1, first, second);
    onChangeTimeline({ ...timeline, segments: nextSegments });
    onSelectSegment(second.id);
  };

  const handleApplyLrc = () => {
    const parsed = parseLrcToSegments(lrcDraft);
    if (parsed.length === 0) {
      setLrcError(t`No valid [mm:ss.xx] timestamps found.`);
      return;
    }
    setLrcError(null);
    onChangeTimeline({ ...timeline, segments: parsed });
    onSelectSegment(parsed[0].id);
    setLrcDraft('');
  };

  const handleAddMember = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = newName.trim();
    if (!trimmedName) return;
    const id = `${trimmedName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    const member: CastMember = {
      id,
      name: trimmedName,
      displayName:
        newDisplayName.trim() || trimmedName.split(/\s+/).pop() || trimmedName,
      colorHex: newColor,
      aliases: newAliases
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      subUnitId: newSubUnitId || null,
    };
    const nextSubUnits = timeline.subUnits.map((unit) =>
      unit.id === newSubUnitId
        ? { ...unit, memberIds: [...unit.memberIds, id] }
        : unit,
    );
    onChangeTimeline({
      ...timeline,
      members: [...timeline.members, member],
      subUnits: nextSubUnits,
    });
    setNewName('');
    setNewDisplayName('');
    setNewAliases('');
    setNewSubUnitId('');
  };

  const handleRemoveMember = (memberId: string) => {
    onChangeTimeline({
      ...timeline,
      members: timeline.members.filter((m) => m.id !== memberId),
      subUnits: timeline.subUnits.map((unit) => ({
        ...unit,
        memberIds: unit.memberIds.filter((id) => id !== memberId),
      })),
      segments: timeline.segments.map((seg) => ({
        ...seg,
        memberIds: seg.memberIds.filter((id) => id !== memberId),
      })),
    });
  };

  return (
    <aside
      aria-label={t`Stage timeline editor`}
      {...stylex.props(styles.drawer)}
    >
      <div {...stylex.props(styles.header)}>
        <div role="tablist" {...stylex.props(styles.tabList)}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'lines'}
            onClick={() => setTab('lines')}
            {...stylex.props(styles.tab, tab === 'lines' && styles.tabActive)}
          >
            {t`Lines`}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'cast'}
            onClick={() => setTab('cast')}
            {...stylex.props(styles.tab, tab === 'cast' && styles.tabActive)}
          >
            {t`Cast`}
          </button>
        </div>

        <button
          type="button"
          aria-label={t`Close editor`}
          onClick={onClose}
          {...stylex.props(styles.iconBtn)}
        >
          &times;
        </button>
      </div>

      <div {...stylex.props(styles.utilityBar)}>
        <button
          type="button"
          onClick={onImportJson}
          {...stylex.props(styles.smallBtn)}
        >
          {t`Import Cast / Pack`}
        </button>
        <button
          type="button"
          onClick={onExportJson}
          {...stylex.props(styles.smallBtn)}
        >
          {t`Export`}
        </button>
        {onLoadStarterPack != null && (
          <button
            type="button"
            onClick={onLoadStarterPack}
            {...stylex.props(styles.smallBtn)}
          >
            {t`Starter packs`}
          </button>
        )}
        {canToggleDemo && onToggleDemo != null && (
          <button
            type="button"
            aria-pressed={demoMode}
            onClick={onToggleDemo}
            {...stylex.props(
              styles.smallBtn,
              demoMode && styles.smallBtnActive,
            )}
          >
            {demoMode ? t`Live track` : t`Demo preview`}
          </button>
        )}
      </div>

      <div {...stylex.props(styles.scrollBody)}>
        {tab === 'lines' && (
          <div {...stylex.props(styles.stack)}>
            {selectedSegment == null ? (
              <p {...stylex.props(styles.mutedText)}>
                {t`Paste synced LRC lines below to start tagging singers.`}
              </p>
            ) : (
              <>
                <div {...stylex.props(styles.card)}>
                  <div {...stylex.props(styles.rowBetween)}>
                    <span {...stylex.props(styles.sectionLabel)}>
                      {t`Selected segment`} ({formatMs(selectedSegment.startMs)}
                      {' - '}
                      {formatMs(selectedSegment.endMs)})
                    </span>
                    <button
                      type="button"
                      onClick={handleSplitMidLine}
                      disabled={
                        selectedSegment.endMs - selectedSegment.startMs < 500
                      }
                      {...stylex.props(styles.smallBtn)}
                    >
                      {t`Split mid-line`}
                    </button>
                  </div>

                  <input
                    type="text"
                    aria-label={t`Segment lyric text`}
                    value={selectedSegment.text}
                    onChange={(e) =>
                      updateSegment(selectedSegment.id, (seg) => ({
                        ...seg,
                        text: e.target.value,
                      }))
                    }
                    {...stylex.props(styles.input)}
                  />

                  {selectedSegment.source === 'ai' &&
                    !selectedSegment.verified && (
                      <div {...stylex.props(styles.aiBanner)}>
                        <span {...stylex.props(styles.aiText)}>
                          {t`AI draft`}
                          {selectedSegment.confidence != null
                            ? ` (${Math.round(selectedSegment.confidence * 100)}%)`
                            : ''}
                        </span>
                        <button
                          type="button"
                          onClick={handleConfirmAi}
                          {...stylex.props(styles.confirmBtn)}
                        >
                          {t`Confirm & learn`}
                        </button>
                      </div>
                    )}
                </div>

                <div {...stylex.props(styles.card)}>
                  <div {...stylex.props(styles.rowBetween)}>
                    <span {...stylex.props(styles.sectionLabel)}>
                      {t`Assign singers`}
                    </span>
                    <div {...stylex.props(styles.chipWrap)}>
                      <button
                        type="button"
                        aria-pressed={selectedSegment.role !== 1}
                        onClick={() =>
                          updateSegment(selectedSegment.id, (seg) => ({
                            ...seg,
                            role: 0,
                            source: 'user',
                            verified: true,
                          }))
                        }
                        {...stylex.props(
                          styles.smallBtn,
                          selectedSegment.role !== 1 && styles.smallBtnActive,
                        )}
                      >
                        {t`Lead`}
                      </button>
                      <button
                        type="button"
                        aria-pressed={selectedSegment.role === 1}
                        onClick={() =>
                          updateSegment(selectedSegment.id, (seg) => ({
                            ...seg,
                            role: 1,
                            source: 'user',
                            verified: true,
                          }))
                        }
                        {...stylex.props(
                          styles.smallBtn,
                          selectedSegment.role === 1 && styles.smallBtnActive,
                        )}
                      >
                        {t`BG`}
                      </button>
                    </div>
                  </div>
                  <p {...stylex.props(styles.mutedText)}>
                    {t`Keys 1–9, 0, -, = Lead · Shift+Key BG · A ALL`}
                  </p>

                  <div {...stylex.props(styles.chipWrap)}>
                    <button
                      type="button"
                      aria-pressed={Boolean(selectedSegment.isAll)}
                      onClick={handleToggleAll}
                      {...stylex.props(
                        styles.chip,
                        selectedSegment.isAll && styles.chipActive,
                      )}
                    >
                      {t`All (Unison)`}
                    </button>

                    {timeline.subUnits.map((unit) => {
                      const active = selectedSegment.ensembleId === unit.id;
                      const fg = getContrastTextColor(unit.colorHex);
                      return (
                        <button
                          key={unit.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleToggleSubUnit(unit.id)}
                          style={
                            {
                              '--chip-color': unit.colorHex,
                              '--chip-fg': fg,
                            } as React.CSSProperties
                          }
                          {...stylex.props(
                            styles.chip,
                            active && styles.chipTinted,
                          )}
                        >
                          <span
                            aria-hidden="true"
                            {...stylex.props(styles.chipDot)}
                          />
                          <span>{unit.name}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div {...stylex.props(styles.chipWrap)}>
                    {timeline.members.map((member, idx) => {
                      const active =
                        !selectedSegment.isAll &&
                        selectedSegment.memberIds.includes(member.id);
                      const fg = getContrastTextColor(member.colorHex);
                      const keyLabel =
                        idx < 9
                          ? String(idx + 1)
                          : idx === 9
                            ? '0'
                            : idx === 10
                              ? '-'
                              : idx === 11
                                ? '='
                                : null;
                      return (
                        <button
                          key={member.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleToggleMember(member.id)}
                          style={
                            {
                              '--chip-color': member.colorHex,
                              '--chip-fg': fg,
                            } as React.CSSProperties
                          }
                          {...stylex.props(
                            styles.chip,
                            active && styles.chipTinted,
                          )}
                        >
                          <span
                            aria-hidden="true"
                            {...stylex.props(styles.chipDot)}
                          />
                          <span>
                            {keyLabel ? `${keyLabel} · ` : ''}
                            {member.displayName}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {onChangeOffsetMs != null && (
                  <div {...stylex.props(styles.card)}>
                    <div {...stylex.props(styles.rowBetween)}>
                      <span {...stylex.props(styles.sectionLabel)}>
                        {t`Track offset`}
                      </span>
                      <span {...stylex.props(styles.mutedText)}>
                        {offsetMs >= 0 ? '+' : ''}
                        {offsetMs} ms
                      </span>
                    </div>
                    <div {...stylex.props(styles.chipWrap)}>
                      <button
                        type="button"
                        onClick={() => onChangeOffsetMs(offsetMs - 100)}
                        {...stylex.props(styles.smallBtn)}
                      >
                        -100ms
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeOffsetMs(offsetMs - 25)}
                        {...stylex.props(styles.smallBtn)}
                      >
                        -25ms
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeOffsetMs(0)}
                        {...stylex.props(styles.smallBtn)}
                      >
                        0ms
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeOffsetMs(offsetMs + 25)}
                        {...stylex.props(styles.smallBtn)}
                      >
                        +25ms
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeOffsetMs(offsetMs + 100)}
                        {...stylex.props(styles.smallBtn)}
                      >
                        +100ms
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            <div {...stylex.props(styles.card)}>
              <span {...stylex.props(styles.sectionLabel)}>
                {t`Paste synced LRC`}
              </span>
              <textarea
                rows={4}
                value={lrcDraft}
                onChange={(e) => setLrcDraft(e.target.value)}
                placeholder="[00:12.40] Kaze ga fui te..."
                aria-label={t`Paste LRC lyrics`}
                {...stylex.props(styles.textarea)}
              />
              {lrcError != null && (
                <p {...stylex.props(styles.errorText)}>{lrcError}</p>
              )}
              <button
                type="button"
                onClick={handleApplyLrc}
                disabled={!lrcDraft.trim()}
                {...stylex.props(styles.primaryBtn)}
              >
                {t`Apply LRC`}
              </button>
            </div>
          </div>
        )}

        {tab === 'cast' && (
          <div {...stylex.props(styles.stack)}>
            <div {...stylex.props(styles.card)}>
              <label {...stylex.props(styles.fieldLabel)}>
                <span>{t`Group / Ensemble name`}</span>
                <input
                  type="text"
                  value={timeline.groupName}
                  onChange={(e) =>
                    onChangeTimeline({
                      ...timeline,
                      groupName: e.target.value,
                    })
                  }
                  {...stylex.props(styles.input)}
                />
              </label>
            </div>

            <form onSubmit={handleAddMember} {...stylex.props(styles.card)}>
              <span {...stylex.props(styles.sectionLabel)}>
                {t`Add member`}
              </span>
              <input
                type="text"
                placeholder={t`Full name (e.g. Shibuya Kanon)`}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                {...stylex.props(styles.input)}
              />
              <div {...stylex.props(styles.rowSplit)}>
                <input
                  type="text"
                  placeholder={t`Short label`}
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  {...stylex.props(styles.input)}
                />
                <input
                  type="color"
                  aria-label={t`Member signature color`}
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                  {...stylex.props(styles.colorInput)}
                />
              </div>
              <input
                type="text"
                placeholder={t`Aliases (comma-separated)`}
                value={newAliases}
                onChange={(e) => setNewAliases(e.target.value)}
                {...stylex.props(styles.input)}
              />
              {timeline.subUnits.length > 0 && (
                <select
                  aria-label={t`Sub-unit`}
                  value={newSubUnitId}
                  onChange={(e) => setNewSubUnitId(e.target.value)}
                  {...stylex.props(styles.input)}
                >
                  <option value="">{t`No sub-unit`}</option>
                  {timeline.subUnits.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="submit"
                disabled={!newName.trim()}
                {...stylex.props(styles.primaryBtn)}
              >
                {t`Add member`}
              </button>
            </form>

            <div {...stylex.props(styles.card)}>
              <div {...stylex.props(styles.rowBetween)}>
                <span {...stylex.props(styles.sectionLabel)}>
                  {t`Members`} ({timeline.members.length})
                </span>
                <button
                  type="button"
                  onClick={onResetDemo}
                  {...stylex.props(styles.smallBtn)}
                >
                  {t`Load 9-member preset`}
                </button>
              </div>
              <div {...stylex.props(styles.memberList)}>
                {timeline.members.map((member) => (
                  <div key={member.id} {...stylex.props(styles.memberRow)}>
                    <span
                      aria-hidden="true"
                      style={
                        {
                          '--chip-color': member.colorHex,
                        } as React.CSSProperties
                      }
                      {...stylex.props(styles.chipDot)}
                    />
                    <span {...stylex.props(styles.memberRowName)}>
                      {member.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(member.id)}
                      {...stylex.props(styles.removeBtn)}
                    >
                      {t`Remove`}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

const styles = stylex.create({
  drawer: {
    width: '340px',
    maxWidth: '92vw',
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    borderRadius: 'var(--radius-xl)',
    backgroundColor: 'var(--surface-glass-high)',
    backdropFilter: 'blur(var(--surface-blur-strong))',
    boxShadow: 'var(--elevation-2), inset 0 1px 0 var(--surface-sheen)',
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '8px',
    paddingBlock: '10px',
    paddingInline: '12px',
    borderBottomWidth: '1px',
    borderBottomStyle: 'solid',
    borderBottomColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 10%, transparent)',
  },
  tabList: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '4px',
  },
  tab: {
    minHeight: '32px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 10%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  tabActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-secondary-container)',
      ':hover': 'var(--md-sys-color-secondary-container)',
    },
    color: 'var(--md-sys-color-on-secondary-container)',
  },
  iconBtn: {
    width: '32px',
    height: '32px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 12%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontSize: '18px',
    cursor: 'pointer',
  },
  scrollBody: {
    flexGrow: 1,
    minHeight: 0,
    overflowY: 'auto',
    padding: '12px',
  },
  stack: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '12px',
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '8px',
    padding: '12px',
    borderRadius: 'var(--radius-lg)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-surface-container) 70%, transparent)',
    boxShadow: 'inset 0 1px 0 var(--surface-sheen)',
  },
  sectionLabel: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    color: 'var(--md-sys-color-on-surface-variant)',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  fieldLabel: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '6px',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  rowBetween: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '8px',
  },
  rowSplit: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
  },
  input: {
    width: '100%',
    minHeight: '34px',
    paddingInline: '10px',
    paddingBlock: '6px',
    borderRadius: 'var(--radius-md)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'var(--md-sys-color-outline-variant)',
    backgroundColor: 'var(--input-bg)',
    color: 'var(--input-color)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
  },
  colorInput: {
    width: '44px',
    height: '34px',
    padding: '2px',
    borderRadius: 'var(--radius-md)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'var(--md-sys-color-outline-variant)',
    backgroundColor: 'var(--input-bg)',
    cursor: 'pointer',
    flexShrink: 0,
  },
  textarea: {
    width: '100%',
    padding: '10px',
    borderRadius: 'var(--radius-md)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'var(--md-sys-color-outline-variant)',
    backgroundColor: 'var(--input-bg)',
    color: 'var(--input-color)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    resize: 'vertical',
  },
  chipWrap: {
    display: 'flex',
    flexWrap: 'wrap',
    rowGap: '6px',
    columnGap: '6px',
  },
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '6px',
    minHeight: '32px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'var(--md-sys-color-outline-variant)',
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 10%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  chipActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-primary)',
      ':hover': 'var(--md-sys-color-primary)',
    },
    borderColor: 'var(--md-sys-color-primary)',
    color: 'var(--md-sys-color-on-primary)',
  },
  chipTinted: {
    backgroundColor: {
      default: 'var(--chip-color)',
      ':hover': 'var(--chip-color)',
    },
    borderColor: 'var(--chip-color)',
    color: 'var(--chip-fg)',
  },
  chipDot: {
    width: '9px',
    height: '9px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--chip-color)',
    flexShrink: 0,
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  smallBtn: {
    minHeight: '28px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default:
        'color-mix(in srgb, var(--md-sys-color-on-surface) 12%, transparent)',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 20%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  smallBtnActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-primary-container)',
      ':hover': 'var(--md-sys-color-primary-container)',
    },
    color: 'var(--md-sys-color-on-primary-container)',
  },
  utilityBar: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    rowGap: '6px',
    columnGap: '6px',
    paddingBlock: '8px',
    paddingInline: '12px',
    borderBottomWidth: '1px',
    borderBottomStyle: 'solid',
    borderBottomColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 10%, transparent)',
  },
  primaryBtn: {
    minHeight: '34px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--md-sys-color-primary)',
      ':hover': 'color-mix(in srgb, var(--md-sys-color-primary) 88%, #ffffff)',
    },
    color: 'var(--md-sys-color-on-primary)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  aiBanner: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '8px',
    paddingBlock: '6px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--md-sys-color-tertiary-container)',
    color: 'var(--md-sys-color-on-tertiary-container)',
  },
  aiText: {
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
  },
  confirmBtn: {
    minHeight: '28px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: 'var(--md-sys-color-primary)',
    color: 'var(--md-sys-color-on-primary)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  memberList: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '6px',
  },
  memberRow: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
    minHeight: '28px',
  },
  memberRowName: {
    flexGrow: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color: 'var(--md-sys-color-on-surface)',
  },
  removeBtn: {
    minHeight: '28px',
    paddingInline: '8px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-error) 18%, transparent)',
    },
    color: 'var(--md-sys-color-error)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  mutedText: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  errorText: {
    margin: 0,
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    color: 'var(--md-sys-color-error)',
  },
});
