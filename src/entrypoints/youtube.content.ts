import { runPageScript } from '../sites/page-script';
import { YouTubeAdapter } from '../sites/youtube/adapter';

export default defineContentScript({
  matches: ['*://*.youtube.com/*', '*://*.youtube-nocookie.com/*'],
  allFrames: true,
  runAt: 'document_idle',
  main(ctx) {
    runPageScript(ctx, new YouTubeAdapter());
  },
});
