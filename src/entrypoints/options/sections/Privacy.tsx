import { useEffect, useState } from 'preact/hooks';
import { isFirefoxFamily, maySendTechnicalData, TECHNICAL_DATA } from '../../../core/platform';
import { Icon, Switch } from '../../../ui/kit';
import { Group, Row, type SectionProps } from './shared';

const POLICY_URL = 'https://mumu-dada.github.io/bsb-mesh-extension/privacy.html';

/** Firefox's own permission for technical data, in the shape its API takes. */
const TECHNICAL = { data_collection: [TECHNICAL_DATA] } as unknown as Parameters<
  typeof browser.permissions.request
>[0];

export function PrivacySection({ t, settings, save }: SectionProps) {
  const p = t.options.privacy;
  const firefox = isFirefoxFamily();
  const [technical, setTechnical] = useState(!firefox);

  useEffect(() => {
    if (firefox) void maySendTechnicalData().then(setTechnical);
  }, []);

  const setConsent = (on: boolean) => {
    // (Asked straight from the click: Firefox shows its question only then.)
    const done = on ? browser.permissions.request(TECHNICAL) : browser.permissions.remove(TECHNICAL);
    void done.catch(() => false).then(() => maySendTechnicalData().then(setTechnical));
  };

  return (
    <>
      <section class="group">
        <ul class="card facts">
          {p.facts.map((fact) => (
            <li key={fact}>
              <Icon name="check" />
              <span>{fact}</span>
            </li>
          ))}
        </ul>
      </section>

      <Group>
        {firefox && (
          <Row label={p.technical} hint={p.technicalHint}>
            <Switch checked={technical} label={p.technical} onChange={setConsent} />
          </Row>
        )}
        <Row label={p.reportSkips} hint={p.reportSkipsHint}>
          <Switch
            checked={settings.trackSkipViews && technical}
            disabled={!technical}
            label={p.reportSkips}
            onChange={(on) => void save({ trackSkipViews: on })}
          />
        </Row>
      </Group>

      {!firefox && <p class="footnote">{p.markNote}</p>}

      <p class="footnote">
        <a href={POLICY_URL} target="_blank" rel="noreferrer">
          {p.policy}
          <Icon name="external" size={13} />
        </a>
      </p>
    </>
  );
}
