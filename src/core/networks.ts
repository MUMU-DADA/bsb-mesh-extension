export interface NetworkProfile {
  /** Human-readable profile ID (e.g. "mainnet", "net-<first characters of its ID>"). */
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

/*
 * Other networks.
 *
 * Anybody can start a bsb-mesh network of their own from a genesis (the server's
 * `init --new-network`); the main network is the one this extension knows when it is installed,
 * not the only one it may use. The user joins another network by giving the address of one of its
 * nodes, and switches between the networks they joined; one is in use at a time, and the main
 * network can always be gone back to.
 *
 * What the user chose about nodes (their own nodes, the pinned one, whether community nodes are
 * used) belongs to one network: a node of one network is no use in another. The choices of the
 * network in use are the settings' own fields (`customNodes`, `pinnedNodeUrl`,
 * `useCommunityNodes`), as before there was more than one network; those of the others are kept
 * with them in the list (`savedNetworks`) and come back when the user switches to them.
 *
 * The identity is the same in every network: the user's key is theirs, not a network's.
 */

/** What the user chose about the nodes of one network. */
export interface NodeChoices {
  customNodes: string[];
  pinnedNodeUrl: string | null;
  useCommunityNodes: boolean;
}

/** A network the user can switch to, with what they chose about its nodes when they left it. */
export interface SavedNetwork extends NodeChoices {
  profile: NetworkProfile;
  /** When it was joined; 0 for the main network. */
  addedAt: number;
}

/** The settings this module works on (a part of `ExtensionSettings`). */
export interface NetworkSettings extends NodeChoices {
  activeNetwork: NetworkProfile;
  savedNetworks: SavedNetwork[];
}

export const NO_NODE_CHOICES: NodeChoices = {
  customNodes: [],
  pinnedNodeUrl: null,
  useCommunityNodes: false,
};

/** More than anybody uses, few enough to look through. */
export const MAX_SAVED_NETWORKS = 12;
/** A network is known by a few addresses at most; discovery finds the rest. */
export const MAX_BOOTSTRAP_PEERS = 6;
export const MAX_NETWORK_NAME = 40;

const isHex64 = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

export function isMainNetwork(networkId: string): boolean {
  return networkId === MAINNET_PROFILE.networkId;
}

/** An address a profile may name: https, or http to this machine. (The same rule as for nodes.) */
function cleanPeer(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname);
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) return null;
    if (parsed.username || parsed.password) return null;
    return `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

/** A name as it is shown: one line, no more than `MAX_NETWORK_NAME` characters. */
export function cleanNetworkName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // (Control characters and line breaks become blanks.)
  const flat = [...raw]
    .map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return [...flat].slice(0, MAX_NETWORK_NAME).join('');
}

/**
 * A stored profile as it can be used, or `null`. The main network is always the one built into
 * this version (a stored copy may be from an older version, with fewer addresses).
 */
export function readProfile(raw: unknown): NetworkProfile | null {
  const p = raw as Partial<NetworkProfile> | null | undefined;
  if (!p || typeof p !== 'object' || !isHex64(p.networkId)) return null;
  if (isMainNetwork(p.networkId)) return MAINNET_PROFILE;
  const peers = [
    ...new Set((Array.isArray(p.bootstrapPeers) ? p.bootstrapPeers : []).map(cleanPeer)),
  ].filter((u): u is string => Boolean(u));
  const hashes: Record<string, string> = {};
  if (p.genesisHashes && typeof p.genesisHashes === 'object') {
    for (const [site, hash] of Object.entries(p.genesisHashes)) {
      if (isHex64(hash)) hashes[site] = hash;
    }
  }
  return {
    id: typeof p.id === 'string' && p.id ? p.id : `net-${p.networkId.slice(0, 12)}`,
    name: cleanNetworkName(p.name) || p.networkId.slice(0, 12),
    networkId: p.networkId,
    genesisHash: isHex64(p.genesisHash) ? p.genesisHash : '',
    genesisHashes: hashes,
    rulesVersion:
      typeof p.rulesVersion === 'number' && Number.isInteger(p.rulesVersion) && p.rulesVersion > 0
        ? p.rulesVersion
        : MAINNET_PROFILE.rulesVersion,
    bootstrapPeers: peers.slice(0, MAX_BOOTSTRAP_PEERS),
  };
}

function readChoices(raw: Partial<NodeChoices> | null | undefined): NodeChoices {
  return {
    customNodes: Array.isArray(raw?.customNodes)
      ? raw.customNodes.filter((u): u is string => typeof u === 'string')
      : [],
    pinnedNodeUrl: typeof raw?.pinnedNodeUrl === 'string' ? raw.pinnedNodeUrl : null,
    useCommunityNodes: raw?.useCommunityNodes === true,
  };
}

/** The entries of a stored list that make sense, each network once. */
function readEntries(raw: unknown): SavedNetwork[] {
  const out: SavedNetwork[] = [];
  const seen = new Set<string>();
  for (const entry of Array.isArray(raw) ? raw : []) {
    const e = entry as Partial<SavedNetwork> | null;
    const profile = readProfile(e?.profile);
    if (!profile || seen.has(profile.networkId)) continue;
    seen.add(profile.networkId);
    out.push({
      profile,
      ...readChoices(e),
      addedAt: typeof e?.addedAt === 'number' && e.addedAt > 0 ? e.addedAt : 0,
    });
  }
  return out;
}

/**
 * The list as it can be used: entries that make sense, each network once, the main network and
 * the one in use always in it.
 */
export function readSavedNetworks(raw: unknown, active: NetworkProfile): SavedNetwork[] {
  const out = readEntries(raw);
  const has = (id: string) => out.some((entry) => entry.profile.networkId === id);
  if (!has(MAINNET_PROFILE.networkId)) {
    out.unshift({ profile: MAINNET_PROFILE, ...NO_NODE_CHOICES, addedAt: 0 });
  }
  if (!has(active.networkId)) {
    out.push({ profile: active, ...NO_NODE_CHOICES, addedAt: 0 });
  }
  return out;
}

/**
 * The list after a backup of the settings was restored: the networks in the backup join the list,
 * as far as there is room; one that is in the list already takes what the backup says about its
 * nodes. The network in use keeps what is chosen now (a backup's choices for the network it was
 * using come with its other settings).
 */
export function withRestoredNetworks<S extends NetworkSettings>(settings: S, raw: unknown): S {
  const list = [...settings.savedNetworks];
  for (const entry of readEntries(raw)) {
    const id = entry.profile.networkId;
    if (id === settings.activeNetwork.networkId) continue;
    const at = list.findIndex((known) => known.profile.networkId === id);
    if (at >= 0) {
      list[at] = { ...entry, addedAt: list[at]!.addedAt || entry.addedAt };
    } else if (list.length < MAX_SAVED_NETWORKS) {
      list.push(entry);
    }
  }
  return { ...settings, savedNetworks: list };
}

/** The list for the page: the main network first, then the others in the order they were joined. */
export function networksForDisplay(settings: NetworkSettings): SavedNetwork[] {
  const active = settings.activeNetwork.networkId;
  return [...settings.savedNetworks]
    .map((entry) =>
      entry.profile.networkId === active
        ? {
            ...entry,
            profile: settings.activeNetwork,
            customNodes: settings.customNodes,
            pinnedNodeUrl: settings.pinnedNodeUrl,
            useCommunityNodes: settings.useCommunityNodes,
          }
        : entry,
    )
    .sort(
      (a, b) =>
        Number(isMainNetwork(b.profile.networkId)) - Number(isMainNetwork(a.profile.networkId)) ||
        a.addedAt - b.addedAt,
    );
}

/**
 * Puts a network in use. What the user chose about the nodes of the network they leave goes into
 * its entry; those of the network they go to come out of its entry (nothing, for a new one). A
 * network that is not in the list yet joins it; for one that is, the addresses given are added to
 * those it is known by. `null`: the list is full.
 */
export function useNetwork<S extends NetworkSettings>(
  settings: S,
  wanted: NetworkProfile,
  now: number,
): S | null {
  const from = settings.activeNetwork.networkId;
  const leaving: NodeChoices = {
    customNodes: settings.customNodes,
    pinnedNodeUrl: settings.pinnedNodeUrl,
    useCommunityNodes: settings.useCommunityNodes,
  };
  let list = settings.savedNetworks.map((entry) =>
    entry.profile.networkId === from
      ? { ...entry, profile: settings.activeNetwork, ...leaving }
      : entry,
  );
  const known = list.find((entry) => entry.profile.networkId === wanted.networkId);
  let target: SavedNetwork;
  if (known) {
    const profile = isMainNetwork(wanted.networkId)
      ? MAINNET_PROFILE
      : {
          ...known.profile,
          bootstrapPeers: [
            ...new Set([...wanted.bootstrapPeers, ...known.profile.bootstrapPeers]),
          ].slice(0, MAX_BOOTSTRAP_PEERS),
        };
    target = { ...known, profile };
    list = list.map((entry) => (entry.profile.networkId === wanted.networkId ? target : entry));
  } else {
    if (list.length >= MAX_SAVED_NETWORKS) return null;
    target = {
      profile: isMainNetwork(wanted.networkId) ? MAINNET_PROFILE : wanted,
      ...NO_NODE_CHOICES,
      addedAt: now,
    };
    list = [...list, target];
  }
  if (wanted.networkId === from) {
    // Already in use: only the addresses may have grown.
    return { ...settings, activeNetwork: target.profile, savedNetworks: list };
  }
  return {
    ...settings,
    activeNetwork: target.profile,
    savedNetworks: list,
    customNodes: target.customNodes,
    pinnedNodeUrl: target.pinnedNodeUrl,
    useCommunityNodes: target.useCommunityNodes,
  };
}

/**
 * Takes a network out of the list. Not the main network, not the one in use. `null`: not possible.
 */
export function removeNetwork<S extends NetworkSettings>(settings: S, networkId: string): S | null {
  if (isMainNetwork(networkId) || networkId === settings.activeNetwork.networkId) return null;
  if (!settings.savedNetworks.some((entry) => entry.profile.networkId === networkId)) return null;
  return {
    ...settings,
    savedNetworks: settings.savedNetworks.filter((entry) => entry.profile.networkId !== networkId),
  };
}

/**
 * What one node says about its network, as far as joining it is concerned
 * (`GET /mesh/v1/network`).
 */
export interface NetworkSighting {
  networkId: string;
  genesisHash: string;
  rulesInForce: number;
  established: boolean;
  /** `false`: the node's program is too old for the rules in force there; it takes no writes. */
  rulesSupported: boolean;
  anchors: number;
  /** Other nodes it knows, and how many of them answer. */
  peers: number;
  healthyPeers: number;
  sites: string[];
  nodeName: string;
  version: string;
}

/** Makes sense of a node's answer about its network, or `null` if it is not one. */
export function readSighting(raw: unknown): NetworkSighting | null {
  const s = raw as Record<string, unknown> | null;
  if (!s || typeof s !== 'object' || !isHex64(s.network_id)) return null;
  const num = (v: unknown, fallback = 0) =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  const peers = (s.peers && typeof s.peers === 'object' ? s.peers : {}) as Record<string, unknown>;
  return {
    networkId: s.network_id,
    genesisHash: isHex64(s.genesis_hash) ? s.genesis_hash : '',
    rulesInForce: num(s.active_rules_version, num(s.rules_version, MAINNET_PROFILE.rulesVersion)),
    established: s.established !== false,
    rulesSupported: s.rules_supported !== false,
    anchors: Array.isArray(s.anchors) ? s.anchors.length : 0,
    peers: num(peers.total),
    healthyPeers: num(peers.healthy),
    sites: Array.isArray(s.enabled_services)
      ? s.enabled_services.filter((x): x is string => typeof x === 'string').slice(0, 8)
      : [],
    nodeName: cleanNetworkName(s.node_name),
    version: typeof s.version === 'string' ? cleanNetworkName(s.version) : '',
  };
}

/** What a network joined at `url` is called until the user calls it something else: its host. */
export function defaultNetworkName(url: string): string {
  try {
    return cleanNetworkName(new URL(url).hostname) || cleanNetworkName(url);
  } catch {
    return cleanNetworkName(url);
  }
}

/** The profile of a network the user joins at the address `url`, under the name they gave it. */
export function profileFromSighting(
  url: string,
  sighting: NetworkSighting,
  name: string,
): NetworkProfile {
  if (isMainNetwork(sighting.networkId)) return MAINNET_PROFILE;
  return {
    id: `net-${sighting.networkId.slice(0, 12)}`,
    name: cleanNetworkName(name) || defaultNetworkName(url),
    networkId: sighting.networkId,
    genesisHash: sighting.genesisHash,
    genesisHashes: {},
    rulesVersion: sighting.rulesInForce,
    bootstrapPeers: [url],
  };
}
