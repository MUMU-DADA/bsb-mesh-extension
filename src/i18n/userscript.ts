/**
 * What the script edition (`core/edition.ts`) says differently: it is no extension, has no toolbar
 * popup, and does not mark, submit or vote. Everything else comes from the catalogs as it is.
 */
import type { LocaleCode } from '../storage/schema';
import type { MessageCatalog } from './catalog';

type Text = string | readonly unknown[] | ((...args: never[]) => unknown);
/** Some of the texts of a catalog. */
export type SomeTexts<T> = { [K in keyof T]?: T[K] extends Text ? T[K] : SomeTexts<T[K]> };

export const USERSCRIPT_TEXTS: Record<LocaleCode, SomeTexts<MessageCatalog>> = {
  'zh-CN': {
    options: {
      general: { showButtonsHint: '打开片段列表的快捷按钮，设置也从那里进。' },
      creators: {
        intro:
          '白名单里的 UP 主和频道，视频不会被自动跳过或静音，片段仍然标在进度条上。可以在播放器的片段列表里添加。',
      },
      network: {
        joinNote:
          '接入后，只向这个网络的节点查片段，由这个网络的锚点担保，和主网无关。随时可以切回主网。',
      },
      privacy: {
        facts: [
          '没有账号，不读取 Cookie，不收集浏览记录。',
          '查片段时，只发送视频编号哈希值的前几位，同一个前缀对应很多视频。',
          '设置只存在你的脚本管理器里，这个网页不会收到任何东西。',
        ],
        markNote:
          '每个请求会带上脚本的版本、脚本管理器的名字、浏览器和系统类型，用来统计各版本的使用情况，不含个人信息。',
      },
      backup: {
        lead: '换电脑或重装浏览器之前，先把设置存成文件。',
        exportSettingsHint: '保存成一个文件。',
        resetHint: '所有设置回到刚安装时的样子。',
      },
      about: {
        thisCopy: '这个脚本',
        feedbackHint: '脚本出了问题，可以告诉开发者；最好附上下面的诊断信息。',
        diagnosticsHint:
          '版本、脚本管理器、浏览器、网络和节点的应答情况。只复制到剪贴板，不会发送出去；不含观看记录和节点地址。',
        update: { userHint: '脚本管理器不一定会及时更新脚本。有新版本时会在这里告诉你。' },
      },
    },
    player: {
      noSegmentsHint: '想动手标记，可以在 Chrome、Edge 或 Firefox 里装 bsb-mesh 扩展。',
    },
  },
  en: {
    options: {
      general: { showButtonsHint: 'A shortcut to the segment list, and from there to these settings.' },
      creators: {
        intro:
          'Videos of the creators and channels listed here are never skipped or muted automatically; their segments still show on the progress bar. Add them from the segment list in the player.',
      },
      network: {
        joinNote:
          'Once joined, segments are looked up at the nodes of this network only; its anchor nodes vouch for them, not those of the main network. You can always go back to the main network.',
      },
      privacy: {
        facts: [
          'No account, no cookies read, no browsing history collected.',
          'Looking a video up sends only the first characters of a hash of its ID; many videos share them.',
          'The settings stay in your script manager. This web page is not sent any of it.',
        ],
        markNote:
          'Every request carries the script’s version, the name of the script manager, the browser and the system, to count how the versions are used. Nothing personal.',
      },
      backup: {
        lead: 'Before you change computers or reinstall the browser, save the settings as a file.',
        exportSettingsHint: 'Saved as one file.',
        resetHint: 'Every setting as it was when first installed.',
      },
      about: {
        thisCopy: 'This script',
        feedbackHint: 'Something wrong with the script? Tell its developer, best with the diagnostics below.',
        diagnosticsHint:
          'Version, script manager, browser, network and how the nodes answer. Only copied to the clipboard, never sent; no history, no node addresses.',
        update: { userHint: 'Script managers do not always update a script in time. New versions are announced here.' },
      },
    },
    player: {
      noSegmentsHint: 'To mark some yourself, get the bsb-mesh extension for Chrome, Edge or Firefox.',
    },
  },
};

/** A catalog with some of its texts replaced. */
export function withTexts<T extends object>(catalog: T, other: SomeTexts<T>): T {
  const out = { ...catalog } as Record<string, unknown>;
  for (const [key, value] of Object.entries(other)) {
    const inner = value !== null && typeof value === 'object' && !Array.isArray(value);
    out[key] = inner ? withTexts(out[key] as object, value as object) : value;
  }
  return out as T;
}
