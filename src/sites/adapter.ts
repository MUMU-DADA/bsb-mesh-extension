import type { MediaContext, SegmentCategory, ServiceName } from '../core/types';

/**
 * Pluggable site adapter contract.
 *
 * Adding support for a new video site only requires implementing this interface,
 * registering it in `src/sites/index.ts`, and wiring a content-script match entry.
 * Mesh routing, hash-prefix queries, playback skip logic, and Shadow DOM overlays
 * remain completely site-agnostic.
 */
export interface SiteAdapter {
  /** Canonical service name matching bsb-mesh `src/sites.rs` (e.g. "Bilibili", "YouTube"). */
  readonly service: ServiceName;
  /** Whether multi-part videos on this site require `cid` disambiguation. */
  readonly usesCid: boolean;
  /** Default categories advertised by this site. */
  readonly defaultCategories: readonly SegmentCategory[];

  /** Returns true if this adapter handles the given URL. */
  matchUrl(url: URL): boolean;

  /** Extracts canonical videoId (and optional cid) from the current page. */
  extractMediaContext(url: URL, doc?: Document): MediaContext | null;

  /** Returns true when a platform pre-roll/mid-roll ad is playing (skip engine must pause). */
  isAdPlaying(doc: Document): boolean;

  /** Locates the active primary <video> element for the main player. */
  findVideoElement(doc: Document): HTMLVideoElement | null;

  /** Locates the progress bar container where segment markers should be rendered. */
  findProgressBarHost(doc: Document): HTMLElement | null;

  /** Subscribes to SPA route / part-switch changes and returns an unsubscribe handle. */
  observeNavigation(onChange: () => void): () => void;
}

export class SiteRegistry {
  private readonly adapters = new Map<ServiceName, SiteAdapter>();

  register(adapter: SiteAdapter): void {
    this.adapters.set(adapter.service, adapter);
  }

  get(service: ServiceName): SiteAdapter | undefined {
    return this.adapters.get(service);
  }

  all(): SiteAdapter[] {
    return [...this.adapters.values()];
  }

  matchUrl(url: URL): SiteAdapter | undefined {
    for (const adapter of this.adapters.values()) {
      if (adapter.matchUrl(url)) {
        return adapter;
      }
    }
    return undefined;
  }
}
