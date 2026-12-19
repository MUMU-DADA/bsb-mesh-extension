import { BilibiliAdapter } from '../sites/bilibili/adapter';
import { startCoverLabels } from '../sites/cover-labels';
import { startSiteSession } from '../sites/session-controller';

export default defineContentScript({
  matches: ['*://*.bilibili.com/*'],
  allFrames: true,
  runAt: 'document_idle',
  main(ctx) {
    const adapter = new BilibiliAdapter();
    const stopSession = startSiteSession(adapter);
    const stopCovers = startCoverLabels(adapter);
    ctx.onInvalidated(() => {
      stopSession();
      stopCovers();
    });
  },
});
