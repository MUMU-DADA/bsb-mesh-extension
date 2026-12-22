import { useRef, useState } from 'preact/hooks';
import {
  CATEGORY_METAS,
  formatTime,
  getAllowedBehaviorsForCategory,
  getCategoryColor,
  type CategoryMeta,
} from '../../../core/categories';
import type { BuiltinCategory, CategoryBehavior } from '../../../core/types';
import { Icon, type IconName } from '../../../ui/kit';
import { behaviorOf, outcomeOf, SAMPLE_LENGTH } from '../../../ui/sample-video';
import { SampleBar, type SampleRun } from '../preview/SampleBar';
import { Stage, useKeptEnd, useWide, type SectionProps } from './shared';

/** The groups of the board, and which categories stand in each. */
const GROUPS: readonly { id: 'segments' | 'marks' | 'whole'; of: readonly CategoryMeta['group'][] }[] = [
  { id: 'segments', of: ['skip'] },
  { id: 'marks', of: ['highlight', 'chapter'] },
  { id: 'whole', of: ['full_label'] },
];

/** From doing the most to doing nothing: the columns of the board. */
const BEHAVIORS: readonly { id: CategoryBehavior; icon: IconName }[] = [
  { id: 'auto_skip', icon: 'skipNext' },
  { id: 'manual_skip', icon: 'pointer' },
  { id: 'mute', icon: 'mute' },
  { id: 'show_only', icon: 'eye' },
  { id: 'ignore', icon: 'ban' },
];

export function CategoriesSection({ t, settings, save }: SectionProps) {
  const c = t.options.categories;
  const p = t.options.preview;
  const wide = useWide(760);
  const [pointed, setPointed] = useState<BuiltinCategory | null>(null);
  const [run, setRun] = useState<SampleRun>({ playing: false, saved: null });
  const [toggled, setToggled] = useState(0);
  const stage = useRef<HTMLElement>(null);
  const onlyBar = useKeptEnd(stage, '.sv');
  const outcome = outcomeOf(settings);
  const skipped = run.saved ?? outcome.skipped;

  const choose = (id: BuiltinCategory, behavior: CategoryBehavior) =>
    void save({ categoryBehaviors: { ...settings.categoryBehaviors, [id]: behavior } });

  const row = (meta: CategoryMeta) => {
    const info = t.categories[meta.id];
    const name = info?.name ?? meta.id;
    const allowed = getAllowedBehaviorsForCategory(meta.id);
    const current = behaviorOf(settings, meta.id);
    const color = getCategoryColor(meta.id, settings.categoryColors);
    const custom = Boolean(settings.categoryColors[meta.id]);
    const onlyOn = meta.sites[0] === '*' ? null : meta.sites;
    const columns = BEHAVIORS.map((b) => allowed.includes(b.id));
    const first = columns.indexOf(true);
    const last = columns.lastIndexOf(true);
    const chosen = BEHAVIORS.findIndex((b) => b.id === current);
    return (
      <div
        class={`row cat${current === 'ignore' ? ' is-off' : ''}${pointed === meta.id ? ' on' : ''}`}
        key={meta.id}
        data-category={meta.id}
        style={{ '--c': color }}
        onMouseEnter={() => setPointed(meta.id)}
        onMouseLeave={() => setPointed(null)}
        onFocusCapture={() => setPointed(meta.id)}
        onBlurCapture={() => setPointed(null)}
      >
        <label class="swatch" style={{ background: color }} title={c.changeColor}>
          <input
            type="color"
            aria-label={`${c.changeColor}: ${name}`}
            value={color}
            onInput={(e) =>
              void save(
                {
                  categoryColors: {
                    ...settings.categoryColors,
                    [meta.id]: (e.target as HTMLInputElement).value,
                  },
                },
                true,
              )
            }
          />
        </label>
        <div class="row-text">
          <div class="row-label">
            {name}
            {onlyOn?.map((site) => (
              <span class="tag" key={site}>
                {c.onlyOn(t.common.siteNames[site] ?? site)}
              </span>
            ))}
            {custom && (
              <button
                type="button"
                class="btn quiet small icon-only"
                title={c.resetColor}
                aria-label={`${c.resetColor}: ${name}`}
                onClick={() => {
                  const next = { ...settings.categoryColors };
                  delete next[meta.id];
                  void save({ categoryColors: next });
                }}
              >
                <Icon name="undo" />
              </button>
            )}
          </div>
          {info?.desc && <div class="row-hint">{info.desc}</div>}
        </div>
        {wide ? (
          <div
            class="lane"
            role="radiogroup"
            aria-label={name}
            style={{ '--first': `${first}`, '--last': `${last}`, '--at': `${chosen}` }}
          >
            <i class="lane-track" />
            <i class="lane-head" />
            {BEHAVIORS.map((b, i) => (
              <label class="lane-stop" key={b.id} title={columns[i] ? t.behaviors[b.id] : undefined}>
                {columns[i] && (
                  <>
                    <input
                      type="radio"
                      name={`behavior-${meta.id}`}
                      value={b.id}
                      aria-label={t.behaviors[b.id]}
                      checked={b.id === current}
                      onChange={() => choose(meta.id, b.id)}
                    />
                    <i />
                  </>
                )}
              </label>
            ))}
          </div>
        ) : (
          <div class="row-control">
            <select
              class="select"
              value={current}
              aria-label={name}
              onChange={(e) =>
                choose(meta.id, (e.target as HTMLSelectElement).value as CategoryBehavior)
              }
            >
              {allowed.map((b) => (
                <option key={b} value={b}>
                  {t.behaviors[b]}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <Stage
        title={t.options.nav.categories}
        lead={c.intro}
        class={`cats-stage${onlyBar ? ' only-bar' : ''}`}
        box={stage}
        aside={
          <button type="button" class="btn" onClick={() => setToggled(toggled + 1)}>
            <Icon name={run.playing ? 'pause' : 'play'} />
            {run.playing ? p.pause : p.play}
          </button>
        }
      >
        <div class="hero">
          <div>
            <p class="hero-label">{p.autoSkips(SAMPLE_LENGTH / 60)}</p>
            <p class="big" data-skipped>
              {formatTime(skipped)}
            </p>
          </div>
          <dl class="spec">
            {(['manual_skip', 'mute', 'show_only'] as const).map((b) => (
              <div key={b}>
                <dt>
                  {t.behaviors[b]}
                  <small>{p.means[b]}</small>
                </dt>
                <dd>
                  {outcome.counts[b]}
                  <small>{p.pieces(outcome.counts[b])}</small>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <SampleBar
          t={t}
          settings={settings}
          skipped={skipped}
          pointed={pointed}
          onPoint={setPointed}
          toggled={toggled}
          onRun={setRun}
        />
      </Stage>

      <div class={`board-list${wide ? ' wide' : ''}`}>
        {wide && (
          <div class="lane-names" aria-hidden="true">
            <div class="lane">
              {BEHAVIORS.map((b) => (
                <span key={b.id}>
                  <Icon name={b.icon} />
                  {t.behaviors[b.id]}
                </span>
              ))}
            </div>
          </div>
        )}
        {GROUPS.map((group) => {
          const metas = CATEGORY_METAS.filter((m) => group.of.includes(m.group));
          if (metas.length === 0) return null;
          return (
            <section class="group cats" key={group.id}>
              <h2 class="group-title">{c.groups[group.id]}</h2>
              <div class="rows">{metas.map(row)}</div>
            </section>
          );
        })}
      </div>
    </>
  );
}
