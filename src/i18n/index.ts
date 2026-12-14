import type { LocaleCode } from '../storage/schema';

export interface MessageCatalog {
  appName: string;
  tagline: string;
  networkLabel: string;
  nodesLabel: string;
  refreshNodes: string;
  openOptions: string;
  enabledLabel: string;
  statusHealthy: string;
  statusNoNodes: string;
}

const ZH_CN: MessageCatalog = {
  appName: 'bsb-mesh',
  tagline: '去中心化多站点片段跳过扩展',
  networkLabel: '当前网络',
  nodesLabel: '节点池',
  refreshNodes: '刷新节点状态',
  openOptions: '打开设置',
  enabledLabel: '启用跳过引擎',
  statusHealthy: '已就绪',
  statusNoNodes: '等待节点探测',
};

const EN: MessageCatalog = {
  appName: 'bsb-mesh',
  tagline: 'Decentralized multi-site segment skipper',
  networkLabel: 'Network',
  nodesLabel: 'Mesh Nodes',
  refreshNodes: 'Refresh Nodes',
  openOptions: 'Settings',
  enabledLabel: 'Enable Engine',
  statusHealthy: 'Ready',
  statusNoNodes: 'Awaiting probe',
};

const CATALOGS: Record<LocaleCode, MessageCatalog> = {
  'zh-CN': ZH_CN,
  en: EN,
};

export function getMessages(locale: LocaleCode): MessageCatalog {
  return CATALOGS[locale] ?? ZH_CN;
}
