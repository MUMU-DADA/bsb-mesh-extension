import { describe, expect, it } from 'vitest';
import { nextProfileRev } from '../src/core/crypto';
import {
  createDefaultSettings,
  LEGACY_IDENTITY_FIELDS,
  mergeSettingsWithDefaults,
  NETWORK_SETTING_FIELDS,
  readStoredIdentity,
} from '../src/storage/schema';

describe('settings and identity are kept apart', () => {
  it('never lets the identity into the settings, whatever was stored', () => {
    // As versions up to 0.6.0 stored it, and as an old settings export holds it.
    const old = {
      ...createDefaultSettings(),
      locale: 'en' as const,
      masterSeedHex: 'ab'.repeat(32),
      displayName: 'somebody',
      displayProfileRev: 7,
    };
    const settings = mergeSettingsWithDefaults(old);
    expect(settings.locale).toBe('en');
    for (const field of LEGACY_IDENTITY_FIELDS) {
      expect(field in settings).toBe(false);
    }
    expect(JSON.stringify(settings)).not.toContain('abab');
    expect(JSON.stringify(createDefaultSettings())).not.toMatch(/seed/i);

    // The identity itself is read from the same old data.
    expect(readStoredIdentity(old)).toEqual({
      masterSeedHex: 'ab'.repeat(32),
      displayName: 'somebody',
      displayProfileRev: 7,
      // What the key says about itself came later: nothing published from here yet.
      bio: null,
      bioRev: 0,
      avatar: null,
      avatarRev: 0,
      deactivated: false,
      accountRev: 0,
    });
    expect(readStoredIdentity(undefined)).toEqual({
      masterSeedHex: null,
      displayName: null,
      displayProfileRev: 0,
      bio: null,
      bioRev: 0,
      avatar: null,
      avatarRev: 0,
      deactivated: false,
      accountRev: 0,
    });
  });

  it('uses community nodes only if the user said so, and names what decides where requests go', () => {
    expect(createDefaultSettings().useCommunityNodes).toBe(false);
    expect(mergeSettingsWithDefaults({}).useCommunityNodes).toBe(false);
    expect(mergeSettingsWithDefaults({ useCommunityNodes: true }).useCommunityNodes).toBe(true);
    // (Anything but a plain yes is a no.)
    expect(
      mergeSettingsWithDefaults({ useCommunityNodes: 'yes' as unknown as boolean }).useCommunityNodes,
    ).toBe(false);
    const settings = createDefaultSettings();
    for (const field of NETWORK_SETTING_FIELDS) {
      expect(field in settings).toBe(true);
    }
  });

  it('gives a display name a revision above every earlier one of the same key', () => {
    const start = Date.UTC(2026, 11, 1);
    const hour = 3_600_000;
    expect(nextProfileRev(0, start)).toBe(1);
    expect(nextProfileRev(0, start + 10 * hour)).toBe(11);
    // A browser that just received the key knows no earlier revision and is still above it.
    const published = nextProfileRev(0, start + 400 * hour);
    expect(nextProfileRev(0, start + 401 * hour)).toBeGreaterThan(published);
    // Twice within the same hour: one more than the last.
    expect(nextProfileRev(published, start + 400 * hour)).toBe(published + 1);
    // A clock that runs behind never goes below what this browser published itself.
    expect(nextProfileRev(500, start)).toBe(501);
    expect(nextProfileRev(2_000_000, start)).toBe(1_000_000);
  });
});
