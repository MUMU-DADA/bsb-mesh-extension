import { useState } from 'preact/hooks';
import {
  isMainNetwork,
  MAINNET_PROFILE,
  networksForDisplay,
  type NetworkProfile,
  type SavedNetwork,
} from '../../../core/networks';
import { hostPattern, isFirefoxFamily } from '../../../core/platform';
import type { ConsensusCheckResult, MeshNodeRecord, NodeWork } from '../../../core/types';
import { normalizeNodeUrl, rulesInForce } from '../../../mesh/router';
import type { BasicActionResponse, NetworkLookResponse } from '../../../messaging/protocol';
import { ask } from '../../../messaging/channel';
import { ConfirmDialog, Dialog } from '../../../ui/Dialog';
import { Icon, Switch } from '../../../ui/kit';
import { nodeState, summarizeNetwork, type NodeState } from '../../../ui/node-state';
import { NodeMap } from '../preview/NodeMap';
import { Group, Row, Stage, type SectionProps } from './shared';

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
  // Networks: the address to look at, what its node said, the name to give it.
  const [joinAddress, setJoinAddress] = useState('');
  const [looking, setLooking] = useState(false);
  const [look, setLook] = useState<NetworkLookResponse | null>(null);
  const [joinName, setJoinName] = useState('');
  const [joining, setJoining] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [removing, setRemoving] = useState<SavedNetwork | null>(null);

  /** What a network is called on the page: the main network by its word for it. */
  const nameOf = (profile: NetworkProfile) =>
    isMainNetwork(profile.networkId) ? n.mainName : profile.name;
  const activeId = settings.activeNetwork.networkId;
  /** The network in use as a sentence names it. */
  const inSentence = isMainNetwork(activeId)
    ? t.options.identity.off.mainNet
    : t.options.identity.off.named(settings.activeNetwork.name);
  const networks = networksForDisplay(settings);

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

  const lookAt = async () => {
    const wanted = normalizeNodeUrl(joinAddress.trim(), true);
    if (!wanted) {
      if (joinAddress.trim()) notify(t.errors.invalidNodeUrl, false);
      return;
    }
    // (Firefox: asked straight from the click, before anything is awaited.)
    const access = askAccess([wanted]);
    setLooking(true);
    try {
      await access;
      const res = (await ask({ type: 'LOOK_AT_NETWORK', url: wanted })) as NetworkLookResponse;
      if (res.ok && res.sighting && res.url) {
        setJoinName(res.knownName ?? res.suggestedName ?? '');
        setLook(res);
      } else {
        notify(res.error ?? t.common.failed, false);
      }
    } finally {
      setLooking(false);
    }
  };

  const join = async () => {
    if (!look?.ok || !look.sighting || !look.url) return;
    const name = look.isMain
      ? n.mainName
      : (look.knownName ?? (joinName.trim() || look.suggestedName || ''));
    setJoining(true);
    try {
      const res = (await ask({
        type: 'JOIN_NETWORK',
        url: look.url,
        networkId: look.sighting.networkId,
        name: joinName,
      })) as BasicActionResponse;
      if (res.ok) {
        setLook(null);
        setJoinAddress('');
        await reload();
        notify(n.joined(name));
      } else {
        notify(res.error ?? t.common.failed, false);
      }
    } finally {
      setJoining(false);
    }
  };

  const switchTo = async (entry: SavedNetwork) => {
    setSwitching(true);
    try {
      const res = (await ask({
        type: 'SWITCH_NETWORK',
        networkId: entry.profile.networkId,
      })) as BasicActionResponse;
      await reload();
      if (res.ok) {
        notify(n.joined(nameOf(entry.profile)));
      } else {
        notify(res.error ?? t.common.failed, false);
      }
    } finally {
      setSwitching(false);
    }
  };

  const removeSaved = async (entry: SavedNetwork) => {
    const res = (await ask({
      type: 'REMOVE_NETWORK',
      networkId: entry.profile.networkId,
    })) as BasicActionResponse;
    setRemoving(null);
    await reload();
    if (!res.ok) notify(res.error ?? t.common.failed, false);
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

  /** The node's own part of the time. That lookups have to wait there is only said when they do. */
  const work = ({ avgMs, queueMs }: NodeWork) => {
    const inMs = (ms: number) => (ms < 1 ? '<1' : String(Math.round(ms)));
    const busy = queueMs >= 10 && queueMs >= avgMs / 3;
    return (
      <span class={busy ? 'busy' : undefined} title={n.workHint}>
        {busy ? n.workQueue(inMs(avgMs), inMs(queueMs)) : n.work(inMs(avgMs))}
      </span>
    );
  };

  const needsAccess = nodes.some((entry) => entry.state === 'needsAccess');
  const net = summarizeNetwork(meshStatus?.nodes ?? [], settings);
  const netText =
    net.kind === 'ready'
      ? n.ready
      : net.kind === 'down'
        ? t.popup.netDown
        : net.kind === 'needsAccess'
          ? t.popup.netNeedsAccess
          : t.popup.netNone;
  const netTone = net.kind === 'ready' ? 'good' : net.kind === 'down' ? 'bad' : 'warn';
  /** The picture shows the nodes that take part; those the user's choices leave out are in the list. */
  const inUse = nodes
    .filter(({ state }) => state !== 'notUsed')
    .map(({ node, state }) => ({
      node,
      state,
      name: node.nodeName || hostOf(node.url),
      says:
        state === 'ok' && node.rttMs !== null ? `${Math.round(node.rttMs)} ms` : stateText(node, state),
    }));

  return (
    <>
      <Stage
        title={t.options.nav.network}
        lead={n.intro}
        class="net-stage"
        side={inUse.length > 0 ? <NodeMap nodes={inUse} /> : undefined}
      >
        <p class={`net-state ${netTone}`}>
          <i>
            <Icon name={netTone === 'good' ? 'check' : 'warn'} />
          </i>
          {netText}
        </p>
        {net.kind === 'ready' && (
          <p class="hero-label">{n.readyHint(inSentence, net.ready)}</p>
        )}
        {net.kind === 'down' && <p class="hero-label">{n.downHint}</p>}
        <button type="button" class="btn" disabled={checking} onClick={() => void recheck()}>
          <Icon name="refresh" />
          {checking ? n.checking : n.recheck}
        </button>
      </Stage>

      <section class="group" data-networks>
        <div class="group-about">
          <h2 class="group-title">{n.networksTitle}</h2>
          <p class="group-hint">{n.networksHint}</p>
        </div>
        <div class="rows">
          {networks.map((entry) => {
            const id = entry.profile.networkId;
            const main = isMainNetwork(id);
            const active = id === activeId;
            const where = main ? '' : entry.profile.bootstrapPeers[0];
            return (
              <div class={`row network${active ? ' is-active' : ''}`} key={id} data-network={id}>
                <Icon name="globe" />
                <div class="row-text">
                  <div class="row-label">
                    {nameOf(entry.profile)}
                    {main && <span class="tag">{n.builtIn}</span>}
                    {active && <span class="tag accent">{n.inUse}</span>}
                  </div>
                  <div class="row-hint">
                    <span class="mono" title={id}>
                      {id.slice(0, 12)}
                    </span>
                    {where && <span class="mono">{hostOf(where)}</span>}
                  </div>
                </div>
                <div class="row-control">
                  {!active && (
                    <button
                      type="button"
                      class="btn small"
                      data-switch
                      disabled={switching}
                      onClick={() => void switchTo(entry)}
                    >
                      {n.switchTo}
                    </button>
                  )}
                  {!main && !active && (
                    <button
                      type="button"
                      class="btn quiet small icon-only"
                      data-remove-network
                      title={t.common.remove}
                      aria-label={t.common.remove}
                      onClick={() => setRemoving(entry)}
                    >
                      <Icon name="trash" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          <Row label={n.joinTitle} hint={n.joinHint} stacked>
            <form
              class="inline"
              data-join
              onSubmit={(e) => {
                e.preventDefault();
                void lookAt();
              }}
            >
              <input
                class="input grow mono"
                type="url"
                inputMode="url"
                spellcheck={false}
                placeholder={n.joinPlaceholder}
                value={joinAddress}
                onInput={(e) => setJoinAddress((e.target as HTMLInputElement).value)}
              />
              <button type="submit" class="btn" disabled={looking || !joinAddress.trim()}>
                <Icon name="eye" />
                {looking ? n.looking : n.look}
              </button>
            </form>
          </Row>
        </div>
      </section>

      <section class="group">
        <div class="group-about">
          <h2 class="group-title">
            {isMainNetwork(activeId) ? n.nodesOfMain : n.nodesOf(settings.activeNetwork.name)}
          </h2>
          <p class="group-hint">{n.nodesHint}</p>
        </div>
        <div class="rows">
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
                    {state === 'ok' && node.work && work(node.work)}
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
          {needsAccess && (
            <p class="note warn">
              <Icon name="warn" />
              <span>{n.grantHint}</span>
            </p>
          )}
        </div>
      </section>

      <Group title={n.moreNodes}>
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

      <details class="group more">
        <summary class="group-about">
          <span class="group-title">
            {n.advanced}
            <Icon name="chevron" />
          </span>
        </summary>
        <div class="rows">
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

      {look?.ok && look.sighting && look.url && (
        <LookDialog
          t={t}
          look={look}
          name={joinName}
          setName={setJoinName}
          busy={joining}
          onJoin={() => void join()}
          onClose={() => setLook(null)}
        />
      )}

      {removing && (
        <ConfirmDialog
          title={n.removeTitle}
          text={n.removeText(nameOf(removing.profile))}
          confirmLabel={t.common.remove}
          cancelLabel={t.common.cancel}
          danger
          onConfirm={() => void removeSaved(removing)}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  );
}

/** What the node at the address said about its network, and whether to join it. */
function LookDialog(props: {
  t: SectionProps['t'];
  look: NetworkLookResponse;
  name: string;
  setName: (name: string) => void;
  busy: boolean;
  onJoin: () => void;
  onClose: () => void;
}) {
  const { t, look } = props;
  const n = t.options.network;
  const s = look.sighting!;
  const isNew = !look.isMain && !look.isActive && !look.knownName;
  const title = look.isActive
    ? n.lookTitleActive
    : look.isMain
      ? n.lookTitleMain
      : look.knownName
        ? n.lookTitleKnown(look.knownName)
        : n.lookTitle;
  const siteNames = t.common.siteNames as Record<string, string>;
  const warnings = [
    !s.established && n.warnNotEstablished,
    !s.rulesSupported && n.warnRulesUnsupported,
    s.anchors === 0 && n.warnNoAnchors,
  ].filter((w): w is string => Boolean(w));
  return (
    <Dialog
      title={title}
      closeLabel={t.common.cancel}
      onClose={props.onClose}
      busy={props.busy}
      footer={
        look.isActive ? (
          <button type="button" class="btn primary" onClick={props.onClose}>
            {t.common.close}
          </button>
        ) : (
          <>
            <button type="button" class="btn" disabled={props.busy} onClick={props.onClose}>
              {t.common.cancel}
            </button>
            <button
              type="button"
              class="btn primary"
              data-confirm
              disabled={props.busy}
              onClick={props.onJoin}
            >
              {isNew ? n.joinBtn : n.switchBtn}
            </button>
          </>
        )
      }
    >
      <dl class="net-facts" data-look>
        <dt>{n.fNetworkId}</dt>
        <dd class="mono wrap" data-network-id>
          {s.networkId}
        </dd>
        <dt>{n.fNode}</dt>
        <dd>
          {s.nodeName || hostOf(look.url ?? '')}
          {s.version && <span class="quiet"> · {n.version(s.version)}</span>}
        </dd>
        <dt>{n.fAnchors}</dt>
        <dd>{n.anchorsCount(s.anchors)}</dd>
        <dt>{n.fRules}</dt>
        <dd class="mono">{s.rulesInForce}</dd>
        {s.sites.length > 0 && (
          <>
            <dt>{n.fSites}</dt>
            <dd>{s.sites.map((site) => siteNames[site] ?? site).join(' · ')}</dd>
          </>
        )}
      </dl>
      {warnings.map((text) => (
        <p class="note warn" key={text}>
          <Icon name="warn" />
          <span>{text}</span>
        </p>
      ))}
      {isNew && (
        <label class="dialog-field">
          <span>{n.fName}</span>
          <input
            class="input"
            type="text"
            maxLength={40}
            value={props.name}
            onInput={(e) => props.setName((e.target as HTMLInputElement).value)}
          />
        </label>
      )}
      {isNew && <p class="quiet-text">{n.joinNote}</p>}
    </Dialog>
  );
}
