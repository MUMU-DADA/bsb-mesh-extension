import {
  CATEGORY_METAS,
  getAllowedBehaviorsForCategory,
  getCategoryColor,
  type CategoryMeta,
} from '../../../core/categories';
import type { CategoryBehavior } from '../../../core/types';
import { Icon } from '../../../ui/kit';
import { Group, type SectionProps } from './shared';

const GROUPS: readonly CategoryMeta['group'][] = ['skip', 'highlight', 'chapter', 'full_label'];

export function CategoriesSection({ t, settings, save }: SectionProps) {
  const c = t.options.categories;

  const row = (meta: CategoryMeta) => {
    const info = t.categories[meta.id];
    const allowed = getAllowedBehaviorsForCategory(meta.id);
    const stored = settings.categoryBehaviors[meta.id] ?? meta.defaultBehavior;
    const current = allowed.includes(stored) ? stored : allowed[0]!;
    const color = getCategoryColor(meta.id, settings.categoryColors);
    const custom = Boolean(settings.categoryColors[meta.id]);
    const onlyOn = meta.sites[0] === '*' ? null : meta.sites;
    return (
      <div class={`row cat${current === 'ignore' ? ' is-off' : ''}`} key={meta.id}>
        <label class="swatch" style={{ background: color }} title={c.changeColor}>
          <input
            type="color"
            aria-label={`${c.changeColor}: ${info?.name ?? meta.id}`}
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
            {info?.name ?? meta.id}
            {onlyOn?.map((site) => (
              <span class="tag" key={site}>
                {c.onlyOn(t.common.siteNames[site] ?? site)}
              </span>
            ))}
          </div>
          {info?.desc && <div class="row-hint">{info.desc}</div>}
        </div>
        <div class="row-control">
          {custom && (
            <button
              type="button"
              class="btn quiet small icon-only"
              title={c.resetColor}
              aria-label={c.resetColor}
              onClick={() => {
                const next = { ...settings.categoryColors };
                delete next[meta.id];
                void save({ categoryColors: next });
              }}
            >
              <Icon name="refresh" />
            </button>
          )}
          <select
            class="select"
            value={current}
            aria-label={info?.name ?? meta.id}
            onChange={(e) =>
              void save({
                categoryBehaviors: {
                  ...settings.categoryBehaviors,
                  [meta.id]: (e.target as HTMLSelectElement).value as CategoryBehavior,
                },
              })
            }
          >
            {allowed.map((b) => (
              <option key={b} value={b}>
                {t.behaviors[b]}
              </option>
            ))}
          </select>
        </div>
      </div>
    );
  };

  return (
    <>
      <p class="lead">{c.intro}</p>
      {GROUPS.map((group) => {
        const metas = CATEGORY_METAS.filter((m) => m.group === group);
        if (metas.length === 0) return null;
        return (
          <Group key={group} title={c.groups[group]}>
            {metas.map(row)}
          </Group>
        );
      })}
    </>
  );
}
