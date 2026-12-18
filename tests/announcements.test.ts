import { describe, expect, it } from 'vitest';
import {
  announcementKey,
  dismissAnnouncement,
  emptyAnnouncementState,
  parseAnnouncements,
  pruneAnnouncementState,
  readAnnouncementState,
  safeAnnouncementLink,
  unreadAnnouncements,
  type AnnouncementState,
} from '../src/core/announcements';

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const A1 = 'a1'.repeat(32);
const A2 = 'b2'.repeat(32);

function wire(over: Record<string, unknown> = {}) {
  return {
    level: 'info',
    title: 'Hello',
    text: 'Something to know.',
    link: 'https://example.org/news',
    updated_at: NOW - DAY,
    expires_at: NOW + 5 * DAY,
    anchor: A1,
    anchor_name: 'node-one',
    ...over,
  };
}

describe('what a node answers', () => {
  it('is taken as the node documents it', () => {
    const [item] = parseAnnouncements({ announcements: [wire()] }, NOW);
    expect(item).toEqual({
      level: 'info',
      title: 'Hello',
      text: 'Something to know.',
      link: 'https://example.org/news',
      updatedAt: NOW - DAY,
      expiresAt: NOW + 5 * DAY,
      anchor: A1,
      anchorName: 'node-one',
    });
  });

  it('puts the most urgent first, whatever order the node chose', () => {
    const list = parseAnnouncements(
      { announcements: [wire(), wire({ level: 'critical', anchor: A2, title: 'Update now' })] },
      NOW,
    );
    expect(list.map((item) => item.level)).toEqual(['critical', 'info']);
  });

  it('leaves out what has expired, what has no title and what is not an announcement', () => {
    const list = parseAnnouncements(
      {
        announcements: [
          wire({ expires_at: NOW - 1 }),
          wire({ title: '' }),
          wire({ level: 'party' }),
          wire({ anchor: 'not-a-key' }),
          null,
          'text',
        ],
      },
      NOW,
    );
    expect(list).toEqual([]);
    expect(parseAnnouncements(null, NOW)).toEqual([]);
    expect(parseAnnouncements({ announcements: 'no' }, NOW)).toEqual([]);
  });

  it('believes one announcement per anchor node, and not endlessly many', () => {
    expect(parseAnnouncements({ announcements: [wire(), wire({ title: 'Again' })] }, NOW)).toHaveLength(1);
    const many = Array.from({ length: 40 }, (_, i) =>
      wire({ anchor: i.toString(16).padStart(2, '0').repeat(32) }),
    );
    expect(parseAnnouncements({ announcements: many }, NOW).length).toBeLessThanOrEqual(8);
  });

  it('cuts texts down to what the network allows', () => {
    const [item] = parseAnnouncements(
      { announcements: [wire({ title: 'T'.repeat(500), text: `line one\nline two\u0000${'x'.repeat(5000)}` })] },
      NOW,
    );
    expect([...item!.title].length).toBe(80);
    expect([...item!.text].length).toBeLessThanOrEqual(1000);
    expect(item!.text.startsWith('line one\nline two')).toBe(true);
    expect(item!.text).not.toContain('\u0000');
  });

  it('opens https links only', () => {
    expect(safeAnnouncementLink('https://example.org/a?b=1')).toBe('https://example.org/a?b=1');
    for (const bad of [
      'http://example.org',
      'javascript:alert(1)',
      'data:text/html,hi',
      'chrome-extension://abc/options.html',
      'https://user:pw@example.org/',
      'example.org',
      '',
      42,
      `https://example.org/${'a'.repeat(400)}`,
    ]) {
      expect(safeAnnouncementLink(bad), String(bad).slice(0, 30)).toBe('');
    }
    const [item] = parseAnnouncements({ announcements: [wire({ link: 'javascript:alert(1)' })] }, NOW);
    expect(item!.link).toBe('');
  });
});

describe('closing an announcement', () => {
  const state = (): AnnouncementState => ({
    fetchedAt: NOW,
    items: parseAnnouncements({ announcements: [wire(), wire({ anchor: A2, level: 'maintenance' })] }, NOW),
    dismissed: {},
  });

  it('is remembered under anchor and time of the announcement, until it would expire', () => {
    const before = state();
    const key = announcementKey(before.items.find((item) => item.anchor === A1)!);
    expect(key).toBe(`${A1}:${NOW - DAY}`);
    const after = dismissAnnouncement(before, key, NOW);
    expect(after.dismissed).toEqual({ [key]: NOW + 5 * DAY });
    expect(unreadAnnouncements(after, NOW).map((item) => item.anchor)).toEqual([A2]);
  });

  it('shows the announcement again once the anchor node changes it', () => {
    const closed = dismissAnnouncement(state(), `${A1}:${NOW - DAY}`, NOW);
    const changed: AnnouncementState = {
      ...closed,
      items: parseAnnouncements({ announcements: [wire({ updated_at: NOW })] }, NOW),
    };
    expect(unreadAnnouncements(changed, NOW)).toHaveLength(1);
  });

  it('forgets closed and expired ones as time passes', () => {
    const closed = dismissAnnouncement(state(), `${A1}:${NOW - DAY}`, NOW);
    const later = pruneAnnouncementState(closed, NOW + 6 * DAY);
    expect(later.dismissed).toEqual({});
    expect(later.items).toEqual([]);
    expect(unreadAnnouncements(closed, NOW + 6 * DAY)).toEqual([]);
  });

  it('ignores a key that names nothing', () => {
    expect(dismissAnnouncement(state(), 'nothing:1', NOW).dismissed).toEqual({});
  });
});

describe('what is kept in storage', () => {
  it('comes back as it was stored', () => {
    const stored = dismissAnnouncement(
      { fetchedAt: NOW, items: parseAnnouncements({ announcements: [wire()] }, NOW), dismissed: {} },
      `${A1}:${NOW - DAY}`,
      NOW,
    );
    const back = readAnnouncementState(JSON.parse(JSON.stringify(stored)), NOW);
    expect(back).toEqual(stored);
  });

  it('survives anything else that might be there', () => {
    expect(readAnnouncementState(undefined, NOW)).toEqual(emptyAnnouncementState());
    expect(readAnnouncementState('nonsense', NOW)).toEqual(emptyAnnouncementState());
    expect(readAnnouncementState({ items: [{ level: 'info' }], dismissed: 7 }, NOW)).toEqual(
      emptyAnnouncementState(),
    );
  });
});
