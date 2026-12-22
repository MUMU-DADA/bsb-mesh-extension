/**
 * A small video page that shows what the switches of this page do in a real one: the marks on the
 * progress bar, the label beside the title, the mark on a cover, the buttons, the note after a skip.
 * What a switch is about lights up while the user is at its row.
 */
import { formatTime, getCategoryColor } from '../../../core/categories';
import { CAN_CONTRIBUTE } from '../../../core/edition';
import type { MessageCatalog } from '../../../i18n';
import type { ExtensionSettings } from '../../../storage/schema';
import { Icon } from '../../../ui/kit';
import {
  effectOf,
  outcomeOf,
  SAMPLE_LENGTH,
  SAMPLE_SEGMENTS,
} from '../../../ui/sample-video';
import { Cover, NoodlePicture } from './pictures';

/** The parts of the page that belong to a switch. */
export type PagePart = 'marks' | 'label' | 'covers' | 'buttons' | 'note';

/** Where the play head stands: the sponsor segment has just been skipped. */
const NOW = 284;

export function SamplePage(props: {
  t: MessageCatalog;
  settings: ExtensionSettings;
  pointed: PagePart | null;
}) {
  const { t, settings } = props;
  const p = t.options.preview;
  const works = settings.enabled;
  const outcome = outcomeOf(settings);
  const shows: Record<PagePart, boolean> = {
    marks: works && settings.showProgressBarSegments,
    label: works && settings.showFullVideoLabels,
    covers: works && settings.showCoverLabels,
    buttons: works && settings.showPlayerButtons,
    note: works && settings.showSkipNotice,
  };
  const part = (name: PagePart, more = '') =>
    `${more}${shows[name] ? '' : ' gone'}${props.pointed === name ? ' lit' : ''}`;
  const pct = (seconds: number) => `${(seconds / SAMPLE_LENGTH) * 100}%`;
  const ai = getCategoryColor('aigc_voiceover', settings.categoryColors);
  const tag = (
    <span class={part('covers', 'sp-tag')} style={{ '--c': ai }}>
      {t.categories.aigc_voiceover?.short ?? 'AI'}
    </span>
  );
  return (
    <div class="sp" aria-hidden="true">
      <div>
        <div class="sp-title">
          <span class={part('label', 'sp-whole')} style={{ '--c': ai }}>
            <i />
            {t.categories.aigc_voiceover?.name}
          </span>
          <b>{p.video}</b>
        </div>
        <div class="sp-player">
          <NoodlePicture />
          <div class={part('note', 'sp-note')}>
            <Icon name="skipNext" />
            <span>
              {p.skipped(t.categories.sponsor?.name ?? '')}
              <small>1:18</small>
            </span>
            <em>{p.undo}</em>
          </div>
          <div class="sp-controls">
            <div class={`sp-bar${props.pointed === 'marks' ? ' lit' : ''}`}>
              <i class="sp-played" style={{ width: pct(NOW) }} />
              {SAMPLE_SEGMENTS.map((segment) =>
                effectOf(settings, segment) === 'ignore' ? null : (
                  <i
                    key={segment.category}
                    class={part('marks', segment.start === segment.end ? 'sp-point' : 'sp-seg')}
                    style={{
                      left: pct(segment.start),
                      width: segment.start === segment.end ? undefined : pct(segment.end - segment.start),
                      background: getCategoryColor(segment.category, settings.categoryColors),
                    }}
                  />
                ),
              )}
              <i class="sp-head" style={{ left: pct(NOW) }} />
            </div>
            <div class="sp-buttons">
              <Icon name="pause" />
              <span class="sp-time">
                {formatTime(NOW)} / {formatTime(SAMPLE_LENGTH)}
                {works && outcome.skipped > 0 && (
                  <small> ({formatTime(SAMPLE_LENGTH - outcome.skipped)})</small>
                )}
              </span>
              <span class="sp-gap" />
              <span class={part('buttons', 'sp-ours')}>
                {CAN_CONTRIBUTE && <Icon name="bracket" />}
                <Icon name="list" />
              </span>
              <i class="sp-theirs" />
              <i class="sp-theirs" />
              <i class="sp-theirs" />
            </div>
          </div>
        </div>
      </div>
      <div class="sp-side">
        {(['city', 'hills', 'sea'] as const).map((kind, i) => (
          <div class="sp-other" key={kind}>
            <span class="sp-cover">
              <Cover kind={kind} />
              {i === 1 && tag}
            </span>
            <i />
            <i />
          </div>
        ))}
      </div>
    </div>
  );
}
