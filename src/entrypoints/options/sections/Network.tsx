import { useState } from 'preact/hooks';
import { MAINNET_PROFILE } from '../../../core/networks';
import { hostPattern, isFirefoxFamily } from '../../../core/platform';
import type { ConsensusCheckResult, MeshNodeRecord } from '../../../core/types';
import { normalizeNodeUrl, rulesInForce } from '../../../mesh/router';
import type { BasicActionResponse } from '../../../messaging/protocol';
import { ask } from '../../../messaging/channel';
import { Icon, Switch } from '../../../ui/kit';
import { nodeState, summarizeNetwork, type NodeState } from '../../../ui/node-state';
import { Group, Row, type SectionProps } from './shared';

const STATE_ORDER: Record<NodeState, number> = { ok: 0, idle: 1, fail: 2, needsAccess: 3, notUsed: 4 };
const STATE_TONE: Record<NodeState, string> = {
  ok: 'good',
  idle: '',
  fail: 'bad',
  needsAccess: 'warn',
  notUsed: '',
};

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function NetworkSection({ t, settings, meshStatus, save, reload, notify }: SectionProps) {
  const n = t.options.network;
  const firefox = isFirefoxFamily();
  const [checking, setChecking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [address, setAddress] = useState('');
  const [comparing, setComparing] = useState(false);
  const [comparison, setComparison] = useState<ConsensusCheckResult | null>(null);

  const nodes = [...(meshStatus?.nodes ?? [])]
    .map((node) => ({ node, state: nodeState(node, settings) }))
    .sort(
      (a, b) =>
        STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
        Number(b.node.isAnchor) - Number(a.node.isAnchor) ||
        a.node.url.localeCompare(b.node.url),
    );

  /**
   * Firefox: asks the user to let the add-on talk to these nodes' sites. The browser only shows
   * its question when asked straight from a click, so this is called before anything is awaited.
   */
  const askAccess = (urls: string[]): Promise<boolean> => {
    const origins = [...new Set(urls.map(hostPattern).filter((p): p is string => Boolean(p)))];
    if (!firefox || origins.length === 0) return Promise.resolve(true);
    return browser.permissions.request({ origins }).catch(() => false);
  };

  const recheck = async () => {
    setChecking(true);
    try {
      await ask({ type: 'REFRESH_MESH_POOL' });
      await reload();
    } finally {
      setChecking(false);
    }
  };

  const addNode = async () => {
    const wanted = normalizeNodeUrl(address.trim(), true);
    if (!wanted) {
      if (address.trim()) notify(t.errors.invalidNodeUrl, false);
      return;
    }
    const access = askAccess([wanted]);
    setAdding(true);
    try {
      await access;
      const res = (await ask({
        type: 'ADD_CUSTOM_NODE',
        url: wanted,
      })) as BasicActionResponse;
      if (res.ok) {
        setAddress('');
        await reload();
        notify(t.common.saved);
      } else {
        notify(res.error ?? t.common.failed, false);
      }
    } finally {
      setAdding(false);
    }
  };

  const removeNode = async (url: string) => {
    await ask({ type: 'REMOVE_CUSTOM_NODE', url });
    await reload();
  };

  const grant = (urls: string[]) => {
    void askAccess(urls).then(() => reload());
  };

  const setCommunity = (on: boolean) => {
    // Firefox: the community nodes known so far are asked for in the same click.
    const access =
      on && firefox
        ? askAccess(
            (meshStatus?.nodes ?? [])
              .filter((node) => node.noAccess && node.source === 'listed' && !node.byAnchor)
              .map((node) => node.url),
          )
        : Promise.resolve(true);
    void access.then(async () => {
      await save({ useCommunityNodes: on });
      await reload();
    });
  };

  const compare = async () => {
    setComparing(true);
    try {
      const res = (await ask({
        type: 'VERIFY_CONSENSUS',
      })) as ConsensusCheckResult;
      setComparison(res);
      await reload();
    } finally {
      setComparing(false);
    }
  };

  const stateText = (node: MeshNodeRecord, state: NodeState) => {
    switch (state) {
      case 'ok':
        return node.rttMs !== null ? `${n.stateOk} · ${Math.round(node.rttMs)} ms` : n.stateOk;
      case 'idle':
        return n.stateIdle;
      case 'fail':
        return n.stateFail;
      case 'needsAccess':
        return n.stateNeedsAccess;
      default:
        return n.stateNotUsed;
    }
  };

  const needsAccess = nodes.some((entry) => entry.state === 'needsAccess');
  const net = summarizeNetwork(meshStatus?.nodes ?? [], settings);
  const netText =
    net.kind === 'ready'
      ? t.popup.netReady(net.ready)
      : net.kind === 'down'
        ? t.popup.netDown
        : net.kind === 'needsAccess'
          ? t.popup.netNeedsAccess
          : t.popup.netNone;
  const netTone = net.kind === 'ready' ? 'good' : net.kind === 'down' ? 'bad' : 'warn';

  return (
    <>
      <p class="lead">{n.intro}</p>

      <section class="group">
        <div class="group-head">
          <span class={`net-sum ${netTone}`}>
            <i class={`dot ${netTone}`} />
            {netText}
          </span>
          <button type="button" class="btn small" disabled={checking} onClick={() => void recheck()}>
            <Icon name="refresh" />
            {checking ? n.checking : n.recheck}
          </button>
        </div>
        <div class="card">
          {nodes.length === 0 && <div class="row quiet-row">{n.empty}</div>}
          {nodes.map(({ node, state }) => {
            const pinned = settings.pinnedNodeUrl === node.url;
            const role =
              node.source === 'custom' ? n.roleOwn : node.isAnchor ? n.roleAnchor : n.roleCommunity;
            return (
              <div class={`row node${state === 'notUsed' ? ' is-off' : ''}`} key={node.url}>
                <i class={`dot ${STATE_TONE[state]}`} />
                <div class="row-text">
                  <div class="row-label">
                    {node.nodeName || hostOf(node.url)}
                    <span class={`tag${node.isAnchor && node.source !== 'custom' ? ' accent' : ''}`}>
                      {role}
                    </span>
                    {pinned && <span class="tag accent">{n.pinned}</span>}
                  </div>
                  <div class="row-hint">
                    <span class="mono">{hostOf(node.url)}</span>
                    {node.version && <span>{n.version(node.version)}</span>}
                  </div>
                </div>
                <div class="row-control">
                  <span class={`state ${STATE_TONE[state]}`}>{stateText(node, state)}</span>
                  {state === 'needsAccess' && (
                    <button type="button" class="btn small primary" onClick={() => grant([node.url])}>
                      {n.grant}
                    </button>
                  )}
                  <button
                    type="button"
                    class={`btn quiet small icon-only${pinned ? ' on' : ''}`}
                    title={pinned ? n.unpin : n.pin}
                    aria-label={pinned ? n.unpin : n.pin}
                    aria-pressed={pinned}
                    onClick={() =>
                      void save({ pinnedNodeUrl: pinned ? null : node.url }).then(() => reload())
                    }
                  >
                    <Icon name="pin" />
                  </button>
                  {node.source === 'custom' && (
                    <button
                      type="button"
                      class="btn quiet small icon-only"
                      title={t.common.remove}
                      aria-label={t.common.remove}
                      onClick={() => void removeNode(node.url)}
                    >
                      <Icon name="trash" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {needsAccess && (
          <p class="note warn">
            <Icon name="warn" />
            <span>{n.grantHint}</span>
          </p>
        )}
      </section>

      <Group>
        <Row label={n.community} hint={n.communityHint}>
          <Switch checked={settings.useCommunityNodes} label={n.community} onChange={setCommunity} />
        </Row>
        <Row label={n.addTitle} hint={n.addHint} stacked>
          <form
            class="inline"
            onSubmit={(e) => {
              e.preventDefault();
              void addNode();
            }}
          >
            <input
              class="input grow mono"
              type="url"
              inputMode="url"
              spellcheck={false}
              placeholder={n.addPlaceholder}
              value={address}
              onInput={(e) => setAddress((e.target as HTMLInputElement).value)}
            />
            <button type="submit" class="btn" disabled={adding || !address.trim()}>
              <Icon name="plus" />
              {n.add}
            </button>
          </form>
        </Row>
      </Group>

      <details class="more">
        <summary>
          <Icon name="chevron" />
          {n.advanced}
        </summary>
        <div class="card">
          <Row label={n.networkName}>
            <span class="mono">{settings.activeNetwork.name || MAINNET_PROFILE.name}</span>
          </Row>
          <Row label={n.networkId} stacked>
            <span class="mono wrap">{settings.activeNetwork.networkId}</span>
          </Row>
          <Row label={n.rulesVersion}>
            <span class="mono" data-rules-in-force>
              {rulesInForce(
                meshStatus?.nodes ?? [],
                settings.activeNetwork.networkId,
                settings.activeNetwork.rulesVersion,
              )}
            </span>
          </Row>
          <Row label={n.compare} hint={n.compareHint}>
            <button type="button" class="btn small" disabled={comparing} onClick={() => void compare()}>
              {comparing ? n.comparing : n.compareBtn}
            </button>
          </Row>
          {comparison && (
            <div
              class={`row result ${
                comparison.comparedNodes < 2 ? 'warn' : comparison.consistent ? 'good' : 'bad'
              }`}
            >
              <Icon
                name={comparison.comparedNodes >= 2 && comparison.consistent ? 'check' : 'warn'}
              />
              <div class="row-text">
                <div class="row-label">
                  {comparison.comparedNodes < 2
                    ? n.compareNeedMore
                    : comparison.consistent
                      ? n.compareOk(comparison.comparedNodes)
                      : n.compareMismatch}
                </div>
                {comparison.samples.length > 0 && (
                  <div class="row-hint fingerprints">
                    {comparison.samples.map((sample) => (
                      <span key={sample.url}>
                        {sample.nodeName || hostOf(sample.url)}{' '}
                        <span class="mono">{sample.globalRootXor.slice(0, 12)}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </details>
    </>
  );
}
