import { LOCALES } from '../../../i18n';
import type { LocaleSetting } from '../../../storage/schema';
import { Switch } from '../../../ui/kit';
import { Group, Row, type SectionProps } from './shared';

/** A number kept inside its limits, whatever was typed. */
function clamp(raw: string, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function GeneralSection({ t, settings, save }: SectionProps) {
  const g = t.options.general;
  return (
    <>
      <Group>
        <Row label={g.enable} hint={g.enableHint}>
          <Switch
            checked={settings.enabled}
            label={g.enable}
            onChange={(enabled) => void save({ enabled })}
          />
        </Row>
        <Row label={g.language}>
          <select
            class="select"
            value={settings.locale}
            onChange={(e) =>
              void save({ locale: (e.target as HTMLSelectElement).value as LocaleSetting })
            }
          >
            <option value="auto">{g.languageAuto}</option>
            {LOCALES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </Row>
      </Group>

      <Group title={g.sitesTitle}>
        {Object.entries(settings.enabledSites).map(([site, enabled]) => (
          <Row key={site} label={t.common.siteNames[site] ?? site}>
            <Switch
              checked={enabled}
              label={t.common.siteNames[site] ?? site}
              onChange={(on) => void save({ enabledSites: { ...settings.enabledSites, [site]: on } })}
            />
          </Row>
        ))}
      </Group>

      <Group title={g.playerTitle}>
        <Row label={g.showProgress} hint={g.showProgressHint}>
          <Switch
            checked={settings.showProgressBarSegments}
            label={g.showProgress}
            onChange={(on) => void save({ showProgressBarSegments: on })}
          />
        </Row>
        <Row label={g.showFullLabels} hint={g.showFullLabelsHint}>
          <Switch
            checked={settings.showFullVideoLabels}
            label={g.showFullLabels}
            onChange={(on) => void save({ showFullVideoLabels: on })}
          />
        </Row>
        <Row label={g.showCoverLabels} hint={g.showCoverLabelsHint}>
          <Switch
            checked={settings.showCoverLabels}
            label={g.showCoverLabels}
            onChange={(on) => void save({ showCoverLabels: on })}
          />
        </Row>
        <Row label={g.showButtons} hint={g.showButtonsHint}>
          <Switch
            checked={settings.showPlayerButtons}
            label={g.showButtons}
            onChange={(on) => void save({ showPlayerButtons: on })}
          />
        </Row>
        <Row label={g.showNotice} hint={g.showNoticeHint}>
          <Switch
            checked={settings.showSkipNotice}
            label={g.showNotice}
            onChange={(on) => void save({ showSkipNotice: on })}
          />
        </Row>
        {settings.showSkipNotice && (
          <Row label={g.noticeDuration}>
            <span class="with-unit">
              <input
                class="input number"
                type="number"
                min={1}
                max={30}
                value={Math.round(settings.noticeDurationMs / 1000)}
                onChange={(e) =>
                  void save({
                    noticeDurationMs: clamp((e.target as HTMLInputElement).value, 1, 30, 5) * 1000,
                  })
                }
              />
              {g.seconds}
            </span>
          </Row>
        )}
        <Row label={g.minDuration} hint={g.minDurationHint}>
          <span class="with-unit">
            <input
              class="input number"
              type="number"
              min={0}
              max={60}
              step={0.5}
              value={settings.minSkipDurationSec}
              onChange={(e) =>
                void save({
                  minSkipDurationSec: clamp((e.target as HTMLInputElement).value, 0, 60, 0),
                })
              }
            />
            {g.seconds}
          </span>
        </Row>
      </Group>
    </>
  );
}
