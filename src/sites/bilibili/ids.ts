/**
 * The names Bilibili gives a video. Segments are stored under the BV number, so every other name
 * has to be turned into it before the network is asked:
 *
 * - `av170001`: the old number of the same video. Worked out here, without asking anybody.
 * - `ep424605` / `ss39462`: an episode or a season of a bangumi. Bilibili's own season list
 *   (`/pgc/view/web/season`) says which BV number and which `cid` an episode has.
 */

const XOR_CODE = 23442827791579n;
const MAX_AID = 1n << 51n;
const BASE = 58n;
const ALPHABET = 'FcwAPNKTMug3GV5Lj7EJnHpWsx4tb8haYeviqBz6rkCy12mUSDQX9RdoZf';

/** `170001` -> `BV17x411w7KC` (Bilibili's own conversion; checked against known pairs in the tests). */
export function avToBv(aid: number | string): string | null {
  let value: bigint;
  try {
    value = BigInt(aid);
  } catch {
    return null;
  }
  if (value <= 0n || value >= MAX_AID) return null;
  const chars = ['B', 'V', '1', '0', '0', '0', '0', '0', '0', '0', '0', '0'];
  let at = chars.length - 1;
  let rest = (MAX_AID | value) ^ XOR_CODE;
  while (rest > 0n && at >= 3) {
    chars[at] = ALPHABET[Number(rest % BASE)]!;
    rest /= BASE;
    at -= 1;
  }
  [chars[3], chars[9]] = [chars[9]!, chars[3]!];
  [chars[4], chars[7]] = [chars[7]!, chars[4]!];
  return chars.join('');
}

/** One episode as the season list names it. */
export interface BangumiEpisode {
  epId: number;
  bvid: string;
  cid: number;
}

/** The episodes in an answer of `/pgc/view/web/season` (main list and the extra sections). */
export function parseSeasonEpisodes(raw: unknown): BangumiEpisode[] {
  const result = (raw as { code?: number; result?: Record<string, unknown> } | null)?.result;
  if (!result || (raw as { code?: number }).code !== 0) return [];
  const lists: unknown[] = [result.episodes];
  if (Array.isArray(result.section)) {
    for (const section of result.section) lists.push((section as { episodes?: unknown })?.episodes);
  }
  const out: BangumiEpisode[] = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const item = entry as { ep_id?: unknown; id?: unknown; bvid?: unknown; cid?: unknown };
      const epId = Number(item?.ep_id ?? item?.id);
      const cid = Number(item?.cid);
      if (
        Number.isInteger(epId) &&
        epId > 0 &&
        Number.isInteger(cid) &&
        cid > 0 &&
        typeof item.bvid === 'string' &&
        /^BV[0-9A-Za-z]{10}$/.test(item.bvid)
      ) {
        out.push({ epId, bvid: item.bvid, cid });
      }
    }
  }
  return out;
}

/** The episode number in an address or a link: `…/bangumi/play/ep424605` -> 424605. */
export function episodeIdIn(text: string | null | undefined): number | null {
  const match = /\/ep(\d+)/.exec(text ?? '');
  return match ? Number(match[1]) : null;
}
