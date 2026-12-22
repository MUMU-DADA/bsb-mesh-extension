/** The note at the bottom right: skipped, muted, "this part is…", or a plain message. */
import { useEffect, useState } from 'preact/hooks';
import { formatTime } from '../../core/categories';
import { CAN_CONTRIBUTE } from '../../core/edition';
import type { SegmentCategory, SkipSegment } from '../../core/types';
import { getCategoryLabel, type MessageCatalog } from '../../i18n';
import type { LocaleSetting } from '../../storage/schema';
import { CategoryPicker, IconButton, lengthText, VoteButtons, type OwnVote } from './parts';

export interface NoteState {
  id: number;
  kind: 'auto_skipped' | 'unskipped' | 'manual_prompt' | 'muted' | 'info';
  segment?: SkipSegment;
  message?: string;
  /** How much of its time is left (0..100). Undefined: it stays until closed. */
  remainingPct?: number;
}

export function Note(props: {
  t: MessageCatalog;
  locale: LocaleSetting;
  note: NoteState;
  own: OwnVote;
  color: string;
  categories: readonly SegmentCategory[];
  onHover: (hovered: boolean) => void;
  onClose: () => void;
  onUndo: (uuid: string) => void;
  onSkipAgain: (uuid: string) => void;
  onSkip: (uuid: string) => void;
  onUnmute: () => void;
  onVote: (uuid: string, vote: 'up' | 'down' | 'category', category?: SegmentCategory) => void;
}) {
  const { t, note } = props;
  const p = t.player;
  const seg = note.segment;
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<SegmentCategory>(seg?.category ?? 'sponsor');

  useEffect(() => {
    setPicking(false);
    if (seg) setPicked(seg.category);
  }, [note.id]);

  const name = seg ? getCategoryLabel(props.locale, seg.category) : '';
  const title = !seg
    ? note.message
    : note.kind === 'auto_skipped'
      ? p.skipped(name)
      : note.kind === 'unskipped'
        ? p.unskipped(name)
        : note.kind === 'manual_prompt'
          ? p.offerSkip(name)
          : note.kind === 'muted'
            ? p.muted(name)
            : note.message;
  const length = seg ? lengthText(t, seg.segment[0], seg.segment[1]) : '';

  return (
    <div
      class="note glass"
      role="status"
      onMouseEnter={() => props.onHover(true)}
      onMouseLeave={() => props.onHover(false)}
    >
      <div class="note-main">
        <span class="note-bar" style={{ background: props.color }} />
        <div class="note-text">
          <div class="note-title">{title}</div>
          {seg && (
            <div class="note-sub num">
              {formatTime(seg.segment[0])} – {formatTime(seg.segment[1])}
              {length ? ` · ${length}` : ''}
            </div>
          )}
        </div>
        <div class="note-actions">
          {seg && note.kind === 'auto_skipped' && (
            <>
              <button type="button" class="b" onClick={() => props.onUndo(seg.UUID)}>
                {p.undo}
              </button>
              {CAN_CONTRIBUTE && (
                <>
                  <VoteButtons t={t} own={props.own} onVote={(vote) => props.onVote(seg.UUID, vote)} />
                  <IconButton
                    icon="tags"
                    title={p.changeCategory}
                    onClick={() => setPicking((open) => !open)}
                  />
                </>
              )}
            </>
          )}
          {seg && note.kind === 'unskipped' && (
            <button type="button" class="b pri" onClick={() => props.onSkipAgain(seg.UUID)}>
              {p.skipAgain}
            </button>
          )}
          {seg && note.kind === 'manual_prompt' && (
            <button type="button" class="b pri" onClick={() => props.onSkip(seg.UUID)}>
              {p.skip}
            </button>
          )}
          {note.kind === 'muted' && (
            <button type="button" class="b" onClick={props.onUnmute}>
              {p.unmute}
            </button>
          )}
          <IconButton icon="close" title={p.close} onClick={props.onClose} />
        </div>
      </div>

      {picking && seg && (
        <div class="note-extra">
          <CategoryPicker
            t={t}
            locale={props.locale}
            categories={props.categories}
            value={picked}
            onChange={setPicked}
            onApply={() => {
              props.onVote(seg.UUID, 'category', picked);
              setPicking(false);
            }}
          />
        </div>
      )}

      {note.remainingPct !== undefined && (
        <div class="note-left">
          <span
            style={{
              width: `${Math.max(0, Math.min(100, note.remainingPct))}%`,
              background: props.color,
            }}
          />
        </div>
      )}
    </div>
  );
}
