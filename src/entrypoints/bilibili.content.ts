import { BilibiliAdapter } from '../sites/bilibili/adapter';
import { startSiteSession } from '../sites/session-controller';

export default defineContentScript({
  matches: ['*://*.bilibili.com/*'],
  allFrames: true,
  runAt: 'document_idle',
  main(ctx) {
    const cleanup = startSiteSession(new BilibiliAdapter());
    ctx.onInvalidated(cleanup);
  },
});
