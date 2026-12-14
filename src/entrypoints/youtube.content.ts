import { startSiteSession } from '../sites/session-controller';
import { YouTubeAdapter } from '../sites/youtube/adapter';

export default defineContentScript({
  matches: ['*://*.youtube.com/*', '*://*.youtube-nocookie.com/*'],
  allFrames: true,
  runAt: 'document_idle',
  main(ctx) {
    const cleanup = startSiteSession(new YouTubeAdapter());
    ctx.onInvalidated(cleanup);
  },
});
