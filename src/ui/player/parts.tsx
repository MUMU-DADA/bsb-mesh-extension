/** Small pieces the player's note and panel share. */
import type { ComponentChildren } from 'preact';
import { formatTime } from '../../core/categories';
import type { ActionType, SegmentCategory } from '../../core/types';
import { getCategoryLabel, type MessageCatalog } from '../../i18n';
import type { LocaleSetting } from '../../storage/schema';
import { Icon, type IconName } from '../kit';

export type OwnVote = 'up' | 'down' | undefined;

export function IconButton(props: {
  icon: IconName;
  title: string;
  onClick: () => void;
  tone?: 'up' | 'down' | 'danger';
  children?: ComponentChildren;
}) {
  return (
    <button
      type="button"
      class={`ib${props.tone ? ` ${props.tone}` : ''}`}
      title={props.title}
      aria-label={props.title}
      onClick={props.onClick}
    >
      <Icon name={props.icon} />
      {props.children}
    </button>
  );
}

/** Thumbs up and down. The one the user gave is lit; pressing it again takes it back. */
export function VoteButtons(props: {
  t: MessageCatalog;
  own: OwnVote;
  votes?: number;
  onVote: (vote: 'up' | 'down') => void;
}) {
  const p = props.t.player;
  return (
    <>
      <IconButton
        icon="thumbUp"
        title={props.own === 'up' ? p.votedUp : p.voteUp}
        tone={props.own === 'up' ? 'up' : undefined}
        onClick={() => props.onVote('up')}
      >
        {props.votes !== undefined && <span class="num">{props.votes}</span>}
      </IconButton>
      <IconButton
        icon="thumbDown"
        title={props.own === 'down' ? p.votedDown : p.voteDown}
        tone={props.own === 'down' ? 'down' : undefined}
        onClick={() => props.onVote('down')}
      />
    </>
  );
}

/** "This is in the wrong category": pick the right one and send it as a vote. */
export function CategoryPicker(props: {
  t: MessageCatalog;
  locale: LocaleSetting;
  categories: readonly SegmentCategory[];
  value: SegmentCategory;
  onChange: (category: SegmentCategory) => void;
  onApply: () => void;
}) {
  return (
    <>
      <select
        class="sel"
        value={props.value}
        aria-label={props.t.player.category}
        onChange={(e) => props.onChange((e.target as HTMLSelectElement).value)}
      >
        {props.categories.map((cat) => (
          <option key={cat} value={cat}>
            {getCategoryLabel(props.locale, cat)}
          </option>
        ))}
      </select>
      <button type="button" class="b pri" onClick={props.onApply}>
        {props.t.player.applyCategory}
      </button>
    </>
  );
}

/** Where a segment is: `1:27.900 – 1:39.401`, one time for a highlight, nothing for a whole video. */
export function spanText(actionType: ActionType, start: number, end: number, precise = true): string {
  if (actionType === 'full') return '';
  if (actionType === 'poi') return formatTime(start, precise);
  return `${formatTime(start, precise)} – ${formatTime(end, precise)}`;
}

/** How long it is, in the user's language: `11.5 秒`. Empty for a point or a whole video. */
export function lengthText(t: MessageCatalog, start: number, end: number): string {
  const length = end - start;
  if (!(length > 0)) return '';
  return t.player.seconds(length >= 10 ? length.toFixed(1) : length.toFixed(2));
}
