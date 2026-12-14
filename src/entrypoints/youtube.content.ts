import { YouTubeAdapter } from '../sites/youtube/adapter';

export default defineContentScript({
  matches: ['*://*.youtube.com/*', '*://*.youtube-nocookie.com/*'],
  runAt: 'document_idle',
  main() {
    const adapter = new YouTubeAdapter();
    const inspect = () => {
      const media = adapter.extractMediaContext(new URL(window.location.href));
      if (!media) {
        return;
      }
      // Milestone 1 will wire playback-engine, ad-state gating, and Shadow DOM overlays here.
      void media;
    };

    inspect();
    adapter.observeNavigation(inspect);
  },
});
