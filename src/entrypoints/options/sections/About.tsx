import { useEffect, useState } from 'preact/hooks';
import { clientChannel, clientScriptManager, learnInstallType } from '../../../core/client-mark';
import { MAINNET_PROFILE } from '../../../core/networks';
import { resolveLocale } from '../../../i18n';
import { rulesInForce } from '../../../mesh/router';
import { buildDiagnostics } from '../../../ui/diagnostics';
import { Icon, Mark } from '../../../ui/kit';
import { nodeState } from '../../../ui/node-state';
import { Group, PageHead, Row, type SectionProps } from './shared';
import { UpdateGroup } from './Update';

const LINKS = {
  homepage: 'https://mumu-dada.github.io/bsb-mesh-extension/',
  source: 'https://github.com/MUMU-DADA/bsb-mesh-extension',
  server: 'https://github.com/MUMU-DADA/bsb-mesh',
} as const;

/** For faults of the extension only: bans and limits are the operators' (see `appeal`). */
const ISSUES = 'https://github.com/MUMU-DADA/bsb-mesh-extension/issues/new';
const MAIL = 'dev@mumudada.xyz';

export function AboutSection(props: SectionProps) {
  const { t, settings, meshStatus, notify } = props;
  const a = t.options.about;
  const version = browser.runtime.getManifest().version;
  // Where this copy came from: the likely answer at once, the browser's own a moment later.
  const [channel, setChannel] = useState(clientChannel());
  useEffect(() => {
    let alive = true;
    void learnInstallType().then((known) => {
      if (alive) setChannel(known);
    });
    return () => {
      alive = false;
    };
  }, []);

  const network = settings.activeNetwork;
  const nodes = meshStatus?.nodes ?? [];
  const states = nodes.map((node) => nodeState(node, settings));
  const report = () =>
    buildDiagnostics({
      version,
      channel,
      scriptManager: clientScriptManager(),
      userAgent: navigator.userAgent,
      built: (import.meta as unknown as { env?: { BROWSER?: string } }).env?.BROWSER,
      locale: resolveLocale(settings.locale),
      networkName: network.name || MAINNET_PROFILE.name,
      mainNetwork: network.networkId === MAINNET_PROFILE.networkId,
      rulesVersion: rulesInForce(nodes, network.networkId, network.rulesVersion),
      nodes: states,
      pinned: Boolean(settings.pinnedNodeUrl),
      communityNodes: settings.useCommunityNodes,
      now: new Date(),
    });
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_500);
    } catch {
      setShown(true);
      notify(a.copyFailed, false);
    }
  };
  // Where the operators' contacts are: the Governance page of a node in use, an anchor node first.
  const usable = nodes.filter((_, i) => states[i] === 'ok' || states[i] === 'idle');
  const consoleNode = usable.find((node) => node.isAnchor) ?? usable[0];

  return (
    <>
      <div class="about">
        <Mark size={72} />
        <PageHead title={t.common.appName} lead={t.common.tagline} />
      </div>
      <Group title={a.thisCopy}>
        <Row label={a.version}>
          <span class="mono">{version}</span>
          <span class="tag" data-channel={channel}>
            {a.channels[channel]}
          </span>
        </Row>
        <Row label={a.network}>
          <span class="mono">{settings.activeNetwork.name || MAINNET_PROFILE.name}</span>
        </Row>
        <Row label={a.license}>
          <span>BSD 3-Clause</span>
        </Row>
      </Group>
      <UpdateGroup {...props} />
      <Group title={a.links}>
        {(Object.keys(LINKS) as (keyof typeof LINKS)[]).map((key) => (
          <a class="row link" key={key} href={LINKS[key]} target="_blank" rel="noreferrer">
            <div class="row-text">
              <div class="row-label">{a[key]}</div>
            </div>
            <Icon name="external" />
          </a>
        ))}
      </Group>
      <Group title={a.feedback} hint={a.feedbackHint}>
        <a class="row link" href={ISSUES} target="_blank" rel="noreferrer">
          <div class="row-text">
            <div class="row-label">{a.issue}</div>
            <div class="row-hint">{a.issueHint}</div>
          </div>
          <Icon name="external" />
        </a>
        <a class="row link" href={`mailto:${MAIL}`}>
          <div class="row-text">
            <div class="row-label">{a.mail}</div>
            <div class="row-hint mono">{MAIL}</div>
          </div>
          <Icon name="external" />
        </a>
        <Row label={a.diagnostics} hint={a.diagnosticsHint}>
          <button type="button" class="btn small" data-copy-diagnostics onClick={() => void copy()}>
            <Icon name={copied ? 'check' : 'copy'} />
            {copied ? a.copied : a.copy}
          </button>
        </Row>
        <div class="row diag">
          <button
            type="button"
            class="btn quiet small"
            aria-expanded={shown}
            data-show-diagnostics
            onClick={() => setShown(!shown)}
          >
            <Icon name="chevron" />
            {shown ? a.hideDiagnostics : a.showDiagnostics}
          </button>
          {shown && <pre class="mono diag-text">{report()}</pre>}
        </div>
      </Group>
      <Group title={a.appeal}>
        <Row label={a.appealTo} hint={a.appealHint}>
          {consoleNode && (
            <a class="btn small" href={`${consoleNode.url}/council`} target="_blank" rel="noreferrer" data-governance>
              {a.openGovernance}
              <Icon name="external" />
            </a>
          )}
        </Row>
      </Group>
    </>
  );
}
