import { MAINNET_PROFILE } from '../../../core/networks';
import { Icon, Mark } from '../../../ui/kit';
import { Group, Row, type SectionProps } from './shared';

const LINKS = {
  homepage: 'https://mumu-dada.github.io/bsb-mesh-extension/',
  source: 'https://github.com/MUMU-DADA/bsb-mesh-extension',
  server: 'https://github.com/MUMU-DADA/bsb-mesh',
} as const;

export function AboutSection({ t, settings }: SectionProps) {
  const a = t.options.about;
  const version = browser.runtime.getManifest().version;
  return (
    <>
      <section class="group">
        <div class="card about">
          <Mark size={52} />
          <div>
            <strong>{t.common.appName}</strong>
            <span>{t.common.tagline}</span>
          </div>
        </div>
      </section>
      <Group>
        <Row label={a.version}>
          <span class="mono">{version}</span>
        </Row>
        <Row label={a.network}>
          <span class="mono">{settings.activeNetwork.name || MAINNET_PROFILE.name}</span>
        </Row>
        <Row label={a.license}>
          <span>BSD 3-Clause</span>
        </Row>
      </Group>
      <Group>
        {(Object.keys(LINKS) as (keyof typeof LINKS)[]).map((key) => (
          <a class="row link" key={key} href={LINKS[key]} target="_blank" rel="noreferrer">
            <div class="row-text">
              <div class="row-label">{a[key]}</div>
            </div>
            <Icon name="external" />
          </a>
        ))}
      </Group>
    </>
  );
}
