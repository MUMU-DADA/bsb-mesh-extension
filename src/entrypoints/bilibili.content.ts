import { BilibiliAdapter } from '../sites/bilibili/adapter';

export default defineContentScript({
  matches: ['*://*.bilibili.com/*'],
  runAt: 'document_idle',
  main() {
    const adapter = new BilibiliAdapter();
    const inspect = () => {
      const media = adapter.extractMediaContext(new URL(window.location.href));
      if (!media) {
        return;
      }
      // Milestone 1 will wire playback-engine, cid lookup, and Shadow DOM overlays here.
      void media;
    };

    inspect();
    adapter.observeNavigation(inspect);
  },
});
