import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  formatTime,
  getAllowedCategoriesForAction,
  getCategoryColor,
  parseTimeInput,
  validateDraftSegment,
} from '../core/categories';
import type {
  ActionType,
  DraftSegment,
  SegmentCategory,
  ServiceName,
  SkipSegment,
} from '../core/types';
import { getCategoryLabel, getMessages } from '../i18n';
import type { LocaleCode } from '../storage/schema';

export interface ActiveToastState {
  kind: 'auto_skipped' | 'manual_prompt' | 'muted' | 'info';
  segment?: SkipSegment;
  message?: string;
}

export interface PlayerOverlayProps {
  locale: LocaleCode;
  service: ServiceName;
  siteCategories: readonly SegmentCategory[];
  videoDuration: number;
  currentTime: number;
  segments: readonly SkipSegment[];
  fullLabels: readonly SkipSegment[];
  primaryPoi: SkipSegment | null;
  activeChapter: SkipSegment | null;
  lockedCategories: readonly SegmentCategory[];
  sourceNodeName?: string;
  sourceRttMs?: number;
  toast: ActiveToastState | null;
  drawerOpen: boolean;
  initialTab: 'segments' | 'submit';
  drafts: readonly DraftSegment[];
  prefillStart: number | null;
  prefillEnd: number | null;
  showFullLabels: boolean;
  onCloseToast: () => void;
  onUndoSkip: (uuid: string) => void;
  onManualSkip: (uuid: string) => void;
  onUnmute: () => void;
  onSeekTo: (seconds: number) => void;
  onVote: (uuid: string, voteType: 'up' | 'down' | 'undo') => Promise<{ ok: boolean; error?: string }>;
  onRefreshSegments: () => void;
  onCloseDrawer: () => void;
  onAddDraft: (draft: DraftSegment) => void;
  onRemoveDraft: (id: string) => void;
  onSubmitDrafts: () => Promise<{ ok: boolean; count?: number; error?: string }>;
}

const ACTION_OPTIONS: readonly ActionType[] = ['skip', 'mute', 'poi', 'full', 'chapter'];

export function PlayerOverlay(props: PlayerOverlayProps) {
  const t = getMessages(props.locale);
  const [tab, setTab] = useState<'segments' | 'submit'>(props.initialTab);
  const [actionType, setActionType] = useState<ActionType>('skip');
  const [category, setCategory] = useState<SegmentCategory>('sponsor');
  const [startText, setStartText] = useState('0:00.0');
  const [endText, setEndText] = useState('0:00.0');
  const [description, setDescription] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setTab(props.initialTab);
  }, [props.initialTab, props.drawerOpen]);

  useEffect(() => {
    if (props.prefillStart !== null) {
      setStartText(formatTime(props.prefillStart, true));
    }
    if (props.prefillEnd !== null) {
      setEndText(formatTime(props.prefillEnd, true));
    }
  }, [props.prefillStart, props.prefillEnd]);

  const allowedCategories = useMemo(
    () => getAllowedCategoriesForAction(props.service, actionType, props.siteCategories),
    [props.service, actionType, props.siteCategories],
  );

  useEffect(() => {
    if (allowedCategories.length > 0 && !allowedCategories.includes(category)) {
      setCategory(allowedCategories[0]!);
    }
  }, [allowedCategories, category]);

  const handleActionChange = (nextAction: ActionType) => {
    setActionType(nextAction);
    if (nextAction === 'full') {
      setStartText('0:00.0');
      setEndText('0:00.0');
    } else if (nextAction === 'poi') {
      const cur = formatTime(props.currentTime, true);
      setStartText(cur);
      setEndText(cur);
    }
  };

  const nudgeTime = (which: 'start' | 'end', delta: number) => {
    const current = parseTimeInput(which === 'start' ? startText : endText) ?? props.currentTime;
    const clamped = Math.max(
      0,
      props.videoDuration > 0 ? Math.min(props.videoDuration, current + delta) : current + delta,
    );
    const formatted = formatTime(clamped, true);
    if (actionType === 'poi') {
      setStartText(formatted);
      setEndText(formatted);
    } else if (which === 'start') {
      setStartText(formatted);
    } else {
      setEndText(formatted);
    }
  };

  const handleAddDraft = () => {
    const start = actionType === 'full' ? 0 : (parseTimeInput(startText) ?? -1);
    const end = actionType === 'full' ? 0 : actionType === 'poi' ? start : (parseTimeInput(endText) ?? -1);

    const draft: DraftSegment = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      start,
      end,
      category,
      actionType,
      description: description.trim(),
    };
    const check = validateDraftSegment(props.service, draft, props.videoDuration);
    if (!check.valid) {
      setFeedback({
        ok: false,
        text: t.validationErrors[check.reason ?? ''] ?? (check.reason ?? 'Invalid segment'),
      });
      return;
    }
    props.onAddDraft(draft);
    setDescription('');
    setFeedback(null);
  };

  const handleVoteClick = async (uuid: string, voteType: 'up' | 'down') => {
    const res = await props.onVote(uuid, voteType);
    setFeedback({
      ok: res.ok,
      text: res.ok ? t.voteRecorded : (res.error ?? 'Vote failed'),
    });
  };

  const handleSubmitAll = async () => {
    if (props.drafts.length === 0) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await props.onSubmitDrafts();
      setFeedback({
        ok: res.ok,
        text: res.ok ? t.submitSuccess(res.count ?? props.drafts.length) : (res.error ?? 'Failed'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const isLocked = props.lockedCategories.includes(category);

  return (
    <div class="overlay-root">
      {/* Top-left full-video / AIGC badges + active chapter */}
      <div class="top-left-stack">
        {props.showFullLabels &&
          props.fullLabels.map((label) => (
            <div class="label-pill" key={label.UUID}>
              <span class="dot" style={{ background: getCategoryColor(label.category) }} />
              <span>{getCategoryLabel(props.locale, label.category)}</span>
              <span class="pill-vote">
                <button
                  type="button"
                  class="icon-btn"
                  title="Upvote"
                  onClick={() => void handleVoteClick(label.UUID, 'up')}
                >
                  ▲ {label.votes}
                </button>
                <button
                  type="button"
                  class="icon-btn"
                  title="Downvote"
                  onClick={() => void handleVoteClick(label.UUID, 'down')}
                >
                  ▼
                </button>
              </span>
            </div>
          ))}

        {props.activeChapter && props.activeChapter.description && (
          <div class="label-pill">
            <span class="dot" style={{ background: getCategoryColor('chapter') }} />
            <span>{props.activeChapter.description}</span>
          </div>
        )}
      </div>

      {/* Bottom-right POI shortcut + skip/mute toasts */}
      <div class="bottom-right-stack">
        {props.primaryPoi && Math.abs(props.currentTime - props.primaryPoi.segment[0]) > 4 && (
          <button
            type="button"
            class="poi-btn"
            onClick={() => props.onSeekTo(props.primaryPoi!.segment[0])}
          >
            <span>⚡ {t.jumpToPoi}</span>
            <span>{formatTime(props.primaryPoi.segment[0])}</span>
          </button>
        )}

        {props.toast && (
          <div class="toast">
            <span
              class="toast-accent"
              style={{
                background: props.toast.segment
                  ? getCategoryColor(props.toast.segment.category)
                  : '#38bdf8',
              }}
            />
            <div class="toast-body">
              <div class="toast-title">
                {props.toast.kind === 'auto_skipped' && props.toast.segment
                  ? t.skippedNotice(getCategoryLabel(props.locale, props.toast.segment.category))
                  : props.toast.kind === 'manual_prompt' && props.toast.segment
                    ? t.manualSkipPrompt(getCategoryLabel(props.locale, props.toast.segment.category))
                    : props.toast.kind === 'muted' && props.toast.segment
                      ? t.mutedNotice(getCategoryLabel(props.locale, props.toast.segment.category))
                      : props.toast.message}
              </div>
              {props.toast.segment && (
                <div class="toast-sub">
                  {formatTime(props.toast.segment.segment[0])} →{' '}
                  {formatTime(props.toast.segment.segment[1])}
                </div>
              )}
            </div>
            <div class="toast-actions">
              {props.toast.kind === 'auto_skipped' && props.toast.segment && (
                <>
                  <button
                    type="button"
                    class="btn secondary"
                    onClick={() => props.onUndoSkip(props.toast!.segment!.UUID)}
                  >
                    {t.undoSkip}
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    title="Upvote"
                    onClick={() => void handleVoteClick(props.toast!.segment!.UUID, 'up')}
                  >
                    👍
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    title="Downvote"
                    onClick={() => void handleVoteClick(props.toast!.segment!.UUID, 'down')}
                  >
                    👎
                  </button>
                </>
              )}
              {props.toast.kind === 'manual_prompt' && props.toast.segment && (
                <button
                  type="button"
                  class="btn"
                  onClick={() => props.onManualSkip(props.toast!.segment!.UUID)}
                >
                  {t.skipNow}
                </button>
              )}
              {props.toast.kind === 'muted' && (
                <button type="button" class="btn secondary" onClick={props.onUnmute}>
                  {t.unmuteNow}
                </button>
              )}
              <button type="button" class="btn ghost" onClick={props.onCloseToast}>
                ✕
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right-side segment inspector & submission drawer */}
      {props.drawerOpen && (
        <aside class="drawer" onKeyDown={(e) => e.stopPropagation()}>
          <header class="drawer-header">
            <div class="drawer-brand">
              <strong>bsb-mesh · {props.service}</strong>
              <span class="drawer-meta">
                {props.sourceNodeName
                  ? `${t.sourceNodePrefix}: ${props.sourceNodeName}${props.sourceRttMs !== undefined ? ` (${props.sourceRttMs}ms)` : ''}`
                  : 'bsb-mesh-mainnet'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '4px' }}>
              <button
                type="button"
                class="btn ghost"
                title={t.refreshNodes}
                onClick={props.onRefreshSegments}
              >
                ↻
              </button>
              <button type="button" class="btn ghost" onClick={props.onCloseDrawer}>
                ✕
              </button>
            </div>
          </header>

          <nav class="drawer-tabs">
            <button
              type="button"
              class={`tab-btn ${tab === 'segments' ? 'active' : ''}`}
              onClick={() => setTab('segments')}
            >
              {t.segmentsTab} ({props.segments.length})
            </button>
            <button
              type="button"
              class={`tab-btn ${tab === 'submit' ? 'active' : ''}`}
              onClick={() => setTab('submit')}
            >
              {t.submitTab} {props.drafts.length > 0 ? `(${props.drafts.length})` : ''}
            </button>
          </nav>

          <div class="drawer-body">
            {feedback && (
              <div class={`status-banner ${feedback.ok ? 'ok' : 'err'}`}>{feedback.text}</div>
            )}

            {tab === 'segments' ? (
              props.segments.length === 0 ? (
                <div class="empty-state">{t.noSegmentsFound}</div>
              ) : (
                props.segments.map((seg) => (
                  <div class="seg-card" key={seg.UUID}>
                    <div class="seg-row">
                      <span class="seg-cat">
                        <span class="dot" style={{ background: getCategoryColor(seg.category) }} />
                        <span>{getCategoryLabel(props.locale, seg.category)}</span>
                      </span>
                      <button
                        type="button"
                        class="seg-time"
                        onClick={() => props.onSeekTo(seg.segment[0])}
                      >
                        {seg.actionType === 'full'
                          ? 'FULL'
                          : seg.actionType === 'poi'
                            ? formatTime(seg.segment[0])
                            : `${formatTime(seg.segment[0])} - ${formatTime(seg.segment[1])}`}
                      </button>
                    </div>
                    {seg.description && <div class="seg-desc">{seg.description}</div>}
                    <div class="seg-row">
                      <span class="drawer-meta">
                        {seg.actionType} · votes {seg.votes}
                        {seg.locked ? ' · 🔒' : ''}
                      </span>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                          type="button"
                          class="icon-btn"
                          onClick={() => void handleVoteClick(seg.UUID, 'up')}
                        >
                          👍
                        </button>
                        <button
                          type="button"
                          class="icon-btn"
                          onClick={() => void handleVoteClick(seg.UUID, 'down')}
                        >
                          👎
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )
            ) : (
              <>
                <div class="field">
                  <label>{t.actionTypeLabel}</label>
                  <select
                    class="select"
                    value={actionType}
                    onChange={(e) => handleActionChange((e.target as HTMLSelectElement).value as ActionType)}
                  >
                    {ACTION_OPTIONS.map((act) => (
                      <option key={act} value={act}>
                        {t.actions[act]}
                      </option>
                    ))}
                  </select>
                </div>

                <div class="field">
                  <label>{t.categoryLabel}</label>
                  <select
                    class="select"
                    value={category}
                    onChange={(e) => setCategory((e.target as HTMLSelectElement).value)}
                  >
                    {allowedCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {getCategoryLabel(props.locale, cat)}
                        {props.lockedCategories.includes(cat) ? ' 🔒' : ''}
                      </option>
                    ))}
                  </select>
                  {isLocked && <div class="status-banner err">{t.lockedCategoryHint}</div>}
                </div>

                {actionType !== 'full' && (
                  <div class="time-grid">
                    <div class="field">
                      <label>{t.startLabel}</label>
                      <input
                        class="input"
                        value={startText}
                        onInput={(e) => setStartText((e.target as HTMLInputElement).value)}
                      />
                      <button
                        type="button"
                        class="btn secondary"
                        onClick={() => {
                          const cur = formatTime(props.currentTime, true);
                          setStartText(cur);
                          if (actionType === 'poi') setEndText(cur);
                        }}
                      >
                        {t.markStart} ({formatTime(props.currentTime)})
                      </button>
                      <div class="nudge-row">
                        <button type="button" class="nudge-btn" onClick={() => nudgeTime('start', -0.5)}>
                          -0.5s
                        </button>
                        <button type="button" class="nudge-btn" onClick={() => nudgeTime('start', -0.1)}>
                          -0.1s
                        </button>
                        <button type="button" class="nudge-btn" onClick={() => nudgeTime('start', 0.1)}>
                          +0.1s
                        </button>
                        <button type="button" class="nudge-btn" onClick={() => nudgeTime('start', 0.5)}>
                          +0.5s
                        </button>
                      </div>
                    </div>

                    {actionType !== 'poi' && (
                      <div class="field">
                        <label>{t.endLabel}</label>
                        <input
                          class="input"
                          value={endText}
                          onInput={(e) => setEndText((e.target as HTMLInputElement).value)}
                        />
                        <button
                          type="button"
                          class="btn secondary"
                          onClick={() => setEndText(formatTime(props.currentTime, true))}
                        >
                          {t.markEnd} ({formatTime(props.currentTime)})
                        </button>
                        <div class="nudge-row">
                          <button type="button" class="nudge-btn" onClick={() => nudgeTime('end', -0.5)}>
                            -0.5s
                          </button>
                          <button type="button" class="nudge-btn" onClick={() => nudgeTime('end', -0.1)}>
                            -0.1s
                          </button>
                          <button type="button" class="nudge-btn" onClick={() => nudgeTime('end', 0.1)}>
                            +0.1s
                          </button>
                          <button type="button" class="nudge-btn" onClick={() => nudgeTime('end', 0.5)}>
                            +0.5s
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div class="field">
                  <label>{t.descriptionLabel}</label>
                  <input
                    class="input"
                    value={description}
                    placeholder={t.descriptionPlaceholder}
                    maxLength={256}
                    onInput={(e) => setDescription((e.target as HTMLInputElement).value)}
                  />
                </div>

                <button type="button" class="btn secondary" disabled={isLocked} onClick={handleAddDraft}>
                  + {t.addDraft}
                </button>

                {props.drafts.length > 0 && (
                  <>
                    {props.drafts.map((d) => (
                      <div class="seg-card" key={d.id}>
                        <div class="seg-row">
                          <span class="seg-cat">
                            <span class="dot" style={{ background: getCategoryColor(d.category) }} />
                            <span>{getCategoryLabel(props.locale, d.category)}</span>
                          </span>
                          <button
                            type="button"
                            class="btn danger"
                            onClick={() => props.onRemoveDraft(d.id)}
                          >
                            ✕
                          </button>
                        </div>
                        <div class="seg-row">
                          <button
                            type="button"
                            class="seg-time"
                            onClick={() => props.onSeekTo(d.start)}
                          >
                            {d.actionType === 'full'
                              ? 'FULL'
                              : d.actionType === 'poi'
                                ? formatTime(d.start, true)
                                : `${formatTime(d.start, true)} → ${formatTime(d.end, true)}`}
                          </button>
                          <span class="drawer-meta">{d.actionType}</span>
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      class="btn"
                      disabled={submitting}
                      onClick={() => void handleSubmitAll()}
                    >
                      {submitting ? t.submitting : `${t.submitAll} (${props.drafts.length})`}
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
