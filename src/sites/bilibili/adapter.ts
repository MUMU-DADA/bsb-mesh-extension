import type { MediaContext, SegmentCategory } from '../../core/types';
import type { SiteAdapter } from '../adapter';

/** Mirrors BILIBILI_CATEGORIES in bsb-mesh/src/sites.rs. */
export const BILIBILI_CATEGORIES: readonly SegmentCategory[] = [
  'sponsor',
  'selfpromo',
  'exclusive_access',
  'interaction',
  'poi_highlight',
  'intro',
  'outro',
  'preview',
  'filler',
  'padding',
  'jumpscare',
  'music_offtopic',
  'chapter',
  'aigc_voiceover',
  'aigc_script',
  'aigc_video',
  'aigc_overall',
] as const;

const BILIBILI_VIDEO_PATH_RE = /^\/(?:video|bangumi\/play|festival\/[^/]+)\/(BV[0-9A-Za-z]+|av\d+|ep\d+|ss\d+)/i;

export class BilibiliAdapter implements SiteAdapter {
  readonly service = 'Bilibili' as const;
  readonly usesCid = true;
  readonly defaultCategories = BILIBILI_CATEGORIES;

  matchUrl(url: URL): boolean {
    const host = url.hostname.toLowerCase();
    return host === 'bilibili.com' || host.endsWith('.bilibili.com');
  }

  extractMediaContext(url: URL): MediaContext | null {
    if (!this.matchUrl(url)) {
      return null;
    }
    const match = url.pathname.match(BILIBILI_VIDEO_PATH_RE);
    const rawId = match?.[1] ?? url.searchParams.get('bvid');
    if (!rawId) {
      return null;
    }
    const videoId = rawId.startsWith('bv') ? `BV${rawId.slice(2)}` : rawId;
    return {
      service: this.service,
      videoId,
      url: url.href,
    };
  }

  isAdPlaying(): boolean {
    // Bilibili regular playback rarely swaps main <video> for pre-roll ads; refine in M1.
    return false;
  }

  findVideoElement(doc: Document): HTMLVideoElement | null {
    return (
      doc.querySelector<HTMLVideoElement>('.bpx-player-video-wrap video') ??
      doc.querySelector<HTMLVideoElement>('.bilibili-player-video video') ??
      doc.querySelector<HTMLVideoElement>('video')
    );
  }

  findProgressBarHost(doc: Document): HTMLElement | null {
    return (
      doc.querySelector<HTMLElement>('.bpx-player-progress-schedule') ??
      doc.querySelector<HTMLElement>('.bpx-player-progress')
    );
  }

  observeNavigation(onChange: () => void): () => void {
    const handler = () => onChange();
    window.addEventListener('popstate', handler);
    window.addEventListener('hashchange', handler);
    return () => {
      window.removeEventListener('popstate', handler);
      window.removeEventListener('hashchange', handler);
    };
  }
}
