/**
 * How a node stands for this user, as the pages word it. Follows the rules by which requests are
 * routed (`mesh/router.ts`), so that what the user reads is what the extension does.
 */
import type { MeshNodeRecord } from '../core/types';
import { isVouchedFor, normalizeNodeUrl } from '../mesh/router';
import type { ExtensionSettings } from '../storage/schema';

export type NodeState =
  /** Answered the last time it was asked. */
  | 'ok'
  /** In use, but nothing has been asked of it yet. */
  | 'idle'
  /** Did not answer the last time. */
  | 'fail'
  /** Known, but the user's choices leave it out. */
  | 'notUsed'
  /** Firefox: the permission for its site is missing. */
  | 'needsAccess';

type Choices = Pick<ExtensionSettings, 'pinnedNodeUrl' | 'useCommunityNodes'>;

export function nodeState(node: MeshNodeRecord, choices: Choices): NodeState {
  const pinned = choices.pinnedNodeUrl ? normalizeNodeUrl(choices.pinnedNodeUrl, true) : null;
  const chosen = pinned ? node.url === pinned : choices.useCommunityNodes || isVouchedFor(node);
  if (!chosen) return 'notUsed';
  if (node.noAccess) return 'needsAccess';
  if (node.consecutiveFailures > 0) return 'fail';
  return node.probedAt > 0 || node.rttMs !== null ? 'ok' : 'idle';
}

export interface NetworkSummary {
  kind: 'ready' | 'down' | 'none' | 'needsAccess';
  /** Nodes that can be asked right now. */
  ready: number;
}

/** The whole network in one word, for the popup's status line. */
export function summarizeNetwork(
  nodes: readonly MeshNodeRecord[],
  choices: Choices,
): NetworkSummary {
  const states = nodes.map((node) => nodeState(node, choices));
  const ready = states.filter((s) => s === 'ok' || s === 'idle').length;
  if (ready > 0) return { kind: 'ready', ready };
  if (states.includes('fail')) return { kind: 'down', ready: 0 };
  if (states.includes('needsAccess')) return { kind: 'needsAccess', ready: 0 };
  return { kind: 'none', ready: 0 };
}
