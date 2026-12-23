/**
 * Everything the extension shows inside a video player: what the whole video is (top left), what
 * lies under the mouse on the progress bar, the notes at the bottom right, and the panel with the
 * segments and the submit form. Rendered into a shadow root; looks in `player-overlay.css.ts`.
 *
 * Every text comes from the catalog (`t.player`), in the user's language.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { formatTime, getCategoryColor } from '../core/categories';
import { CAN_CONTRIBUTE } from '../core/edition';
import { scriptLinks } from '../core/update';
import type { NetDurationSummary, PreviewMode } from '../core/playback-engine';
import type { DraftSegment, SegmentCategory, ServiceName, SkipSegment } from '../core/types';
import { getCategoryLabel, getMessages, type MessageCatalog } from '../i18n';
import type { ChannelInfo } from '../sites/adapter';
import type { LocaleSetting } from '../storage/schema';
import { Icon, Mark, Switch } from './kit';
import { useUpdateToOffer } from './UpdateNotice';
import { Note, type NoteState } from './player/Note';
import { IconButton, lengthText, spanText, VoteButtons } from './player/parts';
import { SegmentsTab } from './player/SegmentsTab';
import { SubmitTab } from './player/SubmitTab';
import { useSubmitForm, type Feedback } from './player/submit-form';

export type ActiveToastState = NoteState;

export interface ProgressHoverState {
  /** Where the mouse is, in percent of the player's width. */
  xPct: number;
  timeSec: number;
  segments: SkipSegment[];
}

export interface PlayerOverlayProps {
  locale: LocaleSetting;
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
  /** Offer the jump to the highlight in the picture (not when the extension jumps there itself). */
  promptHighlight: boolean;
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
  /** Opens the settings page. Only the script edition has this button: it has no toolbar popup. */
  onOpenSettings?: () => void;
  onAddDraft: (draft: DraftSegment) => void;
  onRemoveDraft: (id: string) => void;
  onSubmitDrafts: () => Promise<{ ok: boolean; count?: number; error?: string }>;
}

/** The colour of a note that is not about a segment. */
const PLAIN_NOTE_COLOR = '#338ced';

/**
 * How long the labels at the top left (what the whole video is, the chapter) stay in the picture
 * after the pointer last moved or the chapter changed.
 */
const WHOLE_LABEL_SHOWN_MS = 6_000;

/**
 * The prompt to jump to the highlight shows once per highlight, while the highlight still lies
 * ahead, for this long. After that the bolt in the site's control bar is the way there (the
 * reference extension, too, shows "skip to highlight" in its control bar for a few seconds only).
 */
const HIGHLIGHT_PROMPT_MS = 6_000;
/** A highlight closer than this (seconds) does not lie ahead any more: playback is there. */
const HIGHLIGHT_AHEAD_S = 1;

/** In the open panel of the script edition: there is a newer version. (The extension says so in its popup.) */
function ScriptUpdate({ t }: { t: MessageCatalog }) {
  const u = t.common.update;
  const [offered, hide] = useUpdateToOffer();
  if (!offered?.newer) return null;
  return (
    <div class="newer" role="status">
      <Icon name="download" />
      <span>{u.there(offered.newer)}</span>
      <a class="b" href={scriptLinks(offered.newer).mirror} target="_blank" rel="noreferrer">
        {u.do}
      </a>
      <IconButton icon="close" title={u.hide} onClick={hide} />
    </div>
  );
}

export function PlayerOverlay(props: PlayerOverlayProps) {
  const t = getMessages(props.locale);
  const p = t.player;
  const [tab, setTab] = useState<'segments' | 'submit'>(props.initialTab);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [submitting, setSubmitting] = useState(false);
  const [labelsHidden, setLabelsHidden] = useState(false);
  const [labelsQuiet, setLabelsQuiet] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const form = useSubmitForm(props, t, setFeedback);

  // In the picture the labels at the top left (what the whole video is, the chapter) step aside
  // after a few seconds, and come back while the pointer moves over the player (as the site's own
  // controls do) and when the chapter changes. A chapter can last the whole video.
  const wholeInPicture = props.showFullLabels && !labelsHidden && props.fullLabels.length > 0;
  const cornerInPicture = wholeInPicture || Boolean(props.activeChapter?.description);
  useEffect(() => {
    if (!cornerInPicture) return;
    const shadow = rootRef.current?.getRootNode() as ShadowRoot | undefined;
    const player = shadow?.host?.parentElement ?? null;
    let timer = 0;
    const wake = () => {
      setLabelsQuiet(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLabelsQuiet(true), WHOLE_LABEL_SHOWN_MS);
    };
    wake();
    player?.addEventListener('pointermove', wake, { passive: true });
    return () => {
      window.clearTimeout(timer);
      player?.removeEventListener('pointermove', wake);
    };
  }, [cornerInPicture, props.activeChapter?.UUID]);

  useEffect(() => {
    setTab(props.initialTab);
  }, [props.initialTab, props.drawerOpen]);

  useEffect(() => {
    setLabelsHidden(false);
  }, [props.fullLabels.length]);

  // The prompt to jump to the highlight: once per highlight, while the highlight still lies ahead,
  // for a few seconds. It is over for good once it goes, whatever made it go: the time is up,
  // playback reached the highlight (by itself or by the jump), it was closed, another video came.
  const [promptOver, setPromptOver] = useState<string | null>(null);
  const poi = props.promptHighlight ? props.primaryPoi : null;
  const promptFor =
    poi !== null &&
    promptOver !== poi.UUID &&
    props.currentTime < poi.segment[0] - HIGHLIGHT_AHEAD_S
      ? poi
      : null;
  const promptUuid = promptFor?.UUID ?? null;
  useEffect(() => {
    if (promptUuid === null) return;
    const timer = window.setTimeout(() => setPromptOver(promptUuid), HIGHLIGHT_PROMPT_MS);
    return () => {
      window.clearTimeout(timer);
      setPromptOver(promptUuid);
    };
  }, [promptUuid]);

  const colorOf = (category: SegmentCategory) => getCategoryColor(category, props.categoryColors);
  const label = (category: SegmentCategory) => getCategoryLabel(props.locale, category);

  /** Pressing the vote the user already gave takes it back. */
  const vote = async (uuid: string, kind: 'up' | 'down' | 'category', next?: SegmentCategory) => {
    const undo = kind !== 'category' && props.userVotes[uuid] === kind;
    const res = await props.onVote(uuid, undo ? 'undo' : kind, next);
    setFeedback({
      ok: res.ok,
      text: res.ok ? (undo ? p.voteUndone : p.voteSent) : (res.error ?? p.voteFailed),
    });
  };

  const submit = async () => {
    if (props.drafts.length === 0) {
      setFeedback({ ok: false, text: p.nothingToSubmit });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await props.onSubmitDrafts();
      setFeedback({
        ok: res.ok,
        text: res.ok
          ? p.submitted(res.count ?? props.drafts.length)
          : (res.error ?? p.submitFailed),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const note = props.toast;
  const saved = props.netDuration.autoSkippedSeconds;
  const facts = [
    props.isChannelWhitelisted
      ? p.creatorKept
      : saved >= 1
        ? p.netSummary(formatTime(props.netDuration.netDuration), formatTime(saved))
        : '',
    props.sourceNodeName
      ? `${p.fromNode(props.sourceNodeName)}${props.sourceRttMs !== undefined ? ` · ${props.sourceRttMs} ms` : ''}`
      : '',
  ].filter(Boolean);

  return (
    <div class="bsb" ref={rootRef}>
      <div class="tl">
        {props.showFullLabels &&
          !labelsHidden &&
          props.fullLabels.map((whole) => (
            <div class={`pill whole glass${labelsQuiet ? ' quiet' : ''}`} key={whole.UUID}>
              <span class="dot" style={{ background: colorOf(whole.category) }} />
              <span class="pill-text">{p.wholeVideo(label(whole.category))}</span>
              {CAN_CONTRIBUTE && (
                <>
                  <span class="pill-sep" />
                  <VoteButtons
                    t={t}
                    own={props.userVotes[whole.UUID]}
                    votes={whole.votes}
                    onVote={(kind) => void vote(whole.UUID, kind)}
                  />
                </>
              )}
              <IconButton icon="close" title={p.hideLabel} onClick={() => setLabelsHidden(true)} />
            </div>
          ))}

        {props.activeChapter?.description && (
          <div class={`pill plain glass${labelsQuiet ? ' quiet' : ''}`}>
            <span class="dot" style={{ background: colorOf('chapter') }} />
            <span class="pill-text">{props.activeChapter.description}</span>
          </div>
        )}
      </div>

      {props.hoverTooltip && props.hoverTooltip.segments.length > 0 && (
        <div
          class="tip glass"
          style={{ left: `${Math.max(12, Math.min(88, props.hoverTooltip.xPct)).toFixed(2)}%` }}
        >
          {props.hoverTooltip.segments.slice(0, 3).map((seg) => {
            const length = lengthText(t, seg.segment[0], seg.segment[1]);
            return (
              <div class="tip-row" key={seg.UUID}>
                <span class="dot" style={{ background: colorOf(seg.category) }} />
                <strong>
                  {seg.actionType === 'chapter' && seg.description
                    ? seg.description
                    : label(seg.category)}
                </strong>
                <span class="tip-time num">
                  {spanText(seg.actionType, seg.segment[0], seg.segment[1], false)}
                  {length ? ` · ${length}` : ''}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div class={`br${props.drawerOpen ? ' shifted' : ''}`}>
        {props.pendingMarkStart !== null && (
          <div class="marking glass">
            <span class="rec" />
            <strong>{p.marking}</strong>
            <span class="num">
              {formatTime(Math.min(props.pendingMarkStart, props.currentTime), true)} –{' '}
              {formatTime(Math.max(props.pendingMarkStart, props.currentTime), true)}
            </span>
            <button type="button" class="b pri" onClick={props.onFinishMark}>
              {p.finishMark}
            </button>
            <button type="button" class="b quiet" onClick={props.onCancelMark}>
              {p.cancel}
            </button>
          </div>
        )}

        {promptFor && (
          <div class="jump glass">
            <button
              type="button"
              class="go"
              onClick={() => {
                setPromptOver(promptFor.UUID);
                props.onSeekTo(promptFor.segment[0]);
              }}
            >
              <Icon name="bolt" />
              <span>{p.jumpToHighlight}</span>
              <span class="num">{formatTime(promptFor.segment[0])}</span>
            </button>
            <IconButton icon="close" title={p.close} onClick={() => setPromptOver(promptFor.UUID)} />
          </div>
        )}

        {note && (
          <Note
            t={t}
            locale={props.locale}
            note={note}
            own={note.segment ? props.userVotes[note.segment.UUID] : undefined}
            color={note.segment ? colorOf(note.segment.category) : PLAIN_NOTE_COLOR}
            categories={props.siteCategories}
            onHover={props.onToastHoverChange}
            onClose={props.onCloseToast}
            onUndo={props.onUndoSkip}
            onSkipAgain={props.onReskip}
            onSkip={props.onManualSkip}
            onUnmute={props.onUnmute}
            onVote={(uuid, kind, next) => void vote(uuid, kind, next)}
          />
        )}
      </div>

      {props.drawerOpen && (
        <aside class="panel glass" onKeyDown={(e) => e.stopPropagation()}>
          <header class="panel-head">
            <Mark size={24} flat />
            <div class="panel-title">
              <strong>{t.common.appName}</strong>
              {facts.length > 0 && <span>{facts.join(' · ')}</span>}
            </div>
            {props.onOpenSettings && (
              <IconButton icon="sliders" title={t.popup.settings} onClick={props.onOpenSettings} />
            )}
            <IconButton icon="refresh" title={t.popup.reload} onClick={props.onRefreshSegments} />
            <IconButton icon="close" title={p.close} onClick={props.onCloseDrawer} />
          </header>

          {props.onOpenSettings && <ScriptUpdate t={t} />}

          {props.channelInfo && (
            <div class="creator" title={t.popup.keepCreatorLong}>
              <Icon name="user" />
              <span class="creator-name">{props.channelInfo.name}</span>
              <span class="creator-label">{t.popup.keepCreator}</span>
              <Switch
                small
                label={t.popup.keepCreatorLong}
                checked={props.isChannelWhitelisted}
                onChange={props.onToggleChannelWhitelist}
              />
            </div>
          )}

          {CAN_CONTRIBUTE && (
            <nav class="tabs">
              <button
                type="button"
                class={`tab${tab === 'segments' ? ' on' : ''}`}
                onClick={() => setTab('segments')}
              >
                {p.tabSegments}
                <span class="count num">{props.segments.length}</span>
              </button>
              <button
                type="button"
                class={`tab${tab === 'submit' ? ' on' : ''}`}
                onClick={() => setTab('submit')}
              >
                {p.tabSubmit}
                {props.drafts.length > 0 && <span class="count num">{props.drafts.length}</span>}
              </button>
            </nav>
          )}

          <div class="panel-body">
            {feedback && (
              <div class={`banner ${feedback.ok ? 'ok' : 'err'}`} role="status">
                <Icon name={feedback.ok ? 'check' : 'warn'} />
                <span>{feedback.text}</span>
              </div>
            )}

            {!CAN_CONTRIBUTE || tab === 'segments' ? (
              <SegmentsTab
                t={t}
                locale={props.locale}
                segments={props.segments}
                hiddenCount={props.hiddenSegmentCount}
                categories={props.siteCategories}
                userVotes={props.userVotes}
                colorOf={colorOf}
                onSeekTo={props.onSeekTo}
                onPreviewTransition={props.onPreviewTransition}
                onVote={(uuid, kind, next) => void vote(uuid, kind, next)}
                onRestoreHidden={props.onRestoreHidden}
              />
            ) : (
              <SubmitTab
                t={t}
                locale={props.locale}
                form={form}
                currentTime={props.currentTime}
                detectedFps={props.detectedFps}
                showAiPreset={props.siteCategories.includes('aigc_overall')}
                lockedCategories={props.lockedCategories}
                categoryColors={props.categoryColors}
                drafts={props.drafts}
                submitting={submitting}
                onSeekTo={props.onSeekTo}
                onPreviewTransition={props.onPreviewTransition}
                onEditDraft={(draft) => {
                  form.edit(draft);
                  setTab('submit');
                }}
                onRemoveDraft={props.onRemoveDraft}
                onSubmit={() => void submit()}
              />
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
