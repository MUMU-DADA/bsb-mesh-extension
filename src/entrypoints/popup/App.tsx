import { useEffect, useState } from 'preact/hooks';
import { formatTime } from '../../core/categories';
import type { ConsensusCheckResult } from '../../core/types';
import { getMessages } from '../../i18n';
import type { MeshStatusResponse, TabVideoStateResponse } from '../../messaging/protocol';
import { createDefaultSettings, type ExtensionSettings, type LocaleCode } from '../../storage/schema';

function formatSavedDuration(seconds: number, locale: LocaleCode): string {
  if (!Number.isFinite(seconds) || seconds < 1) {
    return locale === 'zh-CN' ? '0 秒' : '0s';
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return locale === 'zh-CN' ? `${hrs} 小时 ${remMins} 分` : `${hrs}h ${remMins}m`;
  }
  if (mins > 0) {
    return locale === 'zh-CN' ? `${mins} 分 ${secs} 秒` : `${mins}m ${secs}s`;
  }
  return locale === 'zh-CN' ? `${secs} 秒` : `${secs}s`;
}

export function App() {
  const [settings, setSettings] = useState<ExtensionSettings>(createDefaultSettings());
  const [status, setStatus] = useState<MeshStatusResponse | null>(null);
  const [tabState, setTabState] = useState<TabVideoStateResponse | null>(null);
  const [activeTabId, setActiveTabId] = useState<number | null>(null);
  const [consensus, setConsensus] = useState<ConsensusCheckResult | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const t = getMessages(settings.locale);

  const loadActiveTabState = async () => {
    try {
      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      const tabId = tabs[0]?.id;
      if (typeof tabId !== 'number') {
        setActiveTabId(null);
        setTabState(null);
        return;
      }
      setActiveTabId(tabId);
      const resp = (await browser.tabs.sendMessage(tabId, {
        type: 'GET_TAB_STATE',
      })) as TabVideoStateResponse | undefined;
      setTabState(resp?.active ? resp : null);
    } catch {
      setTabState(null);
    }
  };

  const sendTabAction = async (
    action: 'open_panel' | 'toggle_mark' | 'refresh_segments' | 'toggle_whitelist',
  ) => {
    if (activeTabId === null) return;
    try {
      await browser.tabs.sendMessage(activeTabId, { type: 'TAB_ACTION', action });
      if (action === 'open_panel') {
        window.close();
        return;
      }
      await loadActiveTabState();
    } catch {
      // Ignore if tab navigated away.
    }
  };

  const loadAll = async () => {
    try {
      const [s, st] = await Promise.all([
        browser.runtime.sendMessage({ type: 'GET_SETTINGS' }) as Promise<ExtensionSettings>,
        browser.runtime.sendMessage({ type: 'GET_MESH_STATUS' }) as Promise<MeshStatusResponse>,
      ]);
      if (s) setSettings(s);
      if (st) setStatus(st);
    } catch {
      // Ignore transient startup race
    }
  };

  useEffect(() => {
    void loadAll();
    void loadActiveTabState();
  }, []);

  const updateSettings = async (patch: Partial<ExtensionSettings>) => {
    const next = (await browser.runtime.sendMessage({
      type: 'SAVE_SETTINGS',
      patch,
    })) as ExtensionSettings;
    setSettings(next);
    const st = (await browser.runtime.sendMessage({
      type: 'GET_MESH_STATUS',
    })) as MeshStatusResponse;
    setStatus(st);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const res = (await browser.runtime.sendMessage({
        type: 'REFRESH_MESH_POOL',
      })) as MeshStatusResponse;
      setStatus(res);
    } finally {
      setRefreshing(false);
    }
  };

  const handleVerifyConsensus = async () => {
    setVerifying(true);
    try {
      const res = (await browser.runtime.sendMessage({
        type: 'VERIFY_CONSENSUS',
      })) as ConsensusCheckResult;
      setConsensus(res);
      await loadAll();
    } finally {
      setVerifying(false);
    }
  };

  const healthyCount = status?.nodes.filter((n) => n.consecutiveFailures === 0).length ?? 0;

  return (
    <main class="popup">
      <header class="header">
        <div>
          <div class="title-row">
            <h1>{t.appName}</h1>
            <button
              type="button"
              class="lang-pill"
              onClick={() =>
                void updateSettings({ locale: settings.locale === 'zh-CN' ? 'en' : 'zh-CN' })
              }
            >
              {settings.locale === 'zh-CN' ? 'EN' : '中文'}
            </button>
          </div>
          <p class="subtitle">{t.tagline}</p>
        </div>

        <label class="switch" title={t.enabledLabel}>
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) =>
              void updateSettings({ enabled: (e.target as HTMLInputElement).checked })
            }
          />
          <span class="slider" />
        </label>
      </header>

      {tabState?.active && (
        <section class="card video-card">
          <div class="row">
            <span class="label">
              <strong>
                {t.currentVideoTitle} · {tabState.service}
              </strong>
            </span>
            <span class="badge-ok">{t.currentVideoSegments(tabState.segmentCount ?? 0)}</span>
          </div>
          <div class="row">
            <code class="value">{tabState.videoId}</code>
            {tabState.channelWhitelisted ? (
              <span class="tag ro">{t.whitelistedBadge}</span>
            ) : (
              (tabState.autoSkippedSeconds ?? 0) >= 1 && (
                <span class="label">
                  {t.netDurationSummary(
                    formatTime(tabState.netDurationSeconds ?? 0),
                    formatTime(tabState.autoSkippedSeconds ?? 0),
                  )}
                </span>
              )
            )}
          </div>
          {tabState.channelId && tabState.channelName && (
            <div class="row">
              <span class="channel-ellipsis" title={tabState.channelName}>
                👤 {tabState.channelName}
              </span>
              <button
                type="button"
                class={`pin-btn ${tabState.channelWhitelisted ? 'active' : ''}`}
                onClick={() => void sendTabAction('toggle_whitelist')}
              >
                {tabState.channelWhitelisted
                  ? `★ ${t.whitelistedChannelBtn}`
                  : `☆ ${t.whitelistChannelBtn}`}
              </button>
            </div>
          )}
          <div class="video-actions">
            <button type="button" onClick={() => void sendTabAction('open_panel')}>
              {t.openPlayerPanelBtn}
            </button>
            <button
              type="button"
              class="secondary"
              onClick={() => void sendTabAction('toggle_mark')}
            >
              {tabState.isMarking ? t.finishMarkBtn : t.quickMarkBtn}
            </button>
            <button
              type="button"
              class="secondary"
              onClick={() => void sendTabAction('refresh_segments')}
            >
              {t.quickRefreshBtn}
            </button>
          </div>
        </section>
      )}

      <section class="stats-grid">
        <div class="stat-box">
          <span class="stat-label">{t.skipsCountLabel}</span>
          <strong class="stat-val">{status?.localStats.totalSkips ?? 0}</strong>
        </div>
        <div class="stat-box">
          <span class="stat-label">{t.savedTimeLabel}</span>
          <strong class="stat-val">
            {formatSavedDuration(status?.localStats.totalSavedSeconds ?? 0, settings.locale)}
          </strong>
        </div>
      </section>

      <section class="card">
        <div class="row">
          <span class="label">{t.networkLabel}</span>
          <code class="value">{status?.networkName ?? settings.activeNetwork.name}</code>
        </div>
        {status?.keyId && (
          <div class="row">
            <span class="label">PQ Identity</span>
            <code class="value" title={`key_id: ${status.keyId}`}>
              {status.displayName}
            </code>
          </div>
        )}
        <div class="row">
          <span class="label">{t.nodesLabel}</span>
          <span class="badge-ok">
            {healthyCount}/{status?.nodes.length ?? 0} ·{' '}
            {healthyCount > 0 ? t.statusHealthy : t.statusNoNodes}
          </span>
        </div>
        {consensus && (
          <div
            class={`consensus-bar ${
              consensus.comparedNodes < 2
                ? 'warn'
                : consensus.consistent
                  ? 'ok'
                  : 'err'
            }`}
          >
            {consensus.comparedNodes < 2
              ? t.consensusNeedMore
              : consensus.consistent
                ? `✓ ${t.consensusOk} (${consensus.comparedNodes})`
                : `✕ ${t.consensusMismatch}`}
          </div>
        )}
      </section>

      {status && status.nodes.length > 0 && (
        <ul class="node-list">
          {status.nodes.map((node) => {
            const isPinned = status.pinnedNodeUrl === node.url;
            const online = node.consecutiveFailures === 0;
            return (
              <li key={node.url} class={`node-item ${online ? '' : 'offline'}`}>
                <div class="node-top">
                  <div class="node-title">
                    <span class={`status-dot ${online ? 'on' : 'off'}`} />
                    <strong>{node.nodeName || new URL(node.url).hostname}</strong>
                    <span class="tag">{node.isAnchor ? t.anchorRole : t.communityRole}</span>
                    <span class="tag rw">PoW {node.submitPowBits}</span>
                  </div>
                  <button
                    type="button"
                    class={`pin-btn ${isPinned ? 'active' : ''}`}
                    onClick={() =>
                      void updateSettings({ pinnedNodeUrl: isPinned ? null : node.url })
                    }
                  >
                    {isPinned ? t.unpinNode : t.pinNode}
                  </button>
                </div>
                <div class="node-meta">
                  <span>{node.enabledServices.join(' · ') || 'Bilibili · YouTube'}</span>
                  <span>{node.rttMs !== null ? `${node.rttMs} ms` : '—'}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <footer class="actions">
        <button type="button" onClick={handleRefresh} disabled={refreshing}>
          {refreshing ? '...' : t.refreshNodes}
        </button>
        <button type="button" class="secondary" onClick={handleVerifyConsensus} disabled={verifying}>
          {verifying ? '...' : t.verifyConsensus}
        </button>
        <button type="button" class="secondary" onClick={() => void browser.runtime.openOptionsPage()}>
          {t.openOptions}
        </button>
      </footer>
    </main>
  );
}
