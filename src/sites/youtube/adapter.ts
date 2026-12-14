import type { MediaContext, SegmentCategory } from '../../core/types';
import type { SiteAdapter } from '../adapter';

/** Mirrors YOUTUBE_CATEGORIES in bsb-mesh/src/sites.rs. */
export const YOUTUBE_CATEGORIES: readonly SegmentCategory[] = [
  'sponsor',
  'selfpromo',
  'exclusive_access',
  'interaction',
  'poi_highlight',
  'intro',
  'outro',
  'preview',
  'hook',
  'filler',
  'music_offtopic',
  'chapter',
] as const;

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_PATH_ID_RE = /^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})(?:\/|$)/;

export class YouTubeAdapter implements SiteAdapter {
  readonly service = 'YouTube' as const;
  readonly usesCid = false;
  readonly defaultCategories = YOUTUBE_CATEGORIES;

  matchUrl(url: URL): boolean {
    const host = url.hostname.toLowerCase();
    return (
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtu.be' ||
      host === 'youtube-nocookie.com' ||
      host.endsWith('.youtube-nocookie.com')
    );
  }

  extractMediaContext(url: URL): MediaContext | null {
    if (!this.matchUrl(url)) {
      return null;
    }
    const host = url.hostname.toLowerCase();
    let candidate: string | null = null;
    if (host === 'youtu.be') {
      candidate = url.pathname.replace(/^\/+/, '').split('/')[0] ?? null;
    } else if (url.pathname === '/watch') {
      candidate = url.searchParams.get('v');
    } else {
      candidate = url.pathname.match(YOUTUBE_PATH_ID_RE)?.[1] ?? null;
    }
    if (!candidate || !YOUTUBE_ID_RE.test(candidate)) {
      return null;
    }
    return {
      service: this.service,
      videoId: candidate,
      url: url.href,
    };
  }

  isAdPlaying(doc: Document): boolean {
    const player = doc.querySelector('.html5-video-player');
    if (!player) {
      return false;
    }
    return (
      player.classList.contains('ad-showing') ||
      player.classList.contains('ad-interrupting')
    );
  }

  findVideoElement(doc: Document): HTMLVideoElement | null {
    return (
      doc.querySelector<HTMLVideoElement>('video.html5-main-video') ??
      doc.querySelector<HTMLVideoElement>('#movie_player video') ??
      doc.querySelector<HTMLVideoElement>('video')
    );
  }

  findProgressBarHost(doc: Document): HTMLElement | null {
    return doc.querySelector<HTMLElement>('.ytp-progress-list');
  }

  observeNavigation(onChange: () => void): () => void {
    const handler = () => onChange();
    window.addEventListener('yt-navigate-finish', handler);
    window.addEventListener('popstate', handler);
    return () => {
      window.removeEventListener('yt-navigate-finish', handler);
      window.removeEventListener('popstate', handler);
    };
  }
}
