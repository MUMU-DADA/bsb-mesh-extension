/**
 * Asking and answering between the extension's parts: the background worker, the extension's own
 * pages and the scripts in video pages.
 *
 * A message listener that answers later can say so in two ways: return a Promise, or return `true`
 * and call `sendResponse`. Chrome and Edge only understand the Promise from version 148 on. Before
 * that they close the channel as soon as the listener returns, and the asker gets `undefined`:
 * no settings, no segments, an empty popup. `true` with `sendResponse` works in every Chrome, Edge
 * and Firefox, so `answerWith` always answers that way. Do not register a listener without it.
 *
 * `sendResponse` has no way to say "this failed". A handler that fails is answered with a small
 * envelope instead, and `ask` / `askTab` turn the envelope back into a rejected Promise, so the
 * asker sees the same thing in every browser.
 */
import type { ExtensionRequest, TabContentRequest } from './protocol';

const FAILURE_KEY = '__bsbMeshFailure';

/** Answers a message, or returns `undefined` when the message is not for this listener. */
export type MessageHandler<Sender> = (
  message: unknown,
  sender: Sender,
) => Promise<unknown> | undefined;

type SendResponse = (response?: unknown) => void;

function failureEnvelope(error: unknown): Record<string, string> {
  return { [FAILURE_KEY]: error instanceof Error ? error.message : String(error) };
}

/** Wraps a handler into a listener for `runtime.onMessage` that every supported browser understands. */
export function answerWith<Sender>(
  handler: MessageHandler<Sender>,
): (message: unknown, sender: Sender, sendResponse: SendResponse) => true | undefined {
  return (message, sender, sendResponse) => {
    let pending: Promise<unknown> | undefined;
    try {
      pending = handler(message, sender);
    } catch (error) {
      pending = Promise.reject(error);
    }
    if (pending === undefined) {
      // Not ours: the channel stays free for another listener.
      return undefined;
    }
    const reply = (answer: unknown) => {
      try {
        sendResponse(answer);
      } catch {
        // The asker is gone (a closed popup, a tab that navigated away).
      }
    };
    pending.then(reply, (error: unknown) => reply(failureEnvelope(error)));
    // Literally `true`: the answer comes later, keep the channel open.
    return true;
  };
}

/** The answer itself, or a thrown error when the other side reported a failure. */
export function unwrapAnswer<T>(answer: unknown): T {
  if (answer !== null && typeof answer === 'object' && FAILURE_KEY in answer) {
    throw new Error(String((answer as Record<string, unknown>)[FAILURE_KEY]));
  }
  return answer as T;
}

/** Asks the background worker. */
export async function ask<T = unknown>(message: ExtensionRequest): Promise<T> {
  return unwrapAnswer<T>(await browser.runtime.sendMessage(message));
}

/** Asks the script in a video page. Rejects when the tab has none. */
export async function askTab<T = unknown>(tabId: number, message: TabContentRequest): Promise<T> {
  return unwrapAnswer<T>(await browser.tabs.sendMessage(tabId, message));
}
