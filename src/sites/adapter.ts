import type { MediaContext, SegmentCategory, ServiceName } from '../core/types';

export interface VideoFrameCallbackMetadataLike {
  presentationTime: number;
  expectedDisplayTime: number;
  width: number;
  height: number;
  mediaTime: number;
  presentedFrames: number;
}

/**
 * Unified playable media handle (supports standard HTMLVideoElement as well as
 * Bilibili's custom `<bwp-video>` WASM video element).
 */
export interface PlayableVideoElement extends HTMLElement {
  currentTime: number;
  duration: number;
  muted: boolean;
  paused: boolean;
  playbackRate?: number;
  play?: () => Promise<void> | void;
  pause?: () => void;
  requestVideoFrameCallback?: (
    callback: (now: number, metadata: VideoFrameCallbackMetadataLike) => void,
  ) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
}

/**
 * Pluggable site adapter contract.
 *
 * Adding support for a new video site only requires implementing this interface,
 * registering it in `src/sites/index.ts`, and adding a lightweight content-script entry.
 * Mesh routing, hash-prefix queries, playback skip logic, Shadow DOM UI, and
 * segment submission remain completely site-agnostic.
 */
export interface ControlBarMetrics {
  buttonWidth: number;
  buttonHeight: number;
  alignSelf: 'flex-start' | 'center';
  iconSize: number;
  margin: string;
}

export interface ChannelInfo {
  id: string;
  name: string;
}

/**
 * Room for a short note about the video outside the picture: as one more item of a line the
 * site shows next to the player (`item`), or as a line of its own at the start of `parent` (`row`).
 */
export interface NotePlace {
  parent: HTMLElement;
  as: 'item' | 'row';
}

/** One line of a text-only list of videos. */
export interface ListRow {
  /** The line itself: what is watched for coming into view. */
  el: HTMLElement;
  videoId: string;
  /** The mark is put into `into`, in front of `before` (at the end when `before` is `null`). */
  into: HTMLElement;
  before: Element | null;
}

export interface SiteAdapter {
  /** Canonical service name matching bsb-mesh `src/sites.rs` (e.g. "Bilibili", "YouTube"). */
  readonly service: ServiceName;
  /** Whether multi-part videos on this site require `cid` disambiguation. */
  readonly usesCid: boolean;
  /** Default categories advertised by this site. */
  readonly defaultCategories: readonly SegmentCategory[];

  /** Returns true if this adapter handles the given URL. */
  matchUrl(url: URL): boolean;

  /** Synchronously extracts canonical videoId (and optional partIndex/cid) from URL/DOM. */
  extractMediaContext(url: URL, doc?: Document): MediaContext | null;

  /**
   * Optional asynchronous refinement (e.g. resolving Bilibili multi-part `cid` after SPA
   * navigation without reloading the document, or the BV number of a bangumi episode).
   * `null`: the page's video cannot be named in the way segments are stored, so the network is
   * not asked and nothing is shown.
   */
  resolveMediaContext?(base: MediaContext, doc: Document): Promise<MediaContext | null>;

  /** Returns true when a platform pre-roll/mid-roll ad is playing (skip engine must pause). */
  isAdPlaying(doc: Document): boolean;

  /** Optional creator/channel identity extraction for per-channel whitelisting. */
  extractChannelInfo?(doc: Document): ChannelInfo | null;

  /** Locates the active primary playable video element. */
  findVideoElement(doc: Document): PlayableVideoElement | null;

  /** Locates the progress bar track where colored segment overlays are rendered. */
  findProgressBarHost(doc: Document): HTMLElement | null;

  /**
   * Locates the thin progress bar a player shows while its controls are hidden, if it has one.
   * The segments are drawn there as well: it is what the user sees most of the time.
   */
  findMiniProgressBarHost?(doc: Document): HTMLElement | null;

  /** Locates the wider seekbar hit-area element for hover tooltip tracking. */
  findProgressHoverTarget?(doc: Document): HTMLElement | null;

  /** Locates the player's duration label element to show net duration next to it. */
  findDurationDisplay?(doc: Document): HTMLElement | null;

  /**
   * Where a note about the whole video can sit outside the picture (`ui/whole-video-note.tsx`).
   * `'later'`: there is such a place, but the page must not be touched yet. `null` or not
   * implemented: the note is shown inside the picture.
   */
  findNotePlace?(doc: Document): NotePlace | 'later' | null;

  /**
   * Lists of videos (home page, search, recommendations): the links that may be covers, and the
   * video a link leads to. For the marks on covers, see `sites/cover-labels.ts`.
   */
  readonly coverLinkSelector?: string;
  videoIdOfLink?(url: URL): string | null;
  /** The corner of a cover the site leaves free for a mark; the top left one unless said. */
  readonly coverCorner?: 'top-left' | 'bottom-left';
  /**
   * Lists of videos without covers (the lines of a collection next to the player): each line,
   * the video it stands for, and where a short mark goes in it.
   */
  findListRows?(doc: Document): ListRow[];

  /**
   * May a node be added inside `where` now? `false` while the site still has to take over the
   * HTML its server made around that element: see the Bilibili adapter. Not implemented: always.
   */
  pageCanBeTouched?(doc: Document, where?: Element | null): boolean;

  /** Locates the player wrapper element (persists in fullscreen) for Shadow DOM overlays. */
  findPlayerContainer(doc: Document): HTMLElement | null;

  /** Locates the player control bar where compact bsb-mesh trigger buttons can be inserted. */
  findControlsBar(doc: Document): HTMLElement | null;

  /** Preferred control-bar visual height in pixels so injected buttons blend naturally. */
  readonly controlButtonSize?: number;

  /**
   * Optional dynamic layout metrics for injected control-bar buttons so sites whose
   * native icons top-align or resize across normal/fullscreen modes stay pixel-aligned.
   */
  getControlBarMetrics?(controlsBar: HTMLElement): ControlBarMetrics;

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
