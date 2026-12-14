import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  findOverlappingSegments,
  formatTime,
  getAllowedCategoriesForAction,
  getCategoryColor,
  parseTimeInput,
  validateDraftSegment,
} from '../core/categories';
import {
  DEFAULT_VIDEO_FPS,
  formatFrameDurationMs,
  MANUAL_FPS_PRESETS,
  stepByFrames,
  type ManualFpsOption,
} from '../core/frame-timing';
import {
  makePreviewKey,
  type NetDurationSummary,
  type PreviewMode,
} from '../core/playback-engine';
import type {
  ActionType,
  DraftSegment,
  SegmentCategory,
  ServiceName,
  SkipSegment,
} from '../core/types';
import { getCategoryLabel, getMessages } from '../i18n';
import type { ChannelInfo } from '../sites/adapter';
import type { LocaleCode } from '../storage/schema';

export interface ActiveToastState {
  id: number;
  kind: 'auto_skipped' | 'unskipped' | 'manual_prompt' | 'muted' | 'info';
  segment?: SkipSegment;
  message?: string;
  /** Auto-hide progress (0..100). Undefined means persistent until leaving segment/closed. */
  remainingPct?: number;
}

export interface ProgressHoverState {
  /** Horizontal percentage within player container (clamped to keep bubble inside frame). */
  xPct: number;
  timeSec: number;
  segments: SkipSegment[];
}

export interface PlayerOverlayProps {
  locale: LocaleCode;
  service: ServiceName;
  siteCategories: readonly SegmentCategory[];
  videoDuration: number;
  currentTime: number;
  detectedFps: number | null;
  netDuration: NetDurationSummary;
  segments: readonly SkipSegment[];
  hiddenSegmentCount: number;
  fullLabels: readonly SkipSegment[];
  primaryPoi: SkipSegment | null;
  activeChapter: SkipSegment | null;
  lockedCategories: readonly SegmentCategory[];
  lockReasons: Readonly<Partial<Record<SegmentCategory, string>>>;
  userVotes: Readonly<Record<string, 'up' | 'down'>>;
  categoryColors: Readonly<Partial<Record<SegmentCategory, string>>>;
  channelInfo: ChannelInfo | null;
  isChannelWhitelisted: boolean;
  sourceNodeName?: string;
  sourceRttMs?: number;
  toast: ActiveToastState | null;
  hoverTooltip: ProgressHoverState | null;
  pendingMarkStart: number | null;
  drawerOpen: boolean;
  initialTab: 'segments' | 'submit';
  drafts: readonly DraftSegment[];
  prefillStart: number | null;
  prefillEnd: number | null;
  previewingKey: string | null;
  verifiedPreviewKeys: readonly string[];
  showFullLabels: boolean;
  onToastHoverChange: (hovered: boolean) => void;
  onCloseToast: () => void;
  onUndoSkip: (uuid: string) => void;
  onReskip: (uuid: string) => void;
  onManualSkip: (uuid: string) => void;
  onUnmute: () => void;
  onSeekTo: (seconds: number) => void;
  onStepSeekTo: (seconds: number, pauseForInspect?: boolean) => void;
  onPreviewTransition: (start: number, end: number, mode?: PreviewMode) => void;
  onVote: (
    uuid: string,
    voteType: 'up' | 'down' | 'undo' | 'category',
    category?: SegmentCategory,
  ) => Promise<{ ok: boolean; error?: string }>;
  onRestoreHidden: () => void;
  onToggleChannelWhitelist: () => void;
  onFinishMark: () => void;
  onCancelMark: () => void;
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
  const [startText, setStartText] = useState('0:00.000');
  const [endText, setEndText] = useState('0:00.000');
  const [fpsChoice, setFpsChoice] = useState<ManualFpsOption>('auto');
  const [description, setDescription] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Per-segment category recategorization UI state (works both in toast & drawer).
  const [toastRecatOpen, setToastRecatOpen] = useState(false);
  const [toastRecatValue, setToastRecatValue] = useState<SegmentCategory>('sponsor');
  const [cardRecatUuid, setCardRecatUuid] = useState<string | null>(null);
  const [cardRecatValue, setCardRecatValue] = useState<SegmentCategory>('sponsor');
  const [dismissedFullLabels, setDismissedFullLabels] = useState(false);

  useEffect(() => {
    setTab(props.initialTab);
  }, [props.initialTab, props.drawerOpen]);

  useEffect(() => {
    setToastRecatOpen(false);
    if (props.toast?.segment) {
      setToastRecatValue(props.toast.segment.category);
    }
  }, [props.toast?.id]);

  useEffect(() => {
    setDismissedFullLabels(false);
  }, [props.fullLabels.length]);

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
      setStartText('0:00.000');
      setEndText('0:00.000');
    } else if (nextAction === 'poi') {
      const cur = formatTime(props.currentTime, true);
      setStartText(cur);
      setEndText(cur);
    }
  };

  const applyQuickPreset = (preset: 'poi' | 'full_sponsor' | 'full_aigc') => {
    if (preset === 'poi') {
      const cur = formatTime(props.currentTime, true);
      setActionType('poi');
      setCategory('poi_highlight');
      setStartText(cur);
      setEndText(cur);
    } else if (preset === 'full_sponsor') {
      setActionType('full');
      setCategory('sponsor');
      setStartText('0:00.000');
      setEndText('0:00.000');
    } else {
      setActionType('full');
      setCategory('aigc_overall');
      setStartText('0:00.000');
      setEndText('0:00.000');
    }
    setFeedback(null);
  };

  const effectiveFps =
    fpsChoice === 'auto' ? (props.detectedFps ?? DEFAULT_VIDEO_FPS) : fpsChoice;

  const nudgeFrame = (which: 'start' | 'end', deltaFrames: number) => {
    const current = parseTimeInput(which === 'start' ? startText : endText) ?? props.currentTime;
    const step = stepByFrames(current, deltaFrames, effectiveFps, props.videoDuration);
    const formatted = formatTime(step.displayTimeSec, true);
    if (actionType === 'poi') {
      setStartText(formatted);
      setEndText(formatted);
    } else if (which === 'start') {
      setStartText(formatted);
    } else {
      setEndText(formatted);
    }
    props.onStepSeekTo(step.seekTimeSec, true);
  };

  const nudgeTime = (which: 'start' | 'end', delta: number) => {
    const current = parseTimeInput(which === 'start' ? startText : endText) ?? props.currentTime;
    const rawNext = Math.max(
      0,
      props.videoDuration > 0 ? Math.min(props.videoDuration, current + delta) : current + delta,
    );
    const clamped = Math.round(rawNext * 1000) / 1000;
    const formatted = formatTime(clamped, true);
    if (actionType === 'poi') {
      setStartText(formatted);
      setEndText(formatted);
    } else if (which === 'start') {
      setStartText(formatted);
    } else {
      setEndText(formatted);
    }
    props.onStepSeekTo(clamped, true);
  };

  const handleTimeInputKeyDown = (which: 'start' | 'end', event: KeyboardEvent) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const dir = event.key === 'ArrowUp' ? 1 : -1;
    if (event.altKey) {
      nudgeTime(which, dir * 0.5);
    } else if (event.shiftKey) {
      nudgeTime(which, dir * 0.1);
    } else {
      nudgeFrame(which, dir);
    }
  };

  const requiresPreview = actionType === 'skip' || actionType === 'mute';
  const previewMode: PreviewMode = actionType === 'mute' ? 'mute' : 'skip';
  const parsedFormStart = actionType === 'full' ? 0 : parseTimeInput(startText);
  const parsedFormEnd =
    actionType === 'full'
      ? 0
      : actionType === 'poi'
        ? parsedFormStart
        : parseTimeInput(endText);
  const hasValidPreviewRange =
    requiresPreview &&
    parsedFormStart !== null &&
    parsedFormEnd !== null &&
    parsedFormEnd - parsedFormStart >= 0.2 &&
    (props.videoDuration <= 0 || parsedFormEnd <= props.videoDuration + 1);
  const currentPreviewKey = hasValidPreviewRange
    ? makePreviewKey(previewMode, parsedFormStart, parsedFormEnd)
    : null;
  const isCurrentPreviewRunning =
    currentPreviewKey !== null && props.previewingKey === currentPreviewKey;
  const isCurrentPreviewVerified =
    !requiresPreview ||
    (currentPreviewKey !== null && props.verifiedPreviewKeys.includes(currentPreviewKey));

  const handlePreviewCurrentForm = () => {
    const start = parseTimeInput(startText);
    const end = parseTimeInput(endText);
    if (start === null || end === null || end - start < 0.2) {
      setFeedback({ ok: false, text: t.validationErrors.invalid_time_range ?? 'Invalid range' });
      return;
    }
    setFeedback(null);
    props.onPreviewTransition(start, end, previewMode);
  };

  const handleAddDraft = () => {
    const start = actionType === 'full' ? 0 : (parseTimeInput(startText) ?? -1);
    const end =
      actionType === 'full'
        ? 0
        : actionType === 'poi'
          ? start
          : (parseTimeInput(endText) ?? -1);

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
    if (requiresPreview && !isCurrentPreviewVerified) {
      setFeedback({ ok: false, text: t.previewRequiredError });
      return;
    }
    props.onAddDraft(draft);
    setDescription('');
    setFeedback(null);
  };

  const handleEditDraft = (draft: DraftSegment) => {
    setActionType(draft.actionType);
    setCategory(draft.category);
    setStartText(formatTime(draft.start, true));
    setEndText(formatTime(draft.end, true));
    setDescription(draft.description);
    props.onRemoveDraft(draft.id);
    setTab('submit');
  };

  const handleVoteClick = async (
    uuid: string,
    voteType: 'up' | 'down' | 'category',
    nextCategory?: SegmentCategory,
  ) => {
    const existing = props.userVotes[uuid];
    const effectiveType: 'up' | 'down' | 'undo' | 'category' =
      (voteType === 'up' && existing === 'up') || (voteType === 'down' && existing === 'down')
        ? 'undo'
        : voteType;
    const res = await props.onVote(uuid, effectiveType, nextCategory);
    setFeedback({
      ok: res.ok,
      text: res.ok
        ? effectiveType === 'undo'
          ? t.voteUndone
          : t.voteRecorded
        : (res.error ?? 'Vote failed'),
    });
    if (res.ok && voteType === 'category') {
      setToastRecatOpen(false);
      setCardRecatUuid(null);
    }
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
  const lockReason = props.lockReasons[category];
  const supportsAigc = props.siteCategories.includes('aigc_overall');
  const colorOf = (cat: SegmentCategory) => getCategoryColor(cat, props.categoryColors);

  const overlapMatches = useMemo(() => {
    if (parsedFormStart === null || parsedFormEnd === null) return [];
    if (actionType !== 'full' && actionType !== 'poi' && parsedFormEnd - parsedFormStart < 0.2) {
      return [];
    }
    return findOverlappingSegments(
      { start: parsedFormStart, end: parsedFormEnd, category, actionType },
      props.segments,
      props.drafts,
    );
  }, [parsedFormStart, parsedFormEnd, category, actionType, props.segments, props.drafts]);

  return (
    <div class="overlay-root">
      {/* Top-left full-video / AIGC badges + active chapter */}
      <div class="top-left-stack">
        {props.showFullLabels &&
          !dismissedFullLabels &&
          props.fullLabels.map((label) => (
            <div class="label-pill" key={label.UUID}>
              <span class="dot" style={{ background: colorOf(label.category) }} />
              <span>{getCategoryLabel(props.locale, label.category)}</span>
              <span class="pill-vote">
                <button
                  type="button"
                  class={`icon-btn ${props.userVotes[label.UUID] === 'up' ? 'voted-up' : ''}`}
                  title={props.userVotes[label.UUID] === 'up' ? t.upvoteActiveTip : 'Upvote'}
                  onClick={() => void handleVoteClick(label.UUID, 'up')}
                >
                  ▲ {label.votes}
                </button>
                <button
                  type="button"
                  class={`icon-btn ${props.userVotes[label.UUID] === 'down' ? 'voted-down' : ''}`}
                  title={props.userVotes[label.UUID] === 'down' ? t.downvoteActiveTip : 'Downvote'}
                  onClick={() => void handleVoteClick(label.UUID, 'down')}
                >
                  ▼
                </button>
                <button
                  type="button"
                  class="icon-btn"
                  title="Hide badge"
                  onClick={() => setDismissedFullLabels(true)}
                >
                  ✕
                </button>
              </span>
            </div>
          ))}

        {props.activeChapter && props.activeChapter.description && (
          <div class="label-pill">
            <span class="dot" style={{ background: colorOf('chapter') }} />
            <span>{props.activeChapter.description}</span>
          </div>
        )}
      </div>

      {/* Progress-bar hover tooltip floating cleanly above seekbar */}
      {props.hoverTooltip && props.hoverTooltip.segments.length > 0 && (
        <div
          class="hover-tooltip"
          style={{ left: `${Math.max(12, Math.min(88, props.hoverTooltip.xPct)).toFixed(2)}%` }}
        >
          {props.hoverTooltip.segments.slice(0, 3).map((seg) => {
            const lenSec = Math.max(0, seg.segment[1] - seg.segment[0]);
            return (
              <div class="hover-row" key={seg.UUID}>
                <span class="dot" style={{ background: colorOf(seg.category) }} />
                <strong>
                  {seg.actionType === 'chapter' && seg.description
                    ? seg.description
                    : getCategoryLabel(props.locale, seg.category)}
                </strong>
                <span class="hover-time">
                  {seg.actionType === 'poi'
                    ? formatTime(seg.segment[0], true)
                    : `${formatTime(seg.segment[0], true)}-${formatTime(seg.segment[1], true)} (${lenSec.toFixed(2)}s)`}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Bottom-right live marking pill + POI shortcut + smart hover-pausing skip toast */}
      <div class={`bottom-right-stack ${props.drawerOpen ? 'shifted' : ''}`}>
        {props.pendingMarkStart !== null && (
          <div class="marking-pill">
            <span class="rec-dot" />
            <strong>{t.markingLiveTitle}</strong>
            <span class="toast-sub">
              {formatTime(Math.min(props.pendingMarkStart, props.currentTime), true)} →{' '}
              {formatTime(Math.max(props.pendingMarkStart, props.currentTime), true)}
            </span>
            <button type="button" class="btn accent" onClick={props.onFinishMark}>
              {t.finishMarkBtn}
            </button>
            <button type="button" class="btn ghost" onClick={props.onCancelMark}>
              {t.cancelBtn}
            </button>
          </div>
        )}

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
          <div
            class="toast"
            onMouseEnter={() => props.onToastHoverChange(true)}
            onMouseLeave={() => props.onToastHoverChange(false)}
          >
            <div class="toast-main">
              <span
                class="toast-accent"
                style={{
                  background: props.toast.segment
                    ? colorOf(props.toast.segment.category)
                    : '#38bdf8',
                }}
              />
              <div class="toast-body">
                <div class="toast-title">
                  {props.toast.kind === 'auto_skipped' && props.toast.segment
                    ? t.skippedNotice(getCategoryLabel(props.locale, props.toast.segment.category))
                    : props.toast.kind === 'unskipped' && props.toast.segment
                      ? t.unskippedNotice(
                          getCategoryLabel(props.locale, props.toast.segment.category),
                        )
                      : props.toast.kind === 'manual_prompt' && props.toast.segment
                        ? t.manualSkipPrompt(
                            getCategoryLabel(props.locale, props.toast.segment.category),
                          )
                        : props.toast.kind === 'muted' && props.toast.segment
                          ? t.mutedNotice(
                              getCategoryLabel(props.locale, props.toast.segment.category),
                            )
                          : props.toast.message}
                </div>
                {props.toast.segment && (
                  <div class="toast-sub">
                    {formatTime(props.toast.segment.segment[0], true)} →{' '}
                    {formatTime(props.toast.segment.segment[1], true)} (
                    {Math.max(
                      0,
                      props.toast.segment.segment[1] - props.toast.segment.segment[0],
                    ).toFixed(2)}
                    s)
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
                      class={`icon-btn ${props.userVotes[props.toast.segment.UUID] === 'up' ? 'voted-up' : ''}`}
                      title={
                        props.userVotes[props.toast.segment.UUID] === 'up'
                          ? t.upvoteActiveTip
                          : 'Upvote'
                      }
                      onClick={() => void handleVoteClick(props.toast!.segment!.UUID, 'up')}
                    >
                      👍
                    </button>
                    <button
                      type="button"
                      class={`icon-btn ${props.userVotes[props.toast.segment.UUID] === 'down' ? 'voted-down' : ''}`}
                      title={
                        props.userVotes[props.toast.segment.UUID] === 'down'
                          ? t.downvoteActiveTip
                          : 'Downvote & revert'
                      }
                      onClick={() => void handleVoteClick(props.toast!.segment!.UUID, 'down')}
                    >
                      👎
                    </button>
                    <button
                      type="button"
                      class="icon-btn"
                      title={t.recategorizeBtn}
                      onClick={() => setToastRecatOpen((v) => !v)}
                    >
                      🏷️
                    </button>
                  </>
                )}

                {props.toast.kind === 'unskipped' && props.toast.segment && (
                  <button
                    type="button"
                    class="btn"
                    onClick={() => props.onReskip(props.toast!.segment!.UUID)}
                  >
                    {t.reskip}
                  </button>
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

            {toastRecatOpen && props.toast.segment && (
              <div class="toast-recat">
                <select
                  class="select"
                  value={toastRecatValue}
                  onChange={(e) => setToastRecatValue((e.target as HTMLSelectElement).value)}
                >
                  {props.siteCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {getCategoryLabel(props.locale, cat)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  class="btn"
                  onClick={() =>
                    void handleVoteClick(props.toast!.segment!.UUID, 'category', toastRecatValue)
                  }
                >
                  {t.applyCategoryBtn}
                </button>
              </div>
            )}

            {props.toast.remainingPct !== undefined && (
              <div class="toast-progress-track">
                <div
                  class="toast-progress-fill"
                  style={{
                    width: `${Math.max(0, Math.min(100, props.toast.remainingPct))}%`,
                    background: props.toast.segment
                      ? colorOf(props.toast.segment.category)
                      : '#38bdf8',
                  }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right-side segment inspector & submission drawer */}
      {props.drawerOpen && (
        <aside class="drawer" onKeyDown={(e) => e.stopPropagation()}>
          <header class="drawer-header">
            <div class="drawer-brand">
              <div>
                <strong>bsb-mesh · {props.service}</strong>
                {props.isChannelWhitelisted ? (
                  <span class="net-pill" style={{ background: 'rgba(245, 158, 11, 0.2)', color: '#fde68a' }}>
                    {t.whitelistedBadge}
                  </span>
                ) : (
                  props.netDuration.autoSkippedSeconds >= 1 && (
                    <span class="net-pill">
                      {t.netDurationSummary(
                        formatTime(props.netDuration.netDuration),
                        formatTime(props.netDuration.autoSkippedSeconds),
                      )}
                    </span>
                  )
                )}
              </div>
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

          {props.channelInfo && (
            <div class="channel-bar">
              <span class="channel-name" title={props.channelInfo.name}>
                👤 {props.channelInfo.name}
              </span>
              <button
                type="button"
                class={`whitelist-chip ${props.isChannelWhitelisted ? 'active' : ''}`}
                onClick={props.onToggleChannelWhitelist}
              >
                {props.isChannelWhitelisted
                  ? `★ ${t.whitelistedChannelBtn}`
                  : `☆ ${t.whitelistChannelBtn}`}
              </button>
            </div>
          )}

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
              <>
                {props.segments.length === 0 ? (
                  <div class="empty-state">{t.noSegmentsFound}</div>
                ) : (
                  props.segments.map((seg) => {
                    const isRecat = cardRecatUuid === seg.UUID;
                    const lenSec = Math.max(0, seg.segment[1] - seg.segment[0]);
                    return (
                      <div class="seg-card" key={seg.UUID}>
                        <div class="seg-row">
                          <span class="seg-cat">
                            <span class="dot" style={{ background: colorOf(seg.category) }} />
                            <span>{getCategoryLabel(props.locale, seg.category)}</span>
                          </span>
                          <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                            <button
                              type="button"
                              class="seg-time"
                              onClick={() => props.onSeekTo(seg.segment[0])}
                            >
                              {seg.actionType === 'full'
                                ? 'FULL'
                                : seg.actionType === 'poi'
                                  ? formatTime(seg.segment[0], true)
                                  : `${formatTime(seg.segment[0], true)} - ${formatTime(seg.segment[1], true)}`}
                            </button>
                            {(seg.actionType === 'skip' || seg.actionType === 'mute') && (
                              <button
                                type="button"
                                class="icon-btn"
                                title={seg.actionType === 'mute' ? t.previewMute : t.previewSkip}
                                onClick={() =>
                                  props.onPreviewTransition(
                                    seg.segment[0],
                                    seg.segment[1],
                                    seg.actionType === 'mute' ? 'mute' : 'skip',
                                  )
                                }
                              >
                                ▶
                              </button>
                            )}
                          </div>
                        </div>
                        {seg.description && <div class="seg-desc">{seg.description}</div>}
                        <div class="seg-row">
                          <span class="drawer-meta">
                            {seg.actionType}
                            {lenSec > 0 ? ` · ${lenSec.toFixed(2)}s` : ''} · votes {seg.votes}
                            {seg.locked ? ' · 🔒' : ''}
                          </span>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            <button
                              type="button"
                              class={`icon-btn ${props.userVotes[seg.UUID] === 'up' ? 'voted-up' : ''}`}
                              title={
                                props.userVotes[seg.UUID] === 'up' ? t.upvoteActiveTip : 'Upvote'
                              }
                              onClick={() => void handleVoteClick(seg.UUID, 'up')}
                            >
                              👍
                            </button>
                            <button
                              type="button"
                              class={`icon-btn ${props.userVotes[seg.UUID] === 'down' ? 'voted-down' : ''}`}
                              title={
                                props.userVotes[seg.UUID] === 'down'
                                  ? t.downvoteActiveTip
                                  : 'Downvote & hide'
                              }
                              onClick={() => void handleVoteClick(seg.UUID, 'down')}
                            >
                              👎
                            </button>
                            <button
                              type="button"
                              class="icon-btn"
                              title={t.recategorizeBtn}
                              onClick={() => {
                                setCardRecatUuid(isRecat ? null : seg.UUID);
                                setCardRecatValue(seg.category);
                              }}
                            >
                              🏷️
                            </button>
                          </div>
                        </div>
                        {isRecat && (
                          <div class="toast-recat">
                            <select
                              class="select"
                              value={cardRecatValue}
                              onChange={(e) =>
                                setCardRecatValue((e.target as HTMLSelectElement).value)
                              }
                            >
                              {props.siteCategories.map((cat) => (
                                <option key={cat} value={cat}>
                                  {getCategoryLabel(props.locale, cat)}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              class="btn"
                              onClick={() =>
                                void handleVoteClick(seg.UUID, 'category', cardRecatValue)
                              }
                            >
                              {t.applyCategoryBtn}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}

                {props.hiddenSegmentCount > 0 && (
                  <div class="hidden-bar">
                    <span>{t.hiddenCountLabel(props.hiddenSegmentCount)}</span>
                    <button type="button" class="icon-btn" onClick={props.onRestoreHidden}>
                      {t.restoreAllBtn}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <div class="quick-presets">
                  <button
                    type="button"
                    class="preset-chip"
                    onClick={() => applyQuickPreset('poi')}
                  >
                    {t.quickPoiBtn}
                  </button>
                  <button
                    type="button"
                    class="preset-chip"
                    onClick={() => applyQuickPreset('full_sponsor')}
                  >
                    {t.quickFullSponsorBtn}
                  </button>
                  {supportsAigc && (
                    <button
                      type="button"
                      class="preset-chip"
                      onClick={() => applyQuickPreset('full_aigc')}
                    >
                      {t.quickFullAigcBtn}
                    </button>
                  )}
                </div>

                <div class="field">
                  <label>{t.actionTypeLabel}</label>
                  <select
                    class="select"
                    value={actionType}
                    onChange={(e) =>
                      handleActionChange((e.target as HTMLSelectElement).value as ActionType)
                    }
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
                  {isLocked && (
                    <div class="status-banner err">
                      {lockReason ? t.lockedCategoryWithReason(lockReason) : t.lockedCategoryHint}
                    </div>
                  )}
                </div>

                {actionType !== 'full' && (
                  <>
                    <div class="precision-bar">
                      <span class="precision-now">
                        <span class="drawer-meta">{t.currentFrameLabel}</span>
                        <span class="precision-time">{formatTime(props.currentTime, true)}</span>
                      </span>
                      <span class="precision-fps-group">
                        <span class="precision-step-hint">
                          {formatFrameDurationMs(effectiveFps)}
                        </span>
                        <select
                          class="fps-select"
                          value={String(fpsChoice)}
                          onChange={(e) => {
                            const val = (e.target as HTMLSelectElement).value;
                            setFpsChoice(
                              val === 'auto'
                                ? 'auto'
                                : (Number(val) as (typeof MANUAL_FPS_PRESETS)[number]),
                            );
                          }}
                        >
                          <option value="auto">
                            {t.frameRateAutoOption(
                              props.detectedFps ?? DEFAULT_VIDEO_FPS,
                              props.detectedFps !== null,
                            )}
                          </option>
                          {MANUAL_FPS_PRESETS.map((fps) => (
                            <option key={fps} value={String(fps)}>
                              {fps} fps
                            </option>
                          ))}
                        </select>
                      </span>
                    </div>

                    <div class="time-grid">
                      <div class="field">
                        <label>
                          <span>{t.startLabel}</span>
                          <button
                            type="button"
                            class="icon-btn"
                            title={t.seekToBoundaryTooltip}
                            onClick={() => {
                              const s = parseTimeInput(startText);
                              if (s !== null) props.onStepSeekTo(s, true);
                            }}
                          >
                            ↦
                          </button>
                        </label>
                        <input
                          class="input time-input"
                          value={startText}
                          onInput={(e) => setStartText((e.target as HTMLInputElement).value)}
                          onKeyDown={(e) => handleTimeInputKeyDown('start', e)}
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
                          {t.markStart}
                        </button>
                        <div class="frame-nudge-row">
                          <button
                            type="button"
                            class="frame-btn"
                            title={t.frameStepTooltip}
                            onClick={() => nudgeFrame('start', -1)}
                          >
                            {t.frameStepPrevBtn}
                          </button>
                          <button
                            type="button"
                            class="frame-btn"
                            title={t.frameStepTooltip}
                            onClick={() => nudgeFrame('start', 1)}
                          >
                            {t.frameStepNextBtn}
                          </button>
                        </div>
                        <div class="nudge-row">
                          <button
                            type="button"
                            class="nudge-btn"
                            onClick={() => nudgeTime('start', -0.5)}
                          >
                            -0.5s
                          </button>
                          <button
                            type="button"
                            class="nudge-btn"
                            onClick={() => nudgeTime('start', -0.1)}
                          >
                            -0.1s
                          </button>
                          <button
                            type="button"
                            class="nudge-btn"
                            onClick={() => nudgeTime('start', 0.1)}
                          >
                            +0.1s
                          </button>
                          <button
                            type="button"
                            class="nudge-btn"
                            onClick={() => nudgeTime('start', 0.5)}
                          >
                            +0.5s
                          </button>
                        </div>
                      </div>

                      {actionType !== 'poi' && (
                        <div class="field">
                          <label>
                            <span>{t.endLabel}</span>
                            <button
                              type="button"
                              class="icon-btn"
                              title={t.seekToBoundaryTooltip}
                              onClick={() => {
                                const e = parseTimeInput(endText);
                                if (e !== null) props.onStepSeekTo(e, true);
                              }}
                            >
                              ↦
                            </button>
                          </label>
                          <input
                            class="input time-input"
                            value={endText}
                            onInput={(e) => setEndText((e.target as HTMLInputElement).value)}
                            onKeyDown={(e) => handleTimeInputKeyDown('end', e)}
                          />
                          <button
                            type="button"
                            class="btn secondary"
                            onClick={() => setEndText(formatTime(props.currentTime, true))}
                          >
                            {t.markEnd}
                          </button>
                          <div class="frame-nudge-row">
                            <button
                              type="button"
                              class="frame-btn"
                              title={t.frameStepTooltip}
                              onClick={() => nudgeFrame('end', -1)}
                            >
                              {t.frameStepPrevBtn}
                            </button>
                            <button
                              type="button"
                              class="frame-btn"
                              title={t.frameStepTooltip}
                              onClick={() => nudgeFrame('end', 1)}
                            >
                              {t.frameStepNextBtn}
                            </button>
                          </div>
                          <div class="nudge-row">
                            <button
                              type="button"
                              class="nudge-btn"
                              onClick={() => nudgeTime('end', -0.5)}
                            >
                              -0.5s
                            </button>
                            <button
                              type="button"
                              class="nudge-btn"
                              onClick={() => nudgeTime('end', -0.1)}
                            >
                              -0.1s
                            </button>
                            <button
                              type="button"
                              class="nudge-btn"
                              onClick={() => nudgeTime('end', 0.1)}
                            >
                              +0.1s
                            </button>
                            <button
                              type="button"
                              class="nudge-btn"
                              onClick={() => nudgeTime('end', 0.5)}
                            >
                              +0.5s
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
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

                {overlapMatches.length > 0 && (
                  <div class="overlap-warning">
                    <strong>⚠ {t.overlapWarningTitle}：</strong>
                    {overlapMatches.slice(0, 2).map((m, idx) => (
                      <div key={idx}>
                        [{m.source === 'community' ? t.overlapCommunitySource : t.overlapDraftSource}]{' '}
                        {getCategoryLabel(props.locale, m.category)} ·{' '}
                        {m.actionType === 'full'
                          ? 'FULL'
                          : m.actionType === 'poi'
                            ? formatTime(m.start, true)
                            : `${formatTime(m.start, true)} → ${formatTime(m.end, true)}`}
                      </div>
                    ))}
                  </div>
                )}

                {requiresPreview && (
                  <div
                    class={`preview-gate ${
                      !hasValidPreviewRange
                        ? 'muted'
                        : isCurrentPreviewRunning
                          ? 'running'
                          : isCurrentPreviewVerified
                            ? 'verified'
                            : 'pending'
                    }`}
                  >
                    {!hasValidPreviewRange
                      ? t.previewGateNeedRange
                      : isCurrentPreviewRunning
                        ? t.previewGateRunning
                        : isCurrentPreviewVerified
                          ? t.previewGateVerified
                          : t.previewGatePending}
                  </div>
                )}

                <div class="action-pair">
                  {requiresPreview ? (
                    <button
                      type="button"
                      class={`btn ${isCurrentPreviewVerified ? 'accent' : ''}`}
                      disabled={!hasValidPreviewRange}
                      onClick={handlePreviewCurrentForm}
                    >
                      ▶ {previewMode === 'mute' ? t.previewMute : t.previewSkip} (-2s)
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    class={`btn ${requiresPreview && !isCurrentPreviewVerified ? 'secondary' : ''}`}
                    disabled={isLocked || (requiresPreview && !isCurrentPreviewVerified)}
                    title={
                      requiresPreview && !isCurrentPreviewVerified ? t.previewRequiredError : undefined
                    }
                    onClick={handleAddDraft}
                  >
                    + {t.addDraft}
                  </button>
                </div>

                {props.drafts.length > 0 && (
                  <>
                    {props.drafts.map((d) => (
                      <div class="seg-card" key={d.id}>
                        <div class="seg-row">
                          <span class="seg-cat">
                            <span class="dot" style={{ background: colorOf(d.category) }} />
                            <span>{getCategoryLabel(props.locale, d.category)}</span>
                          </span>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            {(d.actionType === 'skip' || d.actionType === 'mute') && (
                              <button
                                type="button"
                                class="icon-btn"
                                title={d.actionType === 'mute' ? t.previewMute : t.previewSkip}
                                onClick={() =>
                                  props.onPreviewTransition(
                                    d.start,
                                    d.end,
                                    d.actionType === 'mute' ? 'mute' : 'skip',
                                  )
                                }
                              >
                                ▶
                              </button>
                            )}
                            <button
                              type="button"
                              class="icon-btn"
                              title={t.editBtn}
                              onClick={() => handleEditDraft(d)}
                            >
                              ✎
                            </button>
                            <button
                              type="button"
                              class="btn danger"
                              onClick={() => props.onRemoveDraft(d.id)}
                            >
                              ✕
                            </button>
                          </div>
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
