/** The "segments" side of the panel: what the community marked in this video. */
import { useState } from 'preact/hooks';
import { CAN_CONTRIBUTE } from '../../core/edition';
import type { PreviewMode } from '../../core/playback-engine';
import type { SegmentCategory, SkipSegment } from '../../core/types';
import { getCategoryLabel, type MessageCatalog } from '../../i18n';
import type { LocaleSetting } from '../../storage/schema';
import { Icon } from '../kit';
import { CategoryPicker, IconButton, lengthText, spanText, VoteButtons } from './parts';

export function SegmentsTab(props: {
  t: MessageCatalog;
  locale: LocaleSetting;
  segments: readonly SkipSegment[];
  hiddenCount: number;
  categories: readonly SegmentCategory[];
  userVotes: Readonly<Record<string, 'up' | 'down'>>;
  colorOf: (category: SegmentCategory) => string;
  onSeekTo: (seconds: number) => void;
  onPreviewTransition: (start: number, end: number, mode?: PreviewMode) => void;
  onVote: (uuid: string, vote: 'up' | 'down' | 'category', category?: SegmentCategory) => void;
  onRestoreHidden: () => void;
}) {
  const { t } = props;
  const p = t.player;
  const [pickingFor, setPickingFor] = useState<string | null>(null);
  const [picked, setPicked] = useState<SegmentCategory>('sponsor');

  return (
    <>
      {props.segments.length === 0 && (
        <div class="empty">
          <strong>{p.noSegments}</strong>
          <span>{p.noSegmentsHint}</span>
        </div>
      )}

      {props.segments.map((seg) => {
        const span = spanText(seg.actionType, seg.segment[0], seg.segment[1]);
        const length = lengthText(t, seg.segment[0], seg.segment[1]);
        const tryable = seg.actionType === 'skip' || seg.actionType === 'mute';
        return (
          <div class="seg" key={seg.UUID}>
            <div class="seg-top">
              <span class="dot" style={{ background: props.colorOf(seg.category) }} />
              <span class="seg-name">{getCategoryLabel(props.locale, seg.category)}</span>
              {seg.actionType !== 'skip' && <span class="kind">{t.actions[seg.actionType]}</span>}
              <span class="seg-gap" />
              {span && (
                <button
                  type="button"
                  class="time"
                  title={p.seekTo}
                  onClick={() => props.onSeekTo(seg.segment[0])}
                >
                  {span}
                </button>
              )}
            </div>
            {seg.description && <div class="seg-desc">{seg.description}</div>}
            <div class="seg-foot">
              <span class="seg-meta num">
                {length && <span>{length}</span>}
                <span>{p.votes(seg.votes)}</span>
                {seg.locked ? (
                  <span title={p.locked}>
                    <Icon name="lock" />
                  </span>
                ) : null}
              </span>
              {tryable && (
                <IconButton
                  icon="play"
                  title={seg.actionType === 'mute' ? p.previewMute : p.previewSkip}
                  onClick={() =>
                    props.onPreviewTransition(
                      seg.segment[0],
                      seg.segment[1],
                      seg.actionType === 'mute' ? 'mute' : 'skip',
                    )
                  }
                />
              )}
              {CAN_CONTRIBUTE && (
                <>
                  <VoteButtons
                    t={t}
                    own={props.userVotes[seg.UUID]}
                    onVote={(vote) => props.onVote(seg.UUID, vote)}
                  />
                  <IconButton
                    icon="tags"
                    title={p.changeCategory}
                    onClick={() => {
                      setPickingFor(pickingFor === seg.UUID ? null : seg.UUID);
                      setPicked(seg.category);
                    }}
                  />
                </>
              )}
            </div>
            {pickingFor === seg.UUID && (
              <div class="seg-extra">
                <CategoryPicker
                  t={t}
                  locale={props.locale}
                  categories={props.categories}
                  value={picked}
                  onChange={setPicked}
                  onApply={() => {
                    props.onVote(seg.UUID, 'category', picked);
                    setPickingFor(null);
                  }}
                />
              </div>
            )}
          </div>
        );
      })}

      {props.hiddenCount > 0 && (
        <div class="hidden-bar">
          <span>{p.hiddenCount(props.hiddenCount)}</span>
          <button type="button" class="b quiet" onClick={props.onRestoreHidden}>
            {p.restore}
          </button>
        </div>
      )}
    </>
  );
}
