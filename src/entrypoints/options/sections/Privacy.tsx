import { useEffect, useState } from 'preact/hooks';
import { videoIdHashPrefix } from '../../../core/hash';
import { isFirefoxFamily, maySendTechnicalData, TECHNICAL_DATA } from '../../../core/platform';
import { Icon, Switch } from '../../../ui/kit';
import { Group, Row, Stage, type SectionProps } from './shared';

const POLICY_URL = 'https://mumu-dada.github.io/bsb-mesh-extension/privacy.html';

/** Firefox's own permission for technical data, in the shape its API takes. */
const TECHNICAL = { data_collection: [TECHNICAL_DATA] } as unknown as Parameters<
  typeof browser.permissions.request
>[0];

/** Video numbers to show the lookup with, made up like Bilibili's. */
const EXAMPLES = ['BV1ra4menY2o', 'BV1me5shN7pQ', 'BV1hA5h3ViEw', 'BV1qK4y7nZ8d'] as const;

export function PrivacySection({ t, settings, save }: SectionProps) {
  const p = t.options.privacy;
  const firefox = isFirefoxFamily();
  const [technical, setTechnical] = useState(!firefox);
  const [example, setExample] = useState(0);
  const [hash, setHash] = useState('');
  const video = EXAMPLES[example % EXAMPLES.length]!;

  useEffect(() => {
    if (firefox) void maySendTechnicalData().then(setTechnical);
  }, []);

  useEffect(() => {
    // The very function a lookup uses, so that the picture cannot say anything else than it does.
    let alive = true;
    void videoIdHashPrefix(video).then((found) => {
      if (alive) setHash(found.hash);
    });
    return () => {
      alive = false;
    };
  }, [video]);

  const setConsent = (on: boolean) => {
    // (Asked straight from the click: Firefox shows its question only then.)
    const done = on ? browser.permissions.request(TECHNICAL) : browser.permissions.remove(TECHNICAL);
    void done.catch(() => false).then(() => maySendTechnicalData().then(setTechnical));
  };

  return (
    <>
      <Stage
        title={t.options.nav.privacy}
        lead={p.lead}
        aside={
          <button type="button" class="btn" onClick={() => setExample(example + 1)}>
            <Icon name="refresh" />
            {p.another}
          </button>
        }
      >
        <div class="lookup">
          <div>
            <p class="hero-label">{p.video}</p>
            <p class="mono lookup-video">{video}</p>
            <p class="hero-label">{p.hash}</p>
            <p class="mono lookup-hash">
              <b>{hash.slice(0, 4)}</b>
              {hash.slice(4)}
            </p>
          </div>
          <div class="lookup-to">
            <p class="hero-label">{p.sent}</p>
            <p class="big mono" key={hash}>
              {hash.slice(0, 4) || '····'}
            </p>
            <p class="hero-label">{p.many}</p>
          </div>
        </div>
      </Stage>

      <section class="group">
        <div class="group-about">
          <h2 class="group-title">{p.factsTitle}</h2>
        </div>
        <ul class="rows facts">
          {p.facts.map((fact) => (
            <li class="row" key={fact}>
              <Icon name="check" />
              <span>{fact}</span>
            </li>
          ))}
        </ul>
      </section>

      <Group title={p.requestsTitle} hint={firefox ? undefined : p.markNote}>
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
        <a class="row link" href={POLICY_URL} target="_blank" rel="noreferrer">
          <div class="row-text">
            <div class="row-label">{p.policy}</div>
          </div>
          <Icon name="external" />
        </a>
      </Group>
    </>
  );
}
