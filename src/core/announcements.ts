/**
 * What the anchor nodes of the network announce to everybody (`GET /mesh/v1/announcements`):
 * a maintenance window, a version that must be updated, news. One announcement per anchor node at
 * most; a node sends them sorted, the most urgent first.
 *
 * A node hands them out without the signatures, so an announcement is only as trustworthy as the
 * node that was asked: the extension takes them from addresses an anchor node vouches for (or the
 * user entered), never from one that only community nodes name. Whatever arrives is cut down to
 * what may be shown: plain text of limited length and an `https` link or none.
 *
 * Plain functions only, shared by the background worker, the pages and the tests.
 */

export type AnnouncementLevel = 'info' | 'maintenance' | 'critical';

export interface Announcement {
  level: AnnouncementLevel;
  title: string;
  text: string;
  /** An `https://` address, or empty. */
  link: string;
  updatedAt: number;
  expiresAt: number;
  /** Key ID of the anchor node that announces it. */
  anchor: string;
  anchorName: string;
}

/** What the extension keeps: the last answer of a node, and what the user closed. */
export interface AnnouncementState {
  fetchedAt: number;
  items: Announcement[];
  /** `anchor:updatedAt` of a closed announcement -> when it expires (and can be forgotten). */
  dismissed: Record<string, number>;
}

export const MAX_ANNOUNCEMENTS = 8;
const MAX_TITLE_CHARS = 80;
const MAX_TEXT_CHARS = 1_000;
const MAX_LINK_BYTES = 300;
const LEVELS: readonly AnnouncementLevel[] = ['critical', 'maintenance', 'info'];

export function emptyAnnouncementState(): AnnouncementState {
  return { fetchedAt: 0, items: [], dismissed: {} };
}

/** The address if it may be opened (`https` only, no user name in it), else empty. */
export function safeAnnouncementLink(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_LINK_BYTES) return '';
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function clip(raw: unknown, maxChars: number): string {
  if (typeof raw !== 'string') return '';
  // No control characters but the line break; then by characters, not by code units.
  const clean = [...raw.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/gu, '')];
  return (clean.length > maxChars ? clean.slice(0, maxChars) : clean).join('').trim();
}

/** A node's answer, cut down to announcements that may be shown now. */
export function parseAnnouncements(raw: unknown, now: number): Announcement[] {
  const list = (raw as { announcements?: unknown } | null)?.announcements;
  if (!Array.isArray(list)) return [];
  const out: Announcement[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const level = LEVELS.find((known) => known === item.level);
    const title = clip(item.title, MAX_TITLE_CHARS);
    const text = clip(item.text, MAX_TEXT_CHARS);
    const anchor = typeof item.anchor === 'string' ? item.anchor : '';
    const updatedAt = Number(item.updated_at);
    const expiresAt = Number(item.expires_at);
    if (!level || !title || !/^[0-9a-f]{64}$/.test(anchor)) continue;
    if (!Number.isFinite(updatedAt) || !Number.isFinite(expiresAt) || expiresAt <= now) continue;
    // One per anchor node: a node that sends more is not believed for the rest.
    if (seen.has(anchor)) continue;
    seen.add(anchor);
    out.push({
      level,
      title,
      text,
      link: safeAnnouncementLink(item.link),
      updatedAt,
      expiresAt,
      anchor,
      anchorName: clip(item.anchor_name, 64) || `${anchor.slice(0, 8)}…`,
    });
    if (out.length >= MAX_ANNOUNCEMENTS) break;
  }
  // The most urgent first, whatever order the node chose.
  return out.sort(
    (a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || b.updatedAt - a.updatedAt,
  );
}

/** What the user's "close" is remembered under: a changed announcement shows again. */
export function announcementKey(item: Pick<Announcement, 'anchor' | 'updatedAt'>): string {
  return `${item.anchor}:${item.updatedAt}`;
}

/** Forgets what has expired: announcements, and the memory of having closed them. */
export function pruneAnnouncementState(state: AnnouncementState, now: number): AnnouncementState {
  const dismissed: Record<string, number> = {};
  for (const [key, expiresAt] of Object.entries(state.dismissed)) {
    if (typeof expiresAt === 'number' && expiresAt > now) dismissed[key] = expiresAt;
  }
  return {
    fetchedAt: state.fetchedAt,
    items: state.items.filter((item) => item.expiresAt > now),
    dismissed,
  };
}

/** The announcements the user has not closed and that still apply. */
export function unreadAnnouncements(state: AnnouncementState, now: number): Announcement[] {
  return state.items.filter(
    (item) => item.expiresAt > now && !(announcementKey(item) in state.dismissed),
  );
}

/** Closes one: remembered until it would have expired anyway. */
export function dismissAnnouncement(
  state: AnnouncementState,
  key: string,
  now: number,
): AnnouncementState {
  const item = state.items.find((candidate) => announcementKey(candidate) === key);
  const pruned = pruneAnnouncementState(state, now);
  if (!item || item.expiresAt <= now) return pruned;
  return { ...pruned, dismissed: { ...pruned.dismissed, [key]: item.expiresAt } };
}

/** Stored data of any shape, as a state that can be used. */
export function readAnnouncementState(raw: unknown, now: number): AnnouncementState {
  const stored = raw as Partial<AnnouncementState> | undefined;
  if (!stored || typeof stored !== 'object') return emptyAnnouncementState();
  const items = Array.isArray(stored.items)
    ? parseAnnouncements(
        {
          announcements: stored.items.map((item) => ({
            ...item,
            updated_at: item?.updatedAt,
            expires_at: item?.expiresAt,
            anchor_name: item?.anchorName,
          })),
        },
        now,
      )
    : [];
  return pruneAnnouncementState(
    {
      fetchedAt: typeof stored.fetchedAt === 'number' ? stored.fetchedAt : 0,
      items,
      dismissed:
        stored.dismissed && typeof stored.dismissed === 'object'
          ? (stored.dismissed as Record<string, number>)
          : {},
    },
    now,
  );
}
