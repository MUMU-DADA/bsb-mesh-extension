import { useEffect, useState } from 'preact/hooks';
import { getMessages } from '../../i18n';
import type { MeshStatusResponse } from '../../messaging/protocol';

export function App() {
  const [status, setStatus] = useState<MeshStatusResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const t = getMessages('zh-CN');

  useEffect(() => {
    void (async () => {
      try {
        const res = (await browser.runtime.sendMessage({
          type: 'GET_MESH_STATUS',
        })) as MeshStatusResponse;
        setStatus(res);
      } catch {
        setStatus(null);
      }
    })();
  }, []);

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

  return (
    <main class="popup">
      <header class="header">
        <div>
          <h1>{t.appName}</h1>
          <p class="subtitle">{t.tagline}</p>
        </div>
        <span class="badge">{status?.nodes.length ? t.statusHealthy : t.statusNoNodes}</span>
      </header>

      <section class="card">
        <div class="row">
          <span class="label">{t.networkLabel}</span>
          <code class="value">{status?.networkName ?? 'bsb-mesh-mainnet'}</code>
        </div>
        <div class="row">
          <span class="label">{t.nodesLabel}</span>
          <span class="value">{status?.nodes.length ?? 0}</span>
        </div>
      </section>

      {status && status.nodes.length > 0 && (
        <ul class="node-list">
          {status.nodes.map((node) => (
            <li key={node.url} class="node-item">
              <div class="node-main">
                <strong>{node.nodeName || new URL(node.url).hostname}</strong>
                <span class="meta">
                  {node.isAnchor ? 'Anchor' : 'Community'}
                  {node.rttMs !== null ? ` · ${node.rttMs} ms` : ''}
                </span>
              </div>
              <div class="node-url">{node.url}</div>
            </li>
          ))}
        </ul>
      )}

      <footer class="actions">
        <button type="button" onClick={handleRefresh} disabled={refreshing}>
          {refreshing ? '...' : t.refreshNodes}
        </button>
        <button type="button" class="secondary" onClick={() => void browser.runtime.openOptionsPage()}>
          {t.openOptions}
        </button>
      </footer>
    </main>
  );
}
