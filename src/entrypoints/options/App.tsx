import { useEffect, useState } from 'preact/hooks';
import { CATEGORY_METAS } from '../../core/categories';
import { generateUserId } from '../../core/hash';
import { MAINNET_PROFILE } from '../../core/networks';
import type {
  CategoryBehavior,
  ConsensusCheckResult,
  UserInfoResponse,
} from '../../core/types';
import { getMessages } from '../../i18n';
import type {
  BasicActionResponse,
  MeshStatusResponse,
  UserInfoResultResponse,
} from '../../messaging/protocol';
import {
  createDefaultSettings,
  type ExtensionSettings,
  type LocaleCode,
} from '../../storage/schema';

type OptionsTab = 'general' | 'categories' | 'mesh' | 'identity';

const BEHAVIOR_OPTIONS: readonly CategoryBehavior[] = [
  'auto_skip',
  'manual_skip',
  'mute',
  'show_only',
  'ignore',
];

export function OptionsApp() {
  const [tab, setTab] = useState<OptionsTab>('general');
  const [settings, setSettings] = useState<ExtensionSettings>(createDefaultSettings());
  const [meshStatus, setMeshStatus] = useState<MeshStatusResponse | null>(null);
  const [consensus, setConsensus] = useState<ConsensusCheckResult | null>(null);
  const [userInfo, setUserInfo] = useState<UserInfoResponse | null>(null);
  const [customNodeInput, setCustomNodeInput] = useState('');
  const [showUserId, setShowUserId] = useState(false);
  const [userIdDraft, setUserIdDraft] = useState('');
  const [usernameDraft, setUsernameDraft] = useState('');
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const t = getMessages(settings.locale);

  const notify = (text: string, ok = true) => {
    setToast({ ok, text });
    window.setTimeout(() => setToast(null), 3_000);
  };

  const loadAll = async () => {
    const [s, st] = await Promise.all([
      browser.runtime.sendMessage({ type: 'GET_SETTINGS' }) as Promise<ExtensionSettings>,
      browser.runtime.sendMessage({ type: 'GET_MESH_STATUS' }) as Promise<MeshStatusResponse>,
    ]);
    if (s) {
      setSettings(s);
      setUserIdDraft(s.userId ?? '');
    }
    if (st) setMeshStatus(st);
  };

  const loadUserInfo = async () => {
    const res = (await browser.runtime.sendMessage({
      type: 'GET_USER_INFO',
    })) as UserInfoResultResponse;
    if (res.userId) {
      setUserIdDraft(res.userId);
      setSettings((prev) => ({ ...prev, userId: res.userId }));
    }
    if (res.ok && res.info) {
      setUserInfo(res.info);
      if (res.info.userName) {
        setUsernameDraft(res.info.userName);
      }
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    if (tab === 'identity') {
      void loadUserInfo();
    }
  }, [tab]);

  const savePatch = async (patch: Partial<ExtensionSettings>, silent = false) => {
    const next = (await browser.runtime.sendMessage({
      type: 'SAVE_SETTINGS',
      patch,
    })) as ExtensionSettings;
    setSettings(next);
    if (!silent) {
      notify(t.savedToast);
    }
  };

  const handleAddNode = async () => {
    if (!customNodeInput.trim()) return;
    const res = (await browser.runtime.sendMessage({
      type: 'ADD_CUSTOM_NODE',
      url: customNodeInput.trim(),
    })) as BasicActionResponse;
    if (res.ok) {
      setCustomNodeInput('');
      await loadAll();
      notify(t.savedToast);
    } else {
      notify(res.error ?? 'Failed to add node', false);
    }
  };

  const handleRemoveNode = async (url: string) => {
    await browser.runtime.sendMessage({ type: 'REMOVE_CUSTOM_NODE', url });
    await loadAll();
  };

  const handleVerifyConsensus = async () => {
    const res = (await browser.runtime.sendMessage({
      type: 'VERIFY_CONSENSUS',
    })) as ConsensusCheckResult;
    setConsensus(res);
    await loadAll();
  };

  const handleSaveUserId = async () => {
    const trimmed = userIdDraft.trim();
    if (trimmed.length < 8 || trimmed.length > 256) {
      notify('userID must be 8..256 characters', false);
      return;
    }
    await savePatch({ userId: trimmed });
    await loadUserInfo();
  };

  const handleUpdateUsername = async () => {
    if (!usernameDraft.trim()) return;
    const res = (await browser.runtime.sendMessage({
      type: 'SET_USERNAME',
      username: usernameDraft.trim(),
    })) as BasicActionResponse;
    if (res.ok) {
      notify(t.savedToast);
      await loadUserInfo();
    } else {
      notify(res.error ?? 'Failed to update username', false);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bsb-mesh-extension-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Partial<ExtensionSettings>;
      await savePatch(parsed);
      await loadAll();
    } catch {
      notify('Invalid JSON file', false);
    }
  };

  const handleReset = async () => {
    const next = (await browser.runtime.sendMessage({
      type: 'RESET_SETTINGS',
    })) as ExtensionSettings;
    setSettings(next);
    notify(t.savedToast);
  };

  return (
    <div class="options-page">
      <header class="top-bar">
        <div>
          <h1>{t.optionsTitle}</h1>
          <p class="muted">
            {MAINNET_PROFILE.name} · rules v{MAINNET_PROFILE.rulesVersion}
          </p>
        </div>
        {toast && <div class={`toast-pill ${toast.ok ? 'ok' : 'err'}`}>{toast.text}</div>}
      </header>

      <nav class="tabs">
        {(['general', 'categories', 'mesh', 'identity'] as const).map((id) => (
          <button
            key={id}
            type="button"
            class={`tab ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
          >
            {id === 'general'
              ? t.tabGeneral
              : id === 'categories'
                ? t.tabCategories
                : id === 'mesh'
                  ? t.tabMesh
                  : t.tabIdentity}
          </button>
        ))}
      </nav>

      {tab === 'general' && (
        <section class="panel">
          <div class="field-row">
            <label>{t.languageLabel}</label>
            <select
              value={settings.locale}
              onChange={(e) =>
                void savePatch({ locale: (e.target as HTMLSelectElement).value as LocaleCode })
              }
            >
              <option value="zh-CN">简体中文</option>
              <option value="en">English</option>
            </select>
          </div>

          <label class="check-row">
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) =>
                void savePatch({ enabled: (e.target as HTMLInputElement).checked })
              }
            />
            <span>{t.enabledLabel}</span>
          </label>

          <label class="check-row">
            <input
              type="checkbox"
              checked={settings.showProgressBarSegments}
              onChange={(e) =>
                void savePatch({
                  showProgressBarSegments: (e.target as HTMLInputElement).checked,
                })
              }
            />
            <span>{t.showProgressBarLabel}</span>
          </label>

          <label class="check-row">
            <input
              type="checkbox"
              checked={settings.showFullVideoLabels}
              onChange={(e) =>
                void savePatch({
                  showFullVideoLabels: (e.target as HTMLInputElement).checked,
                })
              }
            />
            <span>{t.showFullLabelsLabel}</span>
          </label>

          <label class="check-row">
            <input
              type="checkbox"
              checked={settings.showPlayerButtons}
              onChange={(e) =>
                void savePatch({
                  showPlayerButtons: (e.target as HTMLInputElement).checked,
                })
              }
            />
            <span>{t.showPlayerButtonsLabel}</span>
          </label>

          <label class="check-row">
            <input
              type="checkbox"
              checked={settings.trackSkipViews}
              onChange={(e) =>
                void savePatch({
                  trackSkipViews: (e.target as HTMLInputElement).checked,
                })
              }
            />
            <span>{t.trackSkipViewsLabel}</span>
          </label>

          <div class="field-row">
            <label>{t.noticeDurationLabel}</label>
            <input
              type="number"
              min={1}
              max={30}
              value={Math.round(settings.noticeDurationMs / 1000)}
              onChange={(e) =>
                void savePatch({
                  noticeDurationMs: Math.max(1, Number((e.target as HTMLInputElement).value)) * 1000,
                })
              }
            />
          </div>

          <hr />
          <h3>{t.siteTogglesTitle}</h3>
          <div class="site-grid">
            {Object.entries(settings.enabledSites).map(([site, enabled]) => (
              <label class="site-card" key={site}>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) =>
                    void savePatch({
                      enabledSites: {
                        ...settings.enabledSites,
                        [site]: (e.target as HTMLInputElement).checked,
                      },
                    })
                  }
                />
                <strong>{site}</strong>
              </label>
            ))}
          </div>

          <hr />
          <h3>{t.keybindsTitle}</h3>
          <div class="keybind-grid">
            {(
              [
                ['skipOrPoi', 'Skip / Highlight (POI)'],
                ['undoSkip', 'Undo Skip'],
                ['toggleMark', 'Start / End Mark'],
                ['togglePanel', 'Toggle Segment Panel'],
              ] as const
            ).map(([key, label]) => (
              <div class="field-row" key={key}>
                <label>{label}</label>
                <input
                  type="text"
                  value={settings.keybinds[key]}
                  onChange={(e) =>
                    void savePatch({
                      keybinds: {
                        ...settings.keybinds,
                        [key]: (e.target as HTMLInputElement).value.trim(),
                      },
                    })
                  }
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'categories' && (
        <section class="panel">
          <div class="category-list">
            {CATEGORY_METAS.map((meta) => {
              const info = t.categories[meta.id];
              const current = settings.categoryBehaviors[meta.id] ?? meta.defaultBehavior;
              return (
                <div class="cat-row" key={meta.id}>
                  <div class="cat-info">
                    <span class="dot" style={{ background: meta.color }} />
                    <div>
                      <div class="cat-title">
                        <strong>{info?.name ?? meta.id}</strong>
                        <span class="site-badge">
                          {meta.sites[0] === '*' ? 'All' : meta.sites.join(', ')}
                        </span>
                      </div>
                      <p class="muted">{info?.desc ?? ''}</p>
                    </div>
                  </div>
                  <select
                    value={current}
                    onChange={(e) =>
                      void savePatch({
                        categoryBehaviors: {
                          ...settings.categoryBehaviors,
                          [meta.id]: (e.target as HTMLSelectElement).value as CategoryBehavior,
                        },
                      })
                    }
                  >
                    {BEHAVIOR_OPTIONS.map((b) => (
                      <option key={b} value={b}>
                        {t.behaviors[b]}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {tab === 'mesh' && (
        <section class="panel">
          <div class="info-box">
            <div>
              <strong>{settings.activeNetwork.name}</strong>
            </div>
            <div class="mono">network_id: {settings.activeNetwork.networkId}</div>
            <div class="mono">genesis_hash: {settings.activeNetwork.genesisHash}</div>
          </div>

          <div class="inline-form">
            <input
              type="url"
              placeholder={t.addCustomNodePlaceholder}
              value={customNodeInput}
              onInput={(e) => setCustomNodeInput((e.target as HTMLInputElement).value)}
            />
            <button type="button" onClick={() => void handleAddNode()}>
              {t.addNodeBtn}
            </button>
            <button
              type="button"
              class="secondary"
              onClick={() => void handleVerifyConsensus()}
            >
              {t.verifyConsensus}
            </button>
          </div>

          {consensus && (
            <div class={`consensus-box ${consensus.consistent ? 'ok' : 'err'}`}>
              {consensus.comparedNodes < 2
                ? t.consensusNeedMore
                : consensus.consistent
                  ? `✓ ${t.consensusOk} (${consensus.comparedNodes} nodes)`
                  : `✕ ${consensus.mismatches.join('; ')}`}
            </div>
          )}

          <div class="node-table">
            {(meshStatus?.nodes ?? []).map((node) => {
              const isPinned = settings.pinnedNodeUrl === node.url;
              return (
                <div class="node-row" key={node.url}>
                  <div>
                    <div class="cat-title">
                      <strong>{node.nodeName || node.url}</strong>
                      <span class="site-badge">{node.isAnchor ? t.anchorRole : t.communityRole}</span>
                      <span class="site-badge">
                        {node.readOnly ? t.readOnlyTag : t.writableTag}
                      </span>
                      {node.rttMs !== null && <span class="site-badge">{node.rttMs} ms</span>}
                    </div>
                    <div class="mono">{node.url}</div>
                    <div class="muted">
                      Services: {node.enabledServices.join(', ') || 'probing...'}
                      {node.globalRootXor ? ` · root ${node.globalRootXor.slice(0, 12)}…` : ''}
                    </div>
                  </div>
                  <div class="row-actions">
                    <button
                      type="button"
                      class={isPinned ? '' : 'secondary'}
                      onClick={() =>
                        void savePatch({ pinnedNodeUrl: isPinned ? null : node.url })
                      }
                    >
                      {isPinned ? t.unpinNode : t.pinNode}
                    </button>
                    {node.source === 'custom' && (
                      <button
                        type="button"
                        class="danger"
                        onClick={() => void handleRemoveNode(node.url)}
                      >
                        {t.removeBtn}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {tab === 'identity' && (
        <section class="panel">
          <h3>{t.userIdLabel}</h3>
          <p class="muted">{t.userIdHint}</p>
          <div class="inline-form">
            {showUserId ? (
              <input
                type="text"
                value={userIdDraft}
                onInput={(e) => setUserIdDraft((e.target as HTMLInputElement).value)}
              />
            ) : (
              <input
                type="password"
                value={userIdDraft}
                onInput={(e) => setUserIdDraft((e.target as HTMLInputElement).value)}
              />
            )}
            <button type="button" class="secondary" onClick={() => setShowUserId((v) => !v)}>
              {showUserId ? t.hideBtn : t.revealBtn}
            </button>
            <button
              type="button"
              class="secondary"
              onClick={() => {
                void navigator.clipboard.writeText(userIdDraft);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1_500);
              }}
            >
              {copied ? t.copiedBtn : t.copyBtn}
            </button>
            <button
              type="button"
              class="secondary"
              onClick={() => setUserIdDraft(generateUserId())}
            >
              {t.regenerateBtn}
            </button>
            <button type="button" onClick={() => void handleSaveUserId()}>
              {t.saveBtn}
            </button>
          </div>

          <hr />
          <h3>{t.usernameLabel}</h3>
          <div class="inline-form">
            <input
              type="text"
              value={usernameDraft}
              onInput={(e) => setUsernameDraft((e.target as HTMLInputElement).value)}
            />
            <button type="button" onClick={() => void handleUpdateUsername()}>
              {t.setUsernameBtn}
            </button>
          </div>

          {userInfo && (
            <>
              <hr />
              <h3>{t.userStatsTitle}</h3>
              <div class="stats-row">
                <div class="stat-card">
                  <span class="muted">{t.userSubmissionsLabel}</span>
                  <strong>{userInfo.segmentCount ?? 0}</strong>
                </div>
                <div class="stat-card">
                  <span class="muted">{t.userViewsLabel}</span>
                  <strong>{userInfo.viewCount ?? 0}</strong>
                </div>
                <div class="stat-card">
                  <span class="muted">{t.userMinutesSavedLabel}</span>
                  <strong>{(userInfo.minutesSaved ?? 0).toFixed(1)}</strong>
                </div>
              </div>
            </>
          )}

          <hr />
          <div class="row-actions">
            <button type="button" class="secondary" onClick={handleExportJson}>
              {t.exportConfigBtn}
            </button>
            <label class="file-btn">
              {t.importConfigBtn}
              <input
                type="file"
                accept="application/json"
                style={{ display: 'none' }}
                onChange={(e) =>
                  void handleImportJson((e.target as HTMLInputElement).files?.[0])
                }
              />
            </label>
            <button type="button" class="danger" onClick={() => void handleReset()}>
              {t.resetDefaultsBtn}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
