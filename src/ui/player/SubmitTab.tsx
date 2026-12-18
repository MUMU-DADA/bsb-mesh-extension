/** The "submit" side of the panel: describe a segment, try it, put it on the list, send the list. */
import { formatTime, getCategoryColor } from '../../core/categories';
import {
  DEFAULT_VIDEO_FPS,
  formatFrameDurationMs,
  MANUAL_FPS_PRESETS,
} from '../../core/frame-timing';
import type { PreviewMode } from '../../core/playback-engine';
import type { ActionType, DraftSegment, SegmentCategory } from '../../core/types';
import { getCategoryLabel, type MessageCatalog } from '../../i18n';
import type { LocaleSetting } from '../../storage/schema';
import { Icon } from '../kit';
import { IconButton, lengthText, spanText } from './parts';
import type { Edge, GateState, SubmitForm } from './submit-form';

const KINDS: readonly ActionType[] = ['skip', 'mute', 'poi', 'full', 'chapter'];
const STEPS: readonly number[] = [-0.5, -0.1, 0.1, 0.5];

function gateText(t: MessageCatalog, gate: GateState): string {
  const p = t.player;
  return gate === 'needRange'
    ? p.gateNeedRange
    : gate === 'running'
      ? p.gateRunning
      : gate === 'done'
        ? p.gateDone
        : p.gatePending;
}

export function SubmitTab(props: {
  t: MessageCatalog;
  locale: LocaleSetting;
  form: SubmitForm;
  currentTime: number;
  detectedFps: number | null;
  showAiPreset: boolean;
  lockedCategories: readonly SegmentCategory[];
  categoryColors: Readonly<Partial<Record<SegmentCategory, string>>>;
  drafts: readonly DraftSegment[];
  submitting: boolean;
  onSeekTo: (seconds: number) => void;
  onPreviewTransition: (start: number, end: number, mode?: PreviewMode) => void;
  onEditDraft: (draft: DraftSegment) => void;
  onRemoveDraft: (id: string) => void;
  onSubmit: () => void;
}) {
  const { t, form } = props;
  const p = t.player;
  const label = (cat: SegmentCategory) => getCategoryLabel(props.locale, cat);
  const isChapter = form.actionType === 'chapter';

  const edge = (which: Edge) => (
    <div class="field">
      <div class="field-label">
        <span>{which === 'start' ? p.start : p.end}</span>
        <IconButton icon="target" title={p.goThere} onClick={() => form.showEdge(which)} />
      </div>
      <input
        class="in mono"
        value={which === 'start' ? form.startText : form.endText}
        aria-label={which === 'start' ? p.start : p.end}
        onInput={(e) =>
          (which === 'start' ? form.setStartText : form.setEndText)(
            (e.target as HTMLInputElement).value,
          )
        }
        onKeyDown={(e) => form.onTimeKeyDown(which, e)}
      />
      <button type="button" class="b" onClick={() => form.setEdgeToNow(which)}>
        {p.setToNow}
      </button>
      <div class="steps">
        <button type="button" class="step" title={p.frameTip} onClick={() => form.nudgeFrame(which, -1)}>
          {p.frameBack}
        </button>
        <button type="button" class="step" title={p.frameTip} onClick={() => form.nudgeFrame(which, 1)}>
          {p.frameForward}
        </button>
      </div>
      <div class="steps four">
        {STEPS.map((step) => (
          <button type="button" class="step" key={step} onClick={() => form.nudgeTime(which, step)}>
            {step > 0 ? '+' : '−'}
            {Math.abs(step)}s
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <div class="chips">
        <button type="button" class="chip" onClick={() => form.applyPreset('highlight')}>
          <Icon name="bolt" size={12} />
          {p.quickHighlight}
        </button>
        <button type="button" class="chip" onClick={() => form.applyPreset('wholeSponsor')}>
          {p.quickWholeSponsor}
        </button>
        {props.showAiPreset && (
          <button type="button" class="chip" onClick={() => form.applyPreset('wholeAi')}>
            {p.quickWholeAi}
          </button>
        )}
      </div>

      <div class="pair">
        <div class="field">
          <div class="field-label">{p.kind}</div>
          <select
            class="sel"
            value={form.actionType}
            onChange={(e) => form.changeAction((e.target as HTMLSelectElement).value as ActionType)}
          >
            {KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t.actions[kind]}
              </option>
            ))}
          </select>
        </div>
        <div class="field">
          <div class="field-label">{p.category}</div>
          <select
            class="sel"
            value={form.category}
            onChange={(e) => form.setCategory((e.target as HTMLSelectElement).value)}
          >
            {form.allowedCategories.map((cat) => (
              <option key={cat} value={cat}>
                {label(cat)}
                {props.lockedCategories.includes(cat) ? ` (${p.locked})` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {form.locked && (
        <div class="banner err">
          <Icon name="lock" />
          <span>{form.lockReason ? p.lockedCategoryBecause(form.lockReason) : p.lockedCategory}</span>
        </div>
      )}

      {form.actionType !== 'full' && (
        <>
          <div class="now">
            <span class="now-label">{p.position}</span>
            <span class="now-time">{formatTime(props.currentTime, true)}</span>
            <select
              class="sel"
              value={String(form.fpsChoice)}
              title={p.oneFrame(formatFrameDurationMs(form.effectiveFps))}
              onChange={(e) => {
                const value = (e.target as HTMLSelectElement).value;
                form.setFpsChoice(
                  value === 'auto' ? 'auto' : (Number(value) as (typeof MANUAL_FPS_PRESETS)[number]),
                );
              }}
            >
              <option value="auto">
                {p.fpsAuto(props.detectedFps ?? DEFAULT_VIDEO_FPS, props.detectedFps !== null)}
              </option>
              {MANUAL_FPS_PRESETS.map((fps) => (
                <option key={fps} value={String(fps)}>
                  {p.fps(fps)}
                </option>
              ))}
            </select>
          </div>
          <div class={`pair${form.actionType === 'poi' ? ' one' : ''}`}>
            {edge('start')}
            {form.actionType !== 'poi' && edge('end')}
          </div>
        </>
      )}

      <div class="field">
        <div class="field-label">{isChapter ? p.chapterTitle : p.note}</div>
        <input
          class="in"
          value={form.description}
          placeholder={isChapter ? p.chapterTitlePlaceholder : p.notePlaceholder}
          maxLength={256}
          onInput={(e) => form.setDescription((e.target as HTMLInputElement).value)}
        />
      </div>

      {form.overlaps.length > 0 && (
        <div class="banner warn">
          <Icon name="warn" />
          <span>
            {p.overlap}
            {form.overlaps.slice(0, 2).map((m, index) => (
              <div key={index} class="num">
                {m.source === 'community' ? p.overlapCommunity : p.overlapDraft} · {label(m.category)}
                {m.actionType === 'full'
                  ? ` · ${t.actions.full}`
                  : ` · ${spanText(m.actionType, m.start, m.end)}`}
              </div>
            ))}
          </span>
        </div>
      )}

      {form.gate && (
        <div
          class={`banner ${form.gate === 'done' ? 'ok' : form.gate === 'running' ? 'run' : form.gate === 'pending' ? 'warn' : 'info'}`}
        >
          <Icon name={form.gate === 'done' ? 'check' : form.gate === 'running' ? 'play' : 'info'} />
          <span>{gateText(t, form.gate)}</span>
        </div>
      )}

      <div class={`actions${form.needsTry ? '' : ' one'}`}>
        {form.needsTry && (
          <button
            type="button"
            class={`b${form.tried ? '' : ' pri'}`}
            disabled={!form.rangeOk}
            onClick={form.tryIt}
          >
            <Icon name="play" size={13} />
            {form.previewMode === 'mute' ? p.previewMute : p.previewSkip}
          </button>
        )}
        <button
          type="button"
          class={`b${form.tried ? ' pri' : ''}`}
          disabled={form.locked || (form.needsTry && !form.tried)}
          title={form.needsTry && !form.tried ? p.previewFirst : undefined}
          onClick={form.add}
        >
          <Icon name="plus" size={13} />
          {p.addToList}
        </button>
      </div>

      {props.drafts.length > 0 && (
        <>
          <div class="list-title">{p.listTitle(props.drafts.length)}</div>
          {props.drafts.map((draft) => {
            const span = spanText(draft.actionType, draft.start, draft.end);
            const length = lengthText(t, draft.start, draft.end);
            return (
              <div class="seg" key={draft.id}>
                <div class="seg-top">
                  <span
                    class="dot"
                    style={{ background: getCategoryColor(draft.category, props.categoryColors) }}
                  />
                  <span class="seg-name">{label(draft.category)}</span>
                  {draft.actionType !== 'skip' && <span class="kind">{t.actions[draft.actionType]}</span>}
                  <span class="seg-gap" />
                  {span && (
                    <button
                      type="button"
                      class="time"
                      title={p.seekTo}
                      onClick={() => props.onSeekTo(draft.start)}
                    >
                      {span}
                    </button>
                  )}
                </div>
                {draft.description && <div class="seg-desc">{draft.description}</div>}
                <div class="seg-foot">
                  <span class="seg-meta num">{length}</span>
                  {(draft.actionType === 'skip' || draft.actionType === 'mute') && (
                    <IconButton
                      icon="play"
                      title={draft.actionType === 'mute' ? p.previewMute : p.previewSkip}
                      onClick={() =>
                        props.onPreviewTransition(
                          draft.start,
                          draft.end,
                          draft.actionType === 'mute' ? 'mute' : 'skip',
                        )
                      }
                    />
                  )}
                  <IconButton icon="edit" title={p.edit} onClick={() => props.onEditDraft(draft)} />
                  <IconButton
                    icon="trash"
                    title={p.remove}
                    tone="danger"
                    onClick={() => props.onRemoveDraft(draft.id)}
                  />
                </div>
              </div>
            );
          })}
          <button
            type="button"
            class="b pri wide"
            disabled={props.submitting}
            onClick={props.onSubmit}
          >
            {props.submitting ? p.submitting : p.submit(props.drafts.length)}
          </button>
        </>
      )}
    </>
  );
}
