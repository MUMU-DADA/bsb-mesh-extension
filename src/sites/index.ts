import { SiteRegistry } from './adapter';
import { BilibiliAdapter } from './bilibili/adapter';
import { YouTubeAdapter } from './youtube/adapter';

export { SiteRegistry, type SiteAdapter } from './adapter';
export { BilibiliAdapter, BILIBILI_CATEGORIES } from './bilibili/adapter';
export { YouTubeAdapter, YOUTUBE_CATEGORIES } from './youtube/adapter';

export function createDefaultSiteRegistry(): SiteRegistry {
  const registry = new SiteRegistry();
  registry.register(new BilibiliAdapter());
  registry.register(new YouTubeAdapter());
  return registry;
}
