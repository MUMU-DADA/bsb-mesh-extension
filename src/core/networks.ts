export interface NetworkProfile {
  /** Human-readable profile ID (e.g. "mainnet", "custom"). */
  id: string;
  /** Human-readable display name. */
  name: string;
  /** Expected bsb-mesh network_id; nodes with a mismatched network_id are rejected. */
  networkId: string;
  /** Expected combined genesis hash (empty string skips strict genesis hash pinning). */
  genesisHash: string;
  /** Per-site v2 SHA-256 genesis fingerprints for optional verification. */
  genesisHashes: Record<string, string>;
  /** Protocol rules version expected by this profile. */
  rulesVersion: number;
  /** Initial HTTPS seed nodes used for bootstrap discovery. */
  bootstrapPeers: readonly string[];
}

/**
 * Official bsb-mesh-mainnet profile, synchronized with bsb-mesh/networks/mainnet.toml.
 * Genesis activated 2026-12-13 21:59 UTC (Epoch 1.0, rules_version=8).
 */
export const MAINNET_PROFILE: NetworkProfile = {
  id: 'mainnet',
  name: 'bsb-mesh-mainnet',
  networkId: 'cc94bddaa6aa39c44479c3caba39b4cc69dbceae25680409ba1ce819101c927d',
  genesisHash: '037172124ae9d9c1e88d14cf0afd20919b56c9d5ec5d89eba4b510a116ba0f07',
  genesisHashes: {
    Bilibili: '3c3423b266b4baef0b3b9f5398cd33fe31cd5666a6886905b98980c8296656b5',
    YouTube: 'ecfcb56d666b30765487d3db96a7955e18f499c1bebf0ca630bbcb9cb84022c0',
  },
  rulesVersion: 8,
  bootstrapPeers: [
    'https://bsb-mesh01.mumudada.xyz',
    'https://bsb-mesh02.mumudada.xyz',
  ],
} as const;
