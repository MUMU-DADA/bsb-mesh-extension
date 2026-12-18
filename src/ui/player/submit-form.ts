/**
 * The state of the submit form. It lives above the panel, so that what the user typed is still
 * there after they closed the panel to look at the video.
 */
import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  findOverlappingSegments,
  formatTime,
  getAllowedCategoriesForAction,
  parseTimeInput,
  validateDraftSegment,
} from '../../core/categories';
import {
  DEFAULT_VIDEO_FPS,
  stepByFrames,
  type ManualFpsOption,
} from '../../core/frame-timing';
import { makePreviewKey, type PreviewMode } from '../../core/playback-engine';
import type {
  ActionType,
  DraftSegment,
  SegmentCategory,
  ServiceName,
  SkipSegment,
} from '../../core/types';
import type { MessageCatalog } from '../../i18n';

export interface SubmitFormInput {
  service: ServiceName;
  siteCategories: readonly SegmentCategory[];
  videoDuration: number;
  currentTime: number;
  detectedFps: number | null;
  segments: readonly SkipSegment[];
  drafts: readonly DraftSegment[];
  lockedCategories: readonly SegmentCategory[];
  lockReasons: Readonly<Partial<Record<SegmentCategory, string>>>;
  prefillStart: number | null;
  prefillEnd: number | null;
  previewingKey: string | null;
  verifiedPreviewKeys: readonly string[];
  onStepSeekTo: (seconds: number, pauseForInspect?: boolean) => void;
  onPreviewTransition: (start: number, end: number, mode?: PreviewMode) => void;
  onAddDraft: (draft: DraftSegment) => void;
  onRemoveDraft: (id: string) => void;
}

export type Feedback = { ok: boolean; text: string } | null;
export type Edge = 'start' | 'end';
export type QuickPreset = 'highlight' | 'wholeSponsor' | 'wholeAi';
export type GateState = 'needRange' | 'pending' | 'running' | 'done';

export function useSubmitForm(
  input: SubmitFormInput,
  t: MessageCatalog,
  setFeedback: (feedback: Feedback) => void,
) {
  const [actionType, setActionType] = useState<ActionType>('skip');
  const [category, setCategory] = useState<SegmentCategory>('sponsor');
  const [startText, setStartText] = useState('0:00.000');
  const [endText, setEndText] = useState('0:00.000');
  const [fpsChoice, setFpsChoice] = useState<ManualFpsOption>('auto');
  const [description, setDescription] = useState('');

  // A mark made in the player arrives here as start and end.
  useEffect(() => {
    if (input.prefillStart !== null) setStartText(formatTime(input.prefillStart, true));
    if (input.prefillEnd !== null) setEndText(formatTime(input.prefillEnd, true));
  }, [input.prefillStart, input.prefillEnd]);

  const allowedCategories = useMemo(
    () => getAllowedCategoriesForAction(input.service, actionType, input.siteCategories),
    [input.service, actionType, input.siteCategories],
  );

  useEffect(() => {
    if (allowedCategories.length > 0 && !allowedCategories.includes(category)) {
      setCategory(allowedCategories[0]!);
    }
  }, [allowedCategories, category]);

  const now = () => formatTime(input.currentTime, true);
  const effectiveFps = fpsChoice === 'auto' ? (input.detectedFps ?? DEFAULT_VIDEO_FPS) : fpsChoice;

  const changeAction = (next: ActionType) => {
    setActionType(next);
    if (next === 'full') {
      setStartText('0:00.000');
      setEndText('0:00.000');
    } else if (next === 'poi') {
      setStartText(now());
      setEndText(now());
    }
  };

  const applyPreset = (preset: QuickPreset) => {
    if (preset === 'highlight') {
      setActionType('poi');
      setCategory('poi_highlight');
      setStartText(now());
      setEndText(now());
    } else {
      setActionType('full');
      setCategory(preset === 'wholeSponsor' ? 'sponsor' : 'aigc_overall');
      setStartText('0:00.000');
      setEndText('0:00.000');
    }
    setFeedback(null);
  };

  /** Writes a time into one edge; a highlight has only one time, so both follow. */
  const setEdge = (which: Edge, text: string) => {
    if (actionType === 'poi') {
      setStartText(text);
      setEndText(text);
    } else if (which === 'start') {
      setStartText(text);
    } else {
      setEndText(text);
    }
  };

  const edgeTime = (which: Edge) =>
    parseTimeInput(which === 'start' ? startText : endText) ?? input.currentTime;

  const nudgeFrame = (which: Edge, frames: number) => {
    const step = stepByFrames(edgeTime(which), frames, effectiveFps, input.videoDuration);
    setEdge(which, formatTime(step.displayTimeSec, true));
    input.onStepSeekTo(step.seekTimeSec, true);
  };

  const nudgeTime = (which: Edge, delta: number) => {
    const moved = edgeTime(which) + delta;
    const capped = input.videoDuration > 0 ? Math.min(input.videoDuration, moved) : moved;
    const next = Math.round(Math.max(0, capped) * 1000) / 1000;
    setEdge(which, formatTime(next, true));
    input.onStepSeekTo(next, true);
  };

  const onTimeKeyDown = (which: Edge, event: KeyboardEvent) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const direction = event.key === 'ArrowUp' ? 1 : -1;
    if (event.altKey) {
      nudgeTime(which, direction * 0.5);
    } else if (event.shiftKey) {
      nudgeTime(which, direction * 0.1);
    } else {
      nudgeFrame(which, direction);
    }
  };

  const showEdge = (which: Edge) => {
    const at = parseTimeInput(which === 'start' ? startText : endText);
    if (at !== null) input.onStepSeekTo(at, true);
  };

  // A skip or a mute has to be tried once before it can be added: a cut that is off by half a
  // second is the most common mistake.
  const needsTry = actionType === 'skip' || actionType === 'mute';
  const previewMode: PreviewMode = actionType === 'mute' ? 'mute' : 'skip';
  const start = actionType === 'full' ? 0 : parseTimeInput(startText);
  const end = actionType === 'full' ? 0 : actionType === 'poi' ? start : parseTimeInput(endText);
  const rangeOk =
    needsTry &&
    start !== null &&
    end !== null &&
    end - start >= 0.2 &&
    (input.videoDuration <= 0 || end <= input.videoDuration + 1);
  const previewKey = rangeOk ? makePreviewKey(previewMode, start, end) : null;
  const trying = previewKey !== null && input.previewingKey === previewKey;
  const tried = !needsTry || (previewKey !== null && input.verifiedPreviewKeys.includes(previewKey));
  const gate: GateState | null = !needsTry
    ? null
    : !rangeOk
      ? 'needRange'
      : trying
        ? 'running'
        : tried
          ? 'done'
          : 'pending';

  const tryIt = () => {
    const from = parseTimeInput(startText);
    const to = parseTimeInput(endText);
    if (from === null || to === null || to - from < 0.2) {
      setFeedback({ ok: false, text: t.validationErrors.invalid_time_range ?? '' });
      return;
    }
    setFeedback(null);
    input.onPreviewTransition(from, to, previewMode);
  };

  const add = () => {
    const from = actionType === 'full' ? 0 : (parseTimeInput(startText) ?? -1);
    const to =
      actionType === 'full' ? 0 : actionType === 'poi' ? from : (parseTimeInput(endText) ?? -1);
    const draft: DraftSegment = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      start: from,
      end: to,
      category,
      actionType,
      description: description.trim(),
    };
    const check = validateDraftSegment(input.service, draft, input.videoDuration);
    if (!check.valid) {
      const reason = check.reason ?? '';
      setFeedback({ ok: false, text: t.validationErrors[reason] ?? reason });
      return;
    }
    if (needsTry && !tried) {
      setFeedback({ ok: false, text: t.player.previewFirst });
      return;
    }
    input.onAddDraft(draft);
    setDescription('');
    setFeedback(null);
  };

  /** Takes a waiting segment back into the form. */
  const edit = (draft: DraftSegment) => {
    setActionType(draft.actionType);
    setCategory(draft.category);
    setStartText(formatTime(draft.start, true));
    setEndText(formatTime(draft.end, true));
    setDescription(draft.description);
    input.onRemoveDraft(draft.id);
  };

  const overlaps = useMemo(() => {
    if (start === null || end === null) return [];
    if (actionType !== 'full' && actionType !== 'poi' && end - start < 0.2) return [];
    return findOverlappingSegments(
      { start, end, category, actionType },
      input.segments,
      input.drafts,
    );
  }, [start, end, category, actionType, input.segments, input.drafts]);

  return {
    actionType,
    category,
    startText,
    endText,
    fpsChoice,
    description,
    allowedCategories,
    effectiveFps,
    needsTry,
    previewMode,
    rangeOk,
    tried,
    gate,
    overlaps,
    locked: input.lockedCategories.includes(category),
    lockReason: input.lockReasons[category],
    setCategory,
    setStartText,
    setEndText,
    setFpsChoice,
    setDescription,
    changeAction,
    applyPreset,
    setEdgeToNow: (which: Edge) => setEdge(which, now()),
    nudgeFrame,
    nudgeTime,
    onTimeKeyDown,
    showEdge,
    tryIt,
    add,
    edit,
  };
}

export type SubmitForm = ReturnType<typeof useSubmitForm>;
