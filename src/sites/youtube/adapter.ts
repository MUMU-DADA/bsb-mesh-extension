import type { MediaContext, SegmentCategory } from '../../core/types';
import type { ChannelInfo, NotePlace, PlayableVideoElement, SiteAdapter } from '../adapter';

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
  readonly controlButtonSize = 36;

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
    const player = doc.querySelector('#movie_player, .html5-video-player');
    if (!player) {
      return false;
    }
    return (
      player.classList.contains('ad-showing') ||
      player.classList.contains('ad-interrupting') ||
      Boolean(player.querySelector('.ytp-ad-player-overlay, .ytp-ad-player-overlay-layout'))
    );
  }

  extractChannelInfo(doc: Document): ChannelInfo | null {
    const selectors = [
      'ytd-video-owner-renderer #channel-name a[href]',
      'ytd-video-owner-renderer a.yt-simple-endpoint[href]',
      '#owner ytd-channel-name a[href]',
      'ytmusic-player-bar .byline a[href]',
      '.ytp-title-channel-logo[href]',
    ];
    for (const sel of selectors) {
      const link = doc.querySelector<HTMLAnchorElement>(sel);
      if (!link) continue;
      const rawHref = link.getAttribute('href') ?? '';
      const m = rawHref.match(/\/?(channel\/[^/?#]+|@[^/?#]+|c\/[^/?#]+|user\/[^/?#]+)/i);
      if (!m?.[1]) continue;
      const id = m[1].toLowerCase();
      const name = (link.textContent ?? link.getAttribute('aria-label') ?? '').trim() || m[1];
      return { id, name };
    }
    return null;
  }

  findVideoElement(doc: Document): PlayableVideoElement | null {
    if (window.location.pathname.startsWith('/shorts/')) {
      const shortsVideo = doc.querySelector<PlayableVideoElement>(
        'ytd-reel-video-renderer[is-active] video.html5-main-video, ytd-reel-video-renderer[is-active] video',
      );
      if (shortsVideo) return shortsVideo;
    }
    return (
      doc.querySelector<PlayableVideoElement>('#movie_player video.html5-main-video') ??
      doc.querySelector<PlayableVideoElement>('video.html5-main-video') ??
      doc.querySelector<PlayableVideoElement>('#movie_player video') ??
      doc.querySelector<PlayableVideoElement>('ytmusic-player video')
    );
  }

  findProgressBarHost(doc: Document): HTMLElement | null {
    return (
      doc.querySelector<HTMLElement>('#movie_player .ytp-progress-bar') ??
      doc.querySelector<HTMLElement>('.ytp-progress-bar') ??
      doc.querySelector<HTMLElement>('ytmusic-player-bar #progress-bar #sliderBar') ??
      doc.querySelector<HTMLElement>('#movie_player .ytp-progress-list')
    );
  }

  findProgressHoverTarget(doc: Document): HTMLElement | null {
    return (
      doc.querySelector<HTMLElement>('#movie_player .ytp-progress-bar-container') ??
      doc.querySelector<HTMLElement>('ytmusic-player-bar #progress-bar') ??
      this.findProgressBarHost(doc)
    );
  }

  findDurationDisplay(doc: Document): HTMLElement | null {
    return (
      doc.querySelector<HTMLElement>('#movie_player .ytp-time-duration') ??
      doc.querySelector<HTMLElement>('ytmusic-player-bar .time-info')
    );
  }

  readonly coverLinkSelector = 'a[href*="/watch?v="], a[href*="/shorts/"]';
  // (The top left corner is where YouTube puts "New" and "LIVE", the bottom right one the length.)
  readonly coverCorner = 'bottom-left' as const;

  videoIdOfLink(url: URL): string | null {
    return this.extractMediaContext(url)?.videoId ?? null;
  }

  findNotePlace(doc: Document): NotePlace | null {
    if (window.location.pathname !== '/watch') return null;
    // Above the title, under the player.
    const box = doc.querySelector<HTMLElement>('ytd-watch-metadata #above-the-fold');
    return box && box.getClientRects().length > 0 ? { parent: box, as: 'row' } : null;
  }

  findPlayerContainer(doc: Document): HTMLElement | null {
    if (window.location.pathname.startsWith('/shorts/')) {
      const shortsPlayer = doc.querySelector<HTMLElement>(
        'ytd-reel-video-renderer[is-active] #player-container, ytd-reel-video-renderer[is-active]',
      );
      if (shortsPlayer) return shortsPlayer;
    }
    return (
      doc.querySelector<HTMLElement>('#movie_player') ??
      doc.querySelector<HTMLElement>('.html5-video-player') ??
      doc.querySelector<HTMLElement>('ytmusic-player')
    );
  }

  findControlsBar(doc: Document): HTMLElement | null {
    return (
      doc.querySelector<HTMLElement>('#movie_player .ytp-right-controls') ??
      doc.querySelector<HTMLElement>('ytmusic-player-bar .right-controls-buttons')
    );
  }

  observeNavigation(onChange: () => void): () => void {
    let lastHref = window.location.href;
    const check = () => {
      if (window.location.href !== lastHref) {
        lastHref = window.location.href;
        onChange();
      }
    };
    const forceEmit = () => {
      lastHref = window.location.href;
      onChange();
    };
    window.addEventListener('yt-navigate-finish', forceEmit);
    window.addEventListener('yt-page-data-updated', check);
    window.addEventListener('popstate', check);
    const timer = window.setInterval(check, 500);
    return () => {
      window.removeEventListener('yt-navigate-finish', forceEmit);
      window.removeEventListener('yt-page-data-updated', check);
      window.removeEventListener('popstate', check);
      window.clearInterval(timer);
    };
  }
}
