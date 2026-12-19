import { describe, expect, it } from 'vitest';
import {
  claimPage,
  isMine,
  mineOrGone,
  own,
  pageIsClaimedBy,
  removeIfMine,
  removeLeftovers,
} from '../src/ui/own';

/** A stand-in for a node in a page: it knows whether it was taken out. */
function node(name: string) {
  return {
    name,
    gone: false,
    remove() {
      this.gone = true;
    },
  };
}
type Fake = ReturnType<typeof node>;
const el = (n: Fake) => n as unknown as Element;

describe('which nodes in a page belong to this copy of the script', () => {
  it('works with its own node, and takes out one that only looks like it', () => {
    const made = node('buttons');
    own(el(made));
    expect(isMine(el(made))).toBe(true);
    expect(mineOrGone(el(made))).toBe(made);
    expect(made.gone).toBe(false);

    // Left in the page by an earlier copy: same name, nobody listening behind it.
    const left = node('buttons');
    expect(isMine(el(left))).toBe(false);
    expect(mineOrGone(el(left))).toBeNull();
    expect(left.gone).toBe(true);

    expect(mineOrGone(null)).toBeNull();
    expect(isMine(undefined)).toBe(false);
  });

  it('when leaving, takes along only what it made itself', () => {
    const made = node('panel');
    const newer = node('panel');
    own(el(made));
    removeIfMine(el(newer));
    removeIfMine(el(made));
    removeIfMine(null);
    // (The newer copy's node is not this copy's to remove.)
    expect([made.gone, newer.gone]).toEqual([true, false]);
  });

  it('at its start takes out everything earlier copies left, of every kind', () => {
    const kept = node('mine');
    own(el(kept));
    const page: Record<string, Fake[]> = {
      '#buttons': [node('old buttons')],
      '#panel': [kept, node('old panel')],
      'x-mark': [node('old mark 1'), node('old mark 2')],
    };
    const doc = { querySelectorAll: (s: string) => page[s] ?? [] } as unknown as Document;
    expect(removeLeftovers(doc, ['#buttons', '#panel', 'x-mark', '#nothing'])).toBe(4);
    expect(kept.gone).toBe(false);
    expect(Object.values(page).flat().filter((n) => n !== kept).every((n) => n.gone)).toBe(true);
  });

  it('a page is run by the copy that claimed it last', () => {
    const attrs = new Map<string, string>();
    const doc = {
      documentElement: {
        setAttribute: (k: string, v: string) => void attrs.set(k, v),
        getAttribute: (k: string) => attrs.get(k) ?? null,
      },
    } as unknown as Document;
    const first = claimPage(doc);
    expect(pageIsClaimedBy(doc, first)).toBe(true);
    const second = claimPage(doc);
    expect(second).not.toBe(first);
    expect(pageIsClaimedBy(doc, first)).toBe(false);
    expect(pageIsClaimedBy(doc, second)).toBe(true);
  });
});
