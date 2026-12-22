/**
 * What the user copies for a bug report (settings page → About): which program, browser and
 * network a report is about, and how the nodes stand. Nothing that tells who the user is or what
 * they watch: no key, no name, no history, no video, no node address (a node of the user's own
 * may be one nobody else knows). It only goes to the clipboard; nothing is sent anywhere.
 */
import {
  osOf,
  platformOf,
  type ClientChannel,
  type ClientPlatform,
  type ScriptManagerName,
} from '../core/client-mark';
import type { NodeState } from './node-state';

export interface DiagnosticsInput {
  version: string;
  channel: ClientChannel;
  /** The script manager that runs the script edition; an extension has none. */
  scriptManager?: ScriptManagerName;
  userAgent: string;
  /** The browser the build was made for (`import.meta.env.BROWSER`). */
  built?: string;
  /** The language the pages are shown in. */
  locale: string;
  networkName: string;
  mainNetwork: boolean;
  rulesVersion: number;
  /** How each known node stands (`nodeState`). */
  nodes: readonly NodeState[];
  pinned: boolean;
  communityNodes: boolean;
  now: Date;
}

/** The browser's major version, as its `User-Agent` says it; `?` when it does not. */
export function browserMajor(userAgent: string, platform: ClientPlatform): string {
  const patterns: Partial<Record<ClientPlatform, RegExp>> = {
    edge: /\bEdg(?:e|A|iOS)?\/(\d+)/,
    opera: /\bOPR\/(\d+)/,
    firefox: /\bFirefox\/(\d+)/,
    chrome: /Chrom(?:e|ium)\/(\d+)/,
    safari: /\bVersion\/(\d+)/,
  };
  return patterns[platform]?.exec(userAgent)?.[1] ?? '?';
}

/** A name as plain text on one line: no control characters, at most 64 characters. */
function plain(text: string): string {
  return [...text.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ').trim()].slice(0, 64).join('');
}

export function buildDiagnostics(d: DiagnosticsInput): string {
  const platform = platformOf(d.userAgent, d.built);
  const count = (state: NodeState) => d.nodes.filter((s) => s === state).length;
  return [
    `bsb-mesh-extension ${plain(d.version)} (${d.channel}${d.scriptManager ? `, run by ${d.scriptManager}` : ''})`,
    `browser: ${platform} ${browserMajor(d.userAgent, platform)}, ${osOf(d.userAgent)}; pages in ${plain(d.locale)}`,
    `network: ${d.mainNetwork ? 'main network' : 'another network'} "${plain(d.networkName)}", rules ${d.rulesVersion}`,
    `nodes: ${d.nodes.length} known; ${count('ok')} answered, ${count('idle')} not asked yet, ` +
      `${count('fail')} not answering, ${count('needsAccess')} without permission, ${count('notUsed')} left out`,
    `choices: pinned node ${d.pinned ? 'yes' : 'no'}, community nodes ${d.communityNodes ? 'on' : 'off'}`,
    `copied: ${d.now.toISOString().slice(0, 16).replace('T', ' ')} UTC`,
  ].join('\n');
}
