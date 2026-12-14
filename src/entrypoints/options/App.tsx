import { useEffect, useState } from 'preact/hooks';
import {
  CATEGORY_METAS,
  getAllowedBehaviorsForCategory,
  getCategoryColor,
} from '../../core/categories';
import { eventToKeybindString, type KeybindConfig } from '../../core/keybinds';
import { MAINNET_PROFILE } from '../../core/networks';
import type { CategoryBehavior, ConsensusCheckResult } from '../../core/types';
import { getMessages } from '../../i18n';
import type {
  BasicActionResponse,
  MeshStatusResponse,
  NativeIdentityResponse,
} from '../../messaging/protocol';
import {
  createDefaultSettings,
  type ExtensionSettings,
  type LocaleCode,
} from '../../storage/schema';

type OptionsTab = 'general' | 'categories' | 'mesh' | 'identity';

const KEYBIND_ORDER: readonly (keyof KeybindConfig)[] = [
  'skipOrPoi',
  'undoSkip',
  'toggleMark',
  'togglePanel',
  'stepFrameBack',
  'stepFrameForward',
];

export function OptionsApp() {
  const [tab, setTab] = useState<OptionsTab>('general');
  const [settings, setSettings] = useState<ExtensionSettings>(createDefaultSettings());
  const [meshStatus, setMeshStatus] = useState<MeshStatusResponse | null>(null);
  const [consensus, setConsensus] = useState<ConsensusCheckResult | null>(null);
  const [identity, setIdentity] = useState<NativeIdentityResponse | null>(null);
  const [customNodeInput, setCustomNodeInput] = useState('');
  const [showSeed, setShowSeed] = useState(false);
  const [seedDraft, setSeedDraft] = useState('');
  const [displayNameDraft, setDisplayNameDraft] = useState('');
  const [updatingName, setUpdatingName] = useState(false);
  const [recordingKey, setRecordingKey] = useState<keyof KeybindConfig | null>(null);
  const [copiedField, setCopiedField] = useState<'keyId' | 'seed' | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const t = getMessages(settings.locale);

  const notify = (text: string, ok = true) => {
    setToast({ ok, text });
    window.setTimeout(() => setToast(null), 3_500);
  };

  const loadAll = async () => {
    const [s, st] = await Promise.all([
      browser.runtime.sendMessage({ type: 'GET_SETTINGS' }) as Promise<ExtensionSettings>,
      browser.runtime.sendMessage({ type: 'GET_MESH_STATUS' }) as Promise<MeshStatusResponse>,
    ]);
    if (s) setSettings(s);
    if (st) setMeshStatus(st);
  };

  const loadNativeIdentity = async () => {
    const res = (await browser.runtime.sendMessage({
      type: 'GET_NATIVE_IDENTITY',
    })) as NativeIdentityResponse;
    setIdentity(res);
    setSeedDraft(res.masterSeedHex);
    setDisplayNameDraft(res.displayName);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    if (tab === 'identity') {
      void loadNativeIdentity();
    }
  }, [tab]);

  useEffect(() => {
    if (!recordingKey) return;
    const onCaptureKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingKey(null);
        return;
      }
      const combo = eventToKeybindString(e);
      if (!combo) return;
      const target = recordingKey;
      setRecordingKey(null);
      void savePatch({
        keybinds: {
          ...settings.keybinds,
          [target]: combo,
        },
      });
    };
    window.addEventListener('keydown', onCaptureKey, true);
    return () => window.removeEventListener('keydown', onCaptureKey, true);
  }, [recordingKey, settings.keybinds]);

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

  const copyText = (field: 'keyId' | 'seed', value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedField(field);
    window.setTimeout(() => setCopiedField(null), 1_500);
  };

  const handleImportSeed = async () => {
    const res = (await browser.runtime.sendMessage({
      type: 'IMPORT_MASTER_SEED',
      masterSeedHex: seedDraft,
    })) as BasicActionResponse;
    if (res.ok) {
      notify(t.savedToast);
      await loadNativeIdentity();
      await loadAll();
    } else {
      notify(res.error ?? 'Invalid master seed', false);
    }
  };

  const handleRotateSeed = async () => {
    if (!window.confirm(t.rotateKeyConfirm)) {
      return;
    }
    const res = (await browser.runtime.sendMessage({
      type: 'ROTATE_MASTER_SEED',
    })) as BasicActionResponse;
    if (res.ok) {
      notify(t.savedToast);
      await loadNativeIdentity();
      await loadAll();
    }
  };

  const handleImportKeyFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const res = (await browser.runtime.sendMessage({
      type: 'IMPORT_MASTER_SEED',
      masterSeedHex: text,
    })) as BasicActionResponse;
    if (res.ok) {
      notify(t.savedToast);
      await loadNativeIdentity();
      await loadAll();
    } else {
      notify(res.error ?? 'Invalid .key file (expected 64 lowercase hex seed on line 1)', false);
    }
  };

  const handleDownloadKeyFile = () => {
    if (!identity?.masterSeedHex) return;
    // Matches bsb-mesh secret key file format (Line 1: 64 lowercase hex seed; Suite 1 default).
    const blob = new Blob([`${identity.masterSeedHex}\n`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bsb-mesh-identity-${identity.keyId.slice(0, 8)}.key`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUpdateDisplayName = async () => {
    if (!displayNameDraft.trim()) return;
    setUpdatingName(true);
    try {
      const res = (await browser.runtime.sendMessage({
        type: 'SET_DISPLAY_NAME',
        displayName: displayNameDraft.trim(),
      })) as BasicActionResponse;
      if (res.ok) {
        notify(t.savedToast);
        await loadNativeIdentity();
      } else {
        notify(res.error ?? 'Failed to broadcast display profile', false);
      }
    } finally {
      setUpdatingName(false);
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
      if (tab === 'identity') {
        await loadNativeIdentity();
      }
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
            {MAINNET_PROFILE.name} · rules v{MAINNET_PROFILE.rulesVersion} · Suite-1 Ed25519 + ML-DSA-44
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
              checked={settings.showSkipNotice}
              onChange={(e) =>
                void savePatch({
                  showSkipNotice: (e.target as HTMLInputElement).checked,
                })
              }
            />
            <span>{t.showSkipNoticeLabel}</span>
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

          <div class="field-row">
            <label>{t.minSkipDurationLabel}</label>
            <input
              type="number"
              min={0}
              max={60}
              step={0.5}
              value={settings.minSkipDurationSec}
              onChange={(e) =>
                void savePatch({
                  minSkipDurationSec: Math.max(
                    0,
                    Math.min(60, Number((e.target as HTMLInputElement).value) || 0),
                  ),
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
            {KEYBIND_ORDER.map((key) => {
              const isRec = recordingKey === key;
              const currentVal = settings.keybinds[key];
              return (
                <div class="field-row" key={key}>
                  <label>{t.keybindLabels[key]}</label>
                  <div class="keybind-control">
                    <button
                      type="button"
                      class={`key-record-btn ${isRec ? 'recording' : 'secondary'}`}
                      onClick={() => setRecordingKey(isRec ? null : key)}
                    >
                      {isRec ? t.keybindRecording : currentVal || t.keybindUnset}
                    </button>
                    {currentVal && (
                      <button
                        type="button"
                        class="secondary btn-xs"
                        onClick={() =>
                          void savePatch({
                            keybinds: {
                              ...settings.keybinds,
                              [key]: '',
                            },
                          })
                        }
                      >
                        {t.keybindClearBtn}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <hr />
          <h3>
            {t.whitelistTitle} ({settings.whitelistedChannels.length})
          </h3>
          <p class="muted">{t.whitelistHint}</p>
          {settings.whitelistedChannels.length === 0 ? (
            <p class="muted">{t.whitelistEmpty}</p>
          ) : (
            <div class="node-table">
              {settings.whitelistedChannels.map((ch) => (
                <div class="node-row" key={`${ch.service}:${ch.id}`}>
                  <div>
                    <div class="cat-title">
                      <strong>{ch.name}</strong>
                      <span class="site-badge">{ch.service}</span>
                    </div>
                    <div class="mono">{ch.id}</div>
                  </div>
                  <button
                    type="button"
                    class="danger"
                    onClick={() =>
                      void savePatch({
                        whitelistedChannels: settings.whitelistedChannels.filter(
                          (item) => !(item.service === ch.service && item.id === ch.id),
                        ),
                      })
                    }
                  >
                    {t.removeBtn}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'categories' && (
        <section class="panel">
          <div class="category-list">
            {CATEGORY_METAS.map((meta) => {
              const info = t.categories[meta.id];
              const allowed = getAllowedBehaviorsForCategory(meta.id);
              const rawCurrent = settings.categoryBehaviors[meta.id] ?? meta.defaultBehavior;
              const current = allowed.includes(rawCurrent) ? rawCurrent : allowed[0]!;
              const activeColor = getCategoryColor(meta.id, settings.categoryColors);
              const hasCustomColor = Boolean(settings.categoryColors[meta.id]);
              return (
                <div class="cat-row" key={meta.id}>
                  <div class="cat-info">
                    <input
                      type="color"
                      class="color-picker"
                      title={info?.name ?? meta.id}
                      value={activeColor}
                      onInput={(e) => {
                        const val = (e.target as HTMLInputElement).value;
                        void savePatch(
                          {
                            categoryColors: {
                              ...settings.categoryColors,
                              [meta.id]: val,
                            },
                          },
                          true,
                        );
                      }}
                    />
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
                  <div class="cat-controls">
                    {hasCustomColor && (
                      <button
                        type="button"
                        class="secondary btn-xs"
                        onClick={() => {
                          const next = { ...settings.categoryColors };
                          delete next[meta.id];
                          void savePatch({ categoryColors: next });
                        }}
                      >
                        {t.resetColorBtn}
                      </button>
                    )}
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
                      {allowed.map((b) => (
                        <option key={b} value={b}>
                          {t.behaviors[b]}
                        </option>
                      ))}
                    </select>
                  </div>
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
            <button type="button" class="secondary" onClick={() => void handleVerifyConsensus()}>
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
                      <span class="site-badge">
                        {node.isAnchor ? t.anchorRole : t.communityRole}
                      </span>
                      <span class="site-badge">
                        PoW {node.submitPowBits}/{node.votePowBits}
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
          <div class="identity-hero">
            <div class="identity-hero-text">
              <div class="cat-title">
                <strong>{t.identityTransferTitle}</strong>
                <span class="site-badge">Suite 0x01 · Ed25519 + ML-DSA-44</span>
              </div>
              <p class="muted">{t.identityTransferDesc}</p>
            </div>
            <div class="identity-hero-actions">
              <button
                type="button"
                class="btn-lg"
                disabled={!identity?.masterSeedHex}
                onClick={handleDownloadKeyFile}
              >
                📤 {t.downloadKeyBtn}
              </button>
              <label class="file-btn btn-lg import-primary">
                📥 {t.importIdentityFileBtn}
                <input
                  type="file"
                  accept=".key,.txt,text/plain"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const input = e.target as HTMLInputElement;
                    void handleImportKeyFile(input.files?.[0]);
                    input.value = '';
                  }}
                />
              </label>
              <button type="button" class="danger btn-lg" onClick={() => void handleRotateSeed()}>
                🔄 {t.rotateKeyBtn}
              </button>
            </div>
          </div>

          <div class="consensus-box err">{t.keyIsolationWarning}</div>

          <h3>{t.keyIdLabel}</h3>
          <div class="inline-form">
            <input type="text" readOnly value={identity?.keyId ?? ''} />
            <button
              type="button"
              class="secondary"
              disabled={!identity?.keyId}
              onClick={() => identity && copyText('keyId', identity.keyId)}
            >
              {copiedField === 'keyId' ? t.copiedBtn : t.copyBtn}
            </button>
          </div>

          <h3>{t.masterSeedLabel}</h3>
          <p class="muted">{t.masterSeedHint}</p>
          <div class="inline-form">
            {showSeed ? (
              <input
                type="text"
                value={seedDraft}
                onInput={(e) => setSeedDraft((e.target as HTMLInputElement).value)}
              />
            ) : (
              <input
                type="password"
                value={seedDraft}
                onInput={(e) => setSeedDraft((e.target as HTMLInputElement).value)}
              />
            )}
            <button type="button" class="secondary" onClick={() => setShowSeed((v) => !v)}>
              {showSeed ? t.hideBtn : t.revealBtn}
            </button>
            <button
              type="button"
              class="secondary"
              onClick={() => copyText('seed', seedDraft)}
            >
              {copiedField === 'seed' ? t.copiedBtn : t.copyBtn}
            </button>
            <button type="button" onClick={() => void handleImportSeed()}>
              {t.importSeedBtn}
            </button>
          </div>

          <hr />
          <h3>{t.usernameLabel}</h3>
          <p class="muted">
            {identity && identity.displayProfileRev > 0
              ? t.claimedRevLabel(identity.displayProfileRev)
              : t.lazyClaimHint}
          </p>
          <div class="inline-form">
            <input
              type="text"
              value={displayNameDraft}
              maxLength={64}
              onInput={(e) => setDisplayNameDraft((e.target as HTMLInputElement).value)}
            />
            <button
              type="button"
              disabled={updatingName}
              onClick={() => void handleUpdateDisplayName()}
            >
              {updatingName ? '...' : t.setUsernameBtn}
            </button>
          </div>

          {identity?.info && (
            <>
              <hr />
              <h3>{t.userStatsTitle}</h3>
              <div class="stats-row">
                <div class="stat-card">
                  <span class="muted">{t.userSubmissionsLabel}</span>
                  <strong>{identity.info.segmentCount ?? 0}</strong>
                </div>
                <div class="stat-card">
                  <span class="muted">{t.userViewsLabel}</span>
                  <strong>{identity.info.viewCount ?? 0}</strong>
                </div>
                <div class="stat-card">
                  <span class="muted">{t.userMinutesSavedLabel}</span>
                  <strong>{(identity.info.minutesSaved ?? 0).toFixed(1)}</strong>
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
