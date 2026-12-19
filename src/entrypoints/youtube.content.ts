import { startCoverLabels } from '../sites/cover-labels';
import { startSiteSession } from '../sites/session-controller';
import { YouTubeAdapter } from '../sites/youtube/adapter';

export default defineContentScript({
  matches: ['*://*.youtube.com/*', '*://*.youtube-nocookie.com/*'],
  allFrames: true,
  runAt: 'document_idle',
  main(ctx) {
    const adapter = new YouTubeAdapter();
    const stopSession = startSiteSession(adapter);
    const stopCovers = startCoverLabels(adapter);
    ctx.onInvalidated(() => {
      stopSession();
      stopCovers();
    });
  },
});
