import { BilibiliAdapter } from '../sites/bilibili/adapter';
import { runPageScript } from '../sites/page-script';

export default defineContentScript({
  matches: ['*://*.bilibili.com/*'],
  allFrames: true,
  runAt: 'document_idle',
  main(ctx) {
    runPageScript(ctx, new BilibiliAdapter());
  },
});
