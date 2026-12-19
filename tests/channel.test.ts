import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { answerWith, unwrapAnswer } from '../src/messaging/channel';

/** Lets the promise callbacks inside `answerWith` run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('answerWith', () => {
  it('returns literally true and answers through sendResponse', async () => {
    // Chrome and Edge before 148 only keep the channel open for a literal `true`.
    const sendResponse = vi.fn();
    const listener = answerWith(() => Promise.resolve({ ok: true }));
    expect(listener({ type: 'X' }, {}, sendResponse)).toBe(true);
    expect(sendResponse).not.toHaveBeenCalled();
    await settle();
    expect(sendResponse).toHaveBeenCalledTimes(1);
    expect(sendResponse).toHaveBeenCalledWith({ ok: true });
  });

  it('never hands a Promise to the browser', () => {
    const listener = answerWith(async () => 1);
    const returned: unknown = listener({}, {}, () => undefined);
    expect(returned).not.toBeInstanceOf(Promise);
  });

  it('leaves the channel alone when the message is not for this listener', async () => {
    const sendResponse = vi.fn();
    const listener = answerWith(() => undefined);
    expect(listener({ type: 'SOMEONE_ELSE' }, {}, sendResponse)).toBeUndefined();
    await settle();
    expect(sendResponse).not.toHaveBeenCalled();
  });

  it('passes message and sender to the handler', () => {
    const handler = vi.fn(() => undefined);
    const sender = { url: 'chrome-extension://abc/options.html' };
    answerWith(handler)({ type: 'X' }, sender, () => undefined);
    expect(handler).toHaveBeenCalledWith({ type: 'X' }, sender);
  });

  it('reports a failed handler so that the asker gets a rejection', async () => {
    const sendResponse = vi.fn();
    const listener = answerWith(() => Promise.reject(new Error('no node answered')));
    expect(listener({}, {}, sendResponse)).toBe(true);
    await settle();
    expect(sendResponse).toHaveBeenCalledTimes(1);
    expect(() => unwrapAnswer(sendResponse.mock.calls[0]?.[0])).toThrow('no node answered');
  });

  it('reports a handler that throws at once the same way', async () => {
    const sendResponse = vi.fn();
    const listener = answerWith(() => {
      throw new Error('broken');
    });
    expect(listener({}, {}, sendResponse)).toBe(true);
    await settle();
    expect(() => unwrapAnswer(sendResponse.mock.calls[0]?.[0])).toThrow('broken');
  });

  it('survives an asker that is gone', async () => {
    const listener = answerWith(() => Promise.resolve(1));
    listener({}, {}, () => {
      throw new Error('Attempting to use a disconnected port object');
    });
    await settle();
  });
});

describe('unwrapAnswer', () => {
  it('passes ordinary answers through', () => {
    expect(unwrapAnswer(undefined)).toBeUndefined();
    expect(unwrapAnswer(null)).toBeNull();
    expect(unwrapAnswer(3)).toBe(3);
    expect(unwrapAnswer({ ok: false, error: 'told politely' })).toEqual({
      ok: false,
      error: 'told politely',
    });
  });
});

describe('every message goes through the channel', () => {
  const root = path.resolve(__dirname, '../src');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else if (/\.tsx?$/.test(name)) {
        files.push(full);
      }
    }
  };
  walk(root);
  const sources = files
    .filter((file) => path.relative(root, file) !== path.join('messaging', 'channel.ts'))
    .map((file) => ({ file: path.relative(root, file), text: readFileSync(file, 'utf8') }));

  it('finds the source files', () => {
    expect(sources.length).toBeGreaterThan(20);
  });

  it('no file sends a message on its own', () => {
    const offenders = sources.filter(({ text }) => /\.sendMessage\s*\(/.test(text));
    expect(offenders.map((o) => o.file)).toEqual([]);
  });

  it('every message listener is wrapped in answerWith', () => {
    let listeners = 0;
    for (const { file, text } of sources) {
      for (const match of text.matchAll(/onMessage\s*\.\s*addListener\s*\(\s*([^)]*)\)/g)) {
        listeners += 1;
        const name = (match[1] ?? '').trim();
        expect(name, `${file}: pass a named listener made by answerWith`).toMatch(/^[A-Za-z_$][\w$]*$/);
        expect(text, `${file}: ${name} must be made by answerWith`).toMatch(
          new RegExp(`const\\s+${name}\\s*=\\s*answerWith\\s*\\(`),
        );
      }
    }
    // The background worker, the script of a video page, and the marks on covers in lists.
    expect(listeners).toBe(3);
  });
});
