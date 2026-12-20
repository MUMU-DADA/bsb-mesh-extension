import { describe, expect, it } from 'vitest';
import {
  cleanNetworkName,
  defaultNetworkName,
  MAINNET_PROFILE,
  MAX_BOOTSTRAP_PEERS,
  MAX_NETWORK_NAME,
  MAX_SAVED_NETWORKS,
  NO_NODE_CHOICES,
  networksForDisplay,
  profileFromSighting,
  readProfile,
  readSavedNetworks,
  readSighting,
  removeNetwork,
  useNetwork,
  withRestoredNetworks,
  type NetworkProfile,
  type NetworkSettings,
} from '../src/core/networks';
import {
  createDefaultSettings,
  mergeSettingsWithDefaults,
  NETWORK_SETTING_FIELDS,
} from '../src/storage/schema';

const LAB_ID = 'ab'.repeat(32);
const CLUB_ID = 'cd'.repeat(32);
const NOW = 1_800_000_000_000;

function lab(over: Partial<NetworkProfile> = {}): NetworkProfile {
  return {
    id: 'net-abababababab',
    name: 'Lab',
    networkId: LAB_ID,
    genesisHash: 'ef'.repeat(32),
    genesisHashes: {},
    rulesVersion: 9,
    bootstrapPeers: ['https://lab.example.org'],
    ...over,
  };
}

/** Settings on the main network, with choices about its nodes. */
function onMain(): NetworkSettings {
  return {
    activeNetwork: MAINNET_PROFILE,
    savedNetworks: readSavedNetworks([], MAINNET_PROFILE),
    customNodes: ['https://mine.example.org'],
    pinnedNodeUrl: 'https://mine.example.org',
    useCommunityNodes: true,
  };
}

/** What `/mesh/v1/network` answers (bsb-mesh 0.1.7), shortened. */
function answer(over: Record<string, unknown> = {}) {
  return {
    protocol: 'bsb-mesh/v1',
    version: '0.1.7',
    network_id: LAB_ID,
    genesis_hash: 'ef'.repeat(32),
    node_pubkey: '12'.repeat(32),
    node_name: 'lab-node-1',
    bridge_pubkey: '34'.repeat(32),
    public_url: 'https://lab.example.org',
    service_url: 'https://lab.example.org',
    established: true,
    rules_version: 8,
    active_rules_version: 9,
    max_supported_rules_version: 9,
    rules_supported: true,
    supported_services: ['Bilibili', 'YouTube'],
    enabled_services: ['Bilibili'],
    pow: { submit_pow_bits: 0, vote_pow_bits: 0 },
    capabilities: {},
    anchors: ['56'.repeat(32), '78'.repeat(32)],
    peers: { total: 3, healthy: 2, degraded: 1, quarantined: 0, healthy_urls: [] },
    ...over,
  };
}

describe('a network profile as it is stored', () => {
  it('is always the built-in one for the main network, whatever an older version stored', () => {
    const stale = { ...MAINNET_PROFILE, bootstrapPeers: ['https://bsb-mesh01.mumudada.xyz'] };
    expect(readProfile(stale)).toBe(MAINNET_PROFILE);
    expect(readProfile({ networkId: MAINNET_PROFILE.networkId })).toBe(MAINNET_PROFILE);
  });

  it('keeps of another network only what makes sense', () => {
    const read = readProfile({
      networkId: LAB_ID,
      name: 'Lab\nnetwork\u0007  of   ours',
      genesisHash: 'not a hash',
      genesisHashes: { Bilibili: '01'.repeat(32), YouTube: 'nope' },
      rulesVersion: 'nine',
      bootstrapPeers: [
        'https://lab.example.org/',
        'https://lab.example.org',
        'http://lab.example.org',
        'https://user:secret@lab2.example.org',
        'http://127.0.0.1:19951',
        42,
        'https://a.example.org',
        'https://b.example.org',
        'https://c.example.org',
        'https://d.example.org',
        'https://e.example.org',
      ],
    });
    expect(read).not.toBeNull();
    expect(read!.name).toBe('Lab network of ours');
    expect(read!.id).toBe(`net-${LAB_ID.slice(0, 12)}`);
    expect(read!.genesisHash).toBe('');
    expect(read!.genesisHashes).toEqual({ Bilibili: '01'.repeat(32) });
    expect(read!.rulesVersion).toBe(MAINNET_PROFILE.rulesVersion);
    // https, or http to this machine; each once; without a trailing slash; a few at most.
    expect(read!.bootstrapPeers).toEqual([
      'https://lab.example.org',
      'http://127.0.0.1:19951',
      'https://a.example.org',
      'https://b.example.org',
      'https://c.example.org',
      'https://d.example.org',
    ]);
    expect(read!.bootstrapPeers.length).toBe(MAX_BOOTSTRAP_PEERS);
  });

  it('is nothing without a network ID', () => {
    expect(readProfile(null)).toBeNull();
    expect(readProfile({ name: 'x' })).toBeNull();
    expect(readProfile({ networkId: 'AB'.repeat(32) })).toBeNull();
    expect(readProfile({ networkId: LAB_ID.slice(2) })).toBeNull();
  });

  it('has a name of one line and limited length', () => {
    expect(cleanNetworkName('  a\tb\r\nc  ')).toBe('a b c');
    expect([...cleanNetworkName('网'.repeat(60))].length).toBe(MAX_NETWORK_NAME);
    expect(cleanNetworkName(7)).toBe('');
    expect(readProfile({ networkId: LAB_ID, name: '   ' })!.name).toBe(LAB_ID.slice(0, 12));
  });
});

describe('the list of networks', () => {
  it('always holds the main network and the one in use, each once', () => {
    expect(readSavedNetworks(undefined, MAINNET_PROFILE)).toEqual([
      { profile: MAINNET_PROFILE, ...NO_NODE_CHOICES, addedAt: 0 },
    ]);
    const list = readSavedNetworks(
      [
        { profile: lab(), customNodes: ['https://x.example.org', 3], useCommunityNodes: 'yes', addedAt: 5 },
        { profile: lab({ name: 'again' }) },
        { profile: { networkId: 'junk' } },
        'junk',
      ],
      lab(),
    );
    expect(list.map((e) => e.profile.networkId)).toEqual([MAINNET_PROFILE.networkId, LAB_ID]);
    expect(list[1]).toMatchObject({
      customNodes: ['https://x.example.org'],
      pinnedNodeUrl: null,
      useCommunityNodes: false,
      addedAt: 5,
    });
    // A network in use that the list lost is put back.
    const back = readSavedNetworks([], lab());
    expect(back.map((e) => e.profile.networkId)).toEqual([MAINNET_PROFILE.networkId, LAB_ID]);
  });

  it('shows the main network first, then the others as they were joined', () => {
    let s = useNetwork(onMain(), lab(), NOW)!;
    s = useNetwork(s, lab({ networkId: CLUB_ID, name: 'Club' }), NOW + 1)!;
    s = useNetwork(s, MAINNET_PROFILE, NOW + 2)!;
    const shown = networksForDisplay(s);
    expect(shown.map((e) => e.profile.networkId)).toEqual([
      MAINNET_PROFILE.networkId,
      LAB_ID,
      CLUB_ID,
    ]);
    // The one in use shows what is chosen now, not what was stashed.
    const changed = { ...s, customNodes: ['https://new.example.org'] };
    expect(networksForDisplay(changed)[0]!.customNodes).toEqual(['https://new.example.org']);
  });
});

describe('switching networks', () => {
  it('keeps the choices about the nodes of each network with that network', () => {
    const start = onMain();
    const onLab = useNetwork(start, lab(), NOW)!;
    expect(onLab.activeNetwork.networkId).toBe(LAB_ID);
    // Nothing of the main network is used in the other one.
    expect(onLab.customNodes).toEqual([]);
    expect(onLab.pinnedNodeUrl).toBeNull();
    expect(onLab.useCommunityNodes).toBe(false);
    const stashed = onLab.savedNetworks.find((e) => e.profile.networkId === MAINNET_PROFILE.networkId);
    expect(stashed).toMatchObject({
      customNodes: ['https://mine.example.org'],
      pinnedNodeUrl: 'https://mine.example.org',
      useCommunityNodes: true,
    });
    expect(onLab.savedNetworks.find((e) => e.profile.networkId === LAB_ID)!.addedAt).toBe(NOW);

    // Choices made there stay there.
    const chosen = { ...onLab, customNodes: ['https://labnode.example.org'], useCommunityNodes: true };
    const back = useNetwork(chosen, MAINNET_PROFILE, NOW + 10)!;
    expect(back.activeNetwork).toBe(MAINNET_PROFILE);
    expect(back.customNodes).toEqual(['https://mine.example.org']);
    expect(back.pinnedNodeUrl).toBe('https://mine.example.org');
    expect(back.useCommunityNodes).toBe(true);

    const again = useNetwork(back, lab(), NOW + 20)!;
    expect(again.customNodes).toEqual(['https://labnode.example.org']);
    expect(again.useCommunityNodes).toBe(true);
    // Joined once: still the first time.
    expect(again.savedNetworks.find((e) => e.profile.networkId === LAB_ID)!.addedAt).toBe(NOW);
    expect(again.savedNetworks.length).toBe(2);
  });

  it('adds a new address of a known network to the ones it is known by', () => {
    const onLab = useNetwork(onMain(), lab(), NOW)!;
    const chosen = { ...onLab, customNodes: ['https://labnode.example.org'] };
    const more = useNetwork(
      chosen,
      lab({ name: 'other name', bootstrapPeers: ['https://lab2.example.org'] }),
      NOW + 5,
    )!;
    expect(more.activeNetwork.bootstrapPeers).toEqual([
      'https://lab2.example.org',
      'https://lab.example.org',
    ]);
    // The name the user gave it stays; the choices too.
    expect(more.activeNetwork.name).toBe('Lab');
    expect(more.customNodes).toEqual(['https://labnode.example.org']);
  });

  it('uses the built-in main network even when given an old copy of it', () => {
    const onLab = useNetwork(onMain(), lab(), NOW)!;
    const stale = { ...MAINNET_PROFILE, bootstrapPeers: ['https://old.example.org'] };
    expect(useNetwork(onLab, stale, NOW)!.activeNetwork).toBe(MAINNET_PROFILE);
  });

  it('joins no more networks than the list holds', () => {
    let s: NetworkSettings | null = onMain();
    for (let i = 1; i < MAX_SAVED_NETWORKS; i += 1) {
      s = useNetwork(s!, lab({ networkId: i.toString(16).padStart(64, '0') }), NOW + i);
    }
    expect(s!.savedNetworks.length).toBe(MAX_SAVED_NETWORKS);
    expect(useNetwork(s!, lab(), NOW)).toBeNull();
    // Switching between the ones there still works.
    expect(useNetwork(s!, MAINNET_PROFILE, NOW)!.activeNetwork).toBe(MAINNET_PROFILE);
  });

  it('removes a network, but never the main one or the one in use', () => {
    const onLab = useNetwork(onMain(), lab(), NOW)!;
    expect(removeNetwork(onLab, MAINNET_PROFILE.networkId)).toBeNull();
    expect(removeNetwork(onLab, LAB_ID)).toBeNull();
    expect(removeNetwork(onLab, CLUB_ID)).toBeNull();
    const back = useNetwork(onLab, MAINNET_PROFILE, NOW)!;
    const removed = removeNetwork(back, LAB_ID)!;
    expect(removed.savedNetworks.map((e) => e.profile.networkId)).toEqual([MAINNET_PROFILE.networkId]);
    expect(removed.customNodes).toEqual(back.customNodes);
  });
});

describe('a backup of the settings restored', () => {
  it('brings its networks back, with what it says about their nodes', () => {
    // The backup: made on the lab network, the club network joined too, choices on the main network.
    let made = useNetwork(onMain(), lab(), NOW)!;
    made = useNetwork(made, lab({ networkId: CLUB_ID, name: 'Club' }), NOW + 1)!;
    made = { ...made, customNodes: ['https://clubnode.example.org'] };
    made = useNetwork(made, lab(), NOW + 2)!;
    const backup = JSON.parse(JSON.stringify(made.savedNetworks)) as unknown;

    // Restored into a browser on the main network that knows only the lab network, with nothing chosen.
    const here = { ...useNetwork({ ...onMain(), customNodes: [] }, lab({ name: 'Ours' }), NOW + 5)! };
    const backHome = useNetwork(here, MAINNET_PROFILE, NOW + 6)!;
    const restored = withRestoredNetworks(backHome, backup);
    expect(restored.savedNetworks.map((e) => e.profile.networkId)).toEqual([
      MAINNET_PROFILE.networkId,
      LAB_ID,
      CLUB_ID,
    ]);
    expect(restored.savedNetworks.find((e) => e.profile.networkId === CLUB_ID)).toMatchObject({
      customNodes: ['https://clubnode.example.org'],
      addedAt: NOW + 1,
    });
    // The lab network takes the backup's entry; it stays where it was in the list.
    expect(restored.savedNetworks.find((e) => e.profile.networkId === LAB_ID)).toMatchObject({
      addedAt: NOW + 5,
    });
    // The network in use keeps what is chosen now.
    expect(restored.customNodes).toEqual(backHome.customNodes);
    expect(restored.activeNetwork).toBe(MAINNET_PROFILE);
  });

  it('adds no more networks than the list holds, and ignores what makes no sense', () => {
    let s: NetworkSettings = onMain();
    for (let i = 1; i < MAX_SAVED_NETWORKS; i += 1) {
      s = useNetwork(s, lab({ networkId: i.toString(16).padStart(64, '0') }), NOW + i)!;
    }
    const full = withRestoredNetworks(s, [{ profile: lab({ networkId: CLUB_ID }) }]);
    expect(full.savedNetworks.length).toBe(MAX_SAVED_NETWORKS);
    expect(withRestoredNetworks(onMain(), 'nonsense').savedNetworks).toEqual(onMain().savedNetworks);
  });
});

describe('looking at a node before joining its network', () => {
  it('reads what joining needs from the node’s answer', () => {
    expect(readSighting(answer())).toEqual({
      networkId: LAB_ID,
      genesisHash: 'ef'.repeat(32),
      rulesInForce: 9,
      established: true,
      rulesSupported: true,
      anchors: 2,
      peers: 3,
      healthyPeers: 2,
      sites: ['Bilibili'],
      nodeName: 'lab-node-1',
      version: '0.1.7',
    });
    // Older nodes say only `rules_version`.
    const older = answer({ active_rules_version: undefined, rules_version: 7 });
    expect(readSighting(older)!.rulesInForce).toBe(7);
    const waiting = readSighting(answer({ established: false, rules_supported: false, anchors: [] }))!;
    expect(waiting).toMatchObject({ established: false, rulesSupported: false, anchors: 0 });
    // A name on one line, whatever the node sends.
    expect(readSighting(answer({ node_name: 'a\nb' }))!.nodeName).toBe('a b');
  });

  it('is nothing for an answer that is not a node’s', () => {
    expect(readSighting(null)).toBeNull();
    expect(readSighting('<html>')).toBeNull();
    expect(readSighting(answer({ network_id: 'xyz' }))).toBeNull();
  });

  it('makes a profile from it, named as the user said or after the address', () => {
    const sighting = readSighting(answer())!;
    expect(profileFromSighting('https://lab.example.org', sighting, '  Our lab ')).toEqual({
      id: `net-${LAB_ID.slice(0, 12)}`,
      name: 'Our lab',
      networkId: LAB_ID,
      genesisHash: 'ef'.repeat(32),
      genesisHashes: {},
      rulesVersion: 9,
      bootstrapPeers: ['https://lab.example.org'],
    });
    expect(profileFromSighting('https://lab.example.org:8443', sighting, '').name).toBe(
      'lab.example.org',
    );
    expect(defaultNetworkName('http://127.0.0.1:19951')).toBe('127.0.0.1');
    const main = readSighting(answer({ network_id: MAINNET_PROFILE.networkId }))!;
    expect(profileFromSighting('https://x.example.org', main, 'whatever')).toBe(MAINNET_PROFILE);
  });
});

describe('settings of 0.8.0 and before', () => {
  it('lose the unused list of other networks and get the main network as built in now', () => {
    const old = {
      ...createDefaultSettings(),
      activeNetwork: { ...MAINNET_PROFILE, bootstrapPeers: ['https://bsb-mesh01.mumudada.xyz'] },
      customNetworks: [lab()],
      customNodes: ['https://mine.example.org'],
      pinnedNodeUrl: 'https://mine.example.org',
    } as Record<string, unknown>;
    delete old.savedNetworks;
    const settings = mergeSettingsWithDefaults(old);
    expect('customNetworks' in settings).toBe(false);
    expect(settings.activeNetwork).toBe(MAINNET_PROFILE);
    expect(settings.savedNetworks).toEqual([{ profile: MAINNET_PROFILE, ...NO_NODE_CHOICES, addedAt: 0 }]);
    expect(settings.customNodes).toEqual(['https://mine.example.org']);
    expect(settings.pinnedNodeUrl).toBe('https://mine.example.org');
  });

  it('that used another network keep using it, and the main network is in the list', () => {
    const settings = mergeSettingsWithDefaults({ activeNetwork: lab() });
    expect(settings.activeNetwork.networkId).toBe(LAB_ID);
    expect(settings.savedNetworks.map((e) => e.profile.networkId)).toEqual([
      MAINNET_PROFILE.networkId,
      LAB_ID,
    ]);
    // A profile that cannot be used: the main network.
    const unusable = { networkId: 'x' } as unknown as NetworkProfile;
    expect(mergeSettingsWithDefaults({ activeNetwork: unusable }).activeNetwork).toBe(MAINNET_PROFILE);
  });

  it('keep the list of networks away from scripts in video pages', () => {
    expect(NETWORK_SETTING_FIELDS).toContain('savedNetworks');
    expect(NETWORK_SETTING_FIELDS).toContain('activeNetwork');
  });
});
