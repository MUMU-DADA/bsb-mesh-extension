/**
 * Which nodes in a page belong to THIS running copy of the page script.
 *
 * A page can hold nodes of an earlier copy: when the extension is updated or reloaded, the copy
 * that ran in an open page loses its connection to the extension, but what it put into the page
 * stays, with nobody listening behind it: buttons that look right and do nothing. Some browsers
 * then start the new copy in the same page, next to those nodes. So a copy
 *
 * - never works with a node it did not make itself, however much it looks like one of its own
 *   (`mineOrGone`): such a node is taken out and made anew;
 * - takes out what earlier copies left when it starts (`removeLeftovers`);
 * - and leaves the page when the extension is gone or a newer copy has taken the page over
 *   (`sites/page-script.ts`), taking only its own nodes along (`removeIfMine`).
 */

const mine = new WeakSet<Node>();

/** Marks a node as made by this copy of the script, and gives it back. */
export function own<T extends Node>(node: T): T {
  mine.add(node);
  return node;
}

export function isMine(node: Node | null | undefined): boolean {
  return node != null && mine.has(node);
}

/**
 * The node that was found, if this copy made it. One that it did not make is taken out of the
 * page (it is a leftover with dead listeners), and the caller gets `null`: time to make a new one.
 */
export function mineOrGone<T extends Element>(found: T | null | undefined): T | null {
  if (!found) return null;
  if (mine.has(found)) return found;
  found.remove();
  return null;
}

/** Takes a node out of the page if this copy made it. (A newer copy's nodes are not ours to remove.) */
export function removeIfMine(node: Element | null | undefined): void {
  if (node && mine.has(node)) node.remove();
}

/**
 * Takes out every node matching one of `selectors` that this copy did not make. Returns how many.
 */
export function removeLeftovers(doc: Document, selectors: readonly string[]): number {
  let removed = 0;
  for (const selector of selectors) {
    for (const node of Array.from(doc.querySelectorAll(selector))) {
      if (!mine.has(node)) {
        node.remove();
        removed += 1;
      }
    }
  }
  return removed;
}

const CLAIM_ATTR = 'data-bsb-mesh-copy';

/**
 * Says "this page is run by me now" where every copy can read it, and returns the name this copy
 * said it under. An earlier copy that is still running sees another name and leaves.
 */
export function claimPage(doc: Document): string {
  const name = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  doc.documentElement.setAttribute(CLAIM_ATTR, name);
  return name;
}

/** Is the page still run by the copy of this name? */
export function pageIsClaimedBy(doc: Document, name: string): boolean {
  return doc.documentElement.getAttribute(CLAIM_ATTR) === name;
}
