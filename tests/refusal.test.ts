import { describe, expect, it } from 'vitest';
import { EN as en } from '../src/i18n/en';
import { ZH_CN as zhCN } from '../src/i18n/zh-CN';
import {
  MAX_EXTRA_POW_BITS,
  NodeRefusal,
  parseRefusal,
  powIsBearable,
  waitOf,
  whatNow,
} from '../src/mesh/refusal';

/** What a bsb-mesh node answers at `POST /mesh/v1/events` when its door holds a record back. */
const held = (rule: string, message: string) =>
  JSON.stringify({
    accepted: 0,
    duplicates: 0,
    rejected: 1,
    errors: [`${'ab'.repeat(32)}: ${message} (${rule})`],
  });

describe("a node's refusal", () => {
  it('reads the limit and the wait from a 429', () => {
    const r = parseRefusal(429, '559', held('ident_10min', 'too many segments in ten minutes; try again shortly'));
    expect(r).toBeInstanceOf(NodeRefusal);
    expect([r.status, r.retryAfterSecs, r.rules]).toEqual([429, 559, ['ident_10min']]);
    expect(whatNow(r)).toEqual({ stop: true, kind: 'slowDown', retryAfterSecs: 559 });
  });

  it('stops at a limit that is about the user, and goes on when only the node is busy', () => {
    const kinds: Record<string, [string, boolean]> = {
      ident_10min: ['slowDown', true],
      ident_day_submits: ['dayUsed', true],
      ident_day_votes: ['votesUsed', true],
      ident_day_against: ['againstUsed', true],
      ident_day_against_author: ['againstAuthorUsed', true],
      ident_day_statements: ['profileUsed', true],
      addr_10min: ['addressBusy', true],
      addr_day: ['addressBusy', true],
      addr_identities: ['addressBusy', true],
      video_day: ['videoFull', true],
      trusted_cap: ['dayUsed', true],
      surge_gate: ['nodeBusy', false],
    };
    for (const [rule, [kind, stop]] of Object.entries(kinds)) {
      const step = whatNow(parseRefusal(429, '60', held(rule, 'x')));
      expect([rule, step.kind, step.stop]).toEqual([rule, kind, stop]);
    }
  });

  it('knows the two refusals that are no matter of waiting', () => {
    const twice = parseRefusal(400, null, held('duplicate', 'this segment has already been submitted'));
    expect(whatNow(twice)).toEqual({ stop: true, kind: 'alreadySubmitted', retryAfterSecs: null });
    const old = parseRefusal(400, null, held('stale_date', 'the date of this record is too far in the past'));
    expect(whatNow(old)).toEqual({ stop: true, kind: 'clockWrong', retryAfterSecs: null });
  });

  it('leaves the next node to try when it does not know why', () => {
    // A node that is down, a record a node did not like for a reason of its own.
    expect(whatNow(new Error('network down')).stop).toBe(false);
    const other = parseRefusal(400, null, JSON.stringify({ accepted: 0, duplicates: 0, rejected: 1, errors: ['x: author banned'] }));
    expect([other.rules, whatNow(other).stop, other.message]).toEqual([[], false, 'x: author banned']);
    expect(whatNow(parseRefusal(503, null, 'bridge busy')).stop).toBe(false);
    // A name in parentheses that is none of the limits is not taken for one.
    expect(parseRefusal(400, null, held('made_up_rule', 'x')).rules).toEqual([]);
  });

  it('believes a bare 429, and no wait of more than a day', () => {
    // The old interface answers in plain words.
    const plain = parseRefusal(429, '120', 'too many votes against segments today; try again tomorrow');
    expect(whatNow(plain)).toEqual({ stop: true, kind: 'slowDown', retryAfterSecs: 120 });
    expect(parseRefusal(429, '99999999', '').retryAfterSecs).toBe(null);
    expect(parseRefusal(429, '999999', '').retryAfterSecs).toBe(86_400);
    expect(parseRefusal(429, 'soon', '').retryAfterSecs).toBe(null);
    // Statements carry the wait in the body.
    const body = JSON.stringify({ accepted: 0, duplicates: 0, errors: ['h: too many profile changes today; try again tomorrow (ident_day_statements)'], rate_limited: 1, retry_after_secs: 7200 });
    const st = parseRefusal(429, null, body);
    expect([st.retryAfterSecs, whatNow(st).kind]).toEqual([7200, 'profileUsed']);
  });

  it('words a wait as a moment, minutes or hours', () => {
    expect(waitOf(null)).toEqual({ unit: 'moment' });
    expect(waitOf(30)).toEqual({ unit: 'moment' });
    expect(waitOf(559)).toEqual({ unit: 'minutes', count: 10 });
    expect(waitOf(5399)).toEqual({ unit: 'minutes', count: 90 });
    expect(waitOf(12 * 3600)).toEqual({ unit: 'hours', count: 12 });
    expect(zhCN.errors.refused.slowDown(zhCN.errors.wait(waitOf(559)))).toBe('提交得太快了，请过 10 分钟再试');
    expect(zhCN.errors.refused.dayUsed(zhCN.errors.wait(waitOf(12 * 3600)))).toBe('今天的提交数量已到上限，约 12 小时后恢复');
    expect(en.errors.refused.slowDown(en.errors.wait(waitOf(559)))).toBe('That was too fast: please try again in 10 minutes');
    expect(en.errors.refused.votesUsed(en.errors.wait(waitOf(3600 * 1.6)))).toBe("Today's limit for votes is reached: it is back in about 2 hours");
    expect(en.errors.wait(waitOf(null))).toBe('a minute');
  });

  it('bears the four bits a busy node adds, and no more', () => {
    expect(MAX_EXTRA_POW_BITS).toBe(4);
    expect(powIsBearable(undefined, 18)).toBe(true);
    expect(powIsBearable(18, 18)).toBe(true);
    expect(powIsBearable(22, 18)).toBe(true);
    expect(powIsBearable(23, 18)).toBe(false);
    // A test network that asks for less than usual.
    expect(powIsBearable(4, 18)).toBe(true);
  });

  it('a node too old for the rules in force says 503: the next node is tried, nothing is told yet', () => {
    // (bsb-mesh 0.1.7 once rule set 9 is in force: every write is answered like this.)
    const refusal = parseRefusal(
      503,
      '60',
      'node software outdated for active network rules_version; upgrade bsb-mesh',
    );
    expect(whatNow(refusal)).toEqual({ stop: false, kind: null, retryAfterSecs: null });
  });
});
