import { MAINNET_PROFILE } from '../../core/networks';

export function OptionsApp() {
  return (
    <main style={{ maxWidth: '720px', margin: '32px auto', padding: '0 20px', fontFamily: 'sans-serif' }}>
      <h1>bsb-mesh Extension Settings</h1>
      <p>
        Default network: <code>{MAINNET_PROFILE.name}</code>
      </p>
      <p>
        Network ID: <code>{MAINNET_PROFILE.networkId}</code>
      </p>
      <p>Category behavior, node pinning, site toggles, and userID management will be built here.</p>
    </main>
  );
}
