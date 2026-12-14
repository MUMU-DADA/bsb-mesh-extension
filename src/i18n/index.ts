import type { ActionType, CategoryBehavior, SegmentCategory } from '../core/types';
import type { LocaleCode } from '../storage/schema';

export interface MessageCatalog {
  appName: string;
  tagline: string;
  networkLabel: string;
  nodesLabel: string;
  refreshNodes: string;
  verifyConsensus: string;
  consensusOk: string;
  consensusMismatch: string;
  consensusNeedMore: string;
  openOptions: string;
  enabledLabel: string;
  statusHealthy: string;
  statusNoNodes: string;
  skipsCountLabel: string;
  savedTimeLabel: string;
  autoRoute: string;
  pinnedBadge: string;
  pinNode: string;
  unpinNode: string;
  anchorRole: string;
  communityRole: string;
  readOnlyTag: string;
  writableTag: string;
  // Overlay & player UI
  skippedNotice: (catName: string) => string;
  manualSkipPrompt: (catName: string) => string;
  mutedNotice: (catName: string) => string;
  undoSkip: string;
  skipNow: string;
  unmuteNow: string;
  jumpToPoi: string;
  segmentsTab: string;
  submitTab: string;
  noSegmentsFound: string;
  markStart: string;
  markEnd: string;
  addDraft: string;
  submitAll: string;
  submitting: string;
  submitSuccess: (count: number) => string;
  voteRecorded: string;
  actionTypeLabel: string;
  categoryLabel: string;
  startLabel: string;
  endLabel: string;
  descriptionLabel: string;
  descriptionPlaceholder: string;
  lockedCategoryHint: string;
  sourceNodePrefix: string;
  // Options tabs & fields
  optionsTitle: string;
  tabGeneral: string;
  tabCategories: string;
  tabMesh: string;
  tabIdentity: string;
  languageLabel: string;
  showProgressBarLabel: string;
  showFullLabelsLabel: string;
  showPlayerButtonsLabel: string;
  trackSkipViewsLabel: string;
  noticeDurationLabel: string;
  siteTogglesTitle: string;
  keybindsTitle: string;
  addCustomNodePlaceholder: string;
  addNodeBtn: string;
  removeBtn: string;
  userIdLabel: string;
  userIdHint: string;
  revealBtn: string;
  hideBtn: string;
  copyBtn: string;
  copiedBtn: string;
  regenerateBtn: string;
  saveBtn: string;
  savedToast: string;
  usernameLabel: string;
  setUsernameBtn: string;
  exportConfigBtn: string;
  importConfigBtn: string;
  resetDefaultsBtn: string;
  userStatsTitle: string;
  userSubmissionsLabel: string;
  userMinutesSavedLabel: string;
  userViewsLabel: string;
  categories: Record<string, { name: string; desc: string }>;
  behaviors: Record<CategoryBehavior, string>;
  actions: Record<ActionType, string>;
  validationErrors: Record<string, string>;
}

const ZH_CN: MessageCatalog = {
  appName: 'bsb-mesh',
  tagline: '去中心化多站点片段跳过扩展',
  networkLabel: '当前网络',
  nodesLabel: '活跃节点',
  refreshNodes: '刷新节点池',
  verifyConsensus: '交叉验哈希',
  consensusOk: '多节点共识一致',
  consensusMismatch: '检测到节点根哈希不一致',
  consensusNeedMore: '需至少 2 个健康节点对比',
  openOptions: '完整设置',
  enabledLabel: '启用跳过引擎',
  statusHealthy: '联邦在线',
  statusNoNodes: '等待探测',
  skipsCountLabel: '已跳过片段',
  savedTimeLabel: '累计节省',
  autoRoute: '自动择优路由',
  pinnedBadge: '已锁定',
  pinNode: '锁定',
  unpinNode: '取消锁定',
  anchorRole: '锚点',
  communityRole: '社区',
  readOnlyTag: '只读',
  writableTag: '可写',
  skippedNotice: (cat) => `已跳过「${cat}」`,
  manualSkipPrompt: (cat) => `检测到「${cat}」`,
  mutedNotice: (cat) => `已静音「${cat}」`,
  undoSkip: '撤销',
  skipNow: '立即跳过',
  unmuteNow: '恢复声音',
  jumpToPoi: '空降高能点',
  segmentsTab: '当前片段',
  submitTab: '打点提交',
  noSegmentsFound: '当前视频暂无社区标注片段',
  markStart: '设为起点',
  markEnd: '设为终点',
  addDraft: '加入待提交列表',
  submitAll: '提交至 Mesh 主网',
  submitting: '正在提交（节点 PoW 签名中）…',
  submitSuccess: (count) => `成功提交 ${count} 条片段并已广播`,
  voteRecorded: '投票已记录',
  actionTypeLabel: '动作类型',
  categoryLabel: '分类',
  startLabel: '起点',
  endLabel: '终点',
  descriptionLabel: '备注 / 章节名',
  descriptionPlaceholder: '章节标题或补充说明（可选）',
  lockedCategoryHint: '该分类已被管理员锁定',
  sourceNodePrefix: '数据节点',
  optionsTitle: 'bsb-mesh 扩展设置',
  tabGeneral: '常规与快捷键',
  tabCategories: '分类策略',
  tabMesh: 'Mesh 节点与网络',
  tabIdentity: '身份与备份',
  languageLabel: '界面语言',
  showProgressBarLabel: '在播放器进度条上显示彩色片段',
  showFullLabelsLabel: '在播放器角落显示全视频 / AIGC 标签',
  showPlayerButtonsLabel: '在播放器控制栏注入快捷按钮',
  trackSkipViewsLabel: '跳过片段后匿名上报计数（帮助全网统计节省时长）',
  noticeDurationLabel: '跳过提示浮窗停留时间（秒）',
  siteTogglesTitle: '站点开关（支持未来扩展新站点）',
  keybindsTitle: '快捷键（视频播放页生效，输入框内自动忽略）',
  addCustomNodePlaceholder: 'https://your-node.example.com 或 http://127.0.0.1:8080',
  addNodeBtn: '添加节点',
  removeBtn: '移除',
  userIdLabel: '匿名用户 ID (userID)',
  userIdHint: '兼容 SponsorBlock / BilibiliSponsorBlock 的本地私有 ID，可用于继承历史贡献与投票权。',
  revealBtn: '显示',
  hideBtn: '隐藏',
  copyBtn: '复制',
  copiedBtn: '已复制',
  regenerateBtn: '随机生成',
  saveBtn: '保存',
  savedToast: '设置已保存',
  usernameLabel: '公开显示昵称',
  setUsernameBtn: '更新昵称',
  exportConfigBtn: '导出配置 JSON',
  importConfigBtn: '导入配置 JSON',
  resetDefaultsBtn: '恢复默认设置',
  userStatsTitle: '我的 Mesh 贡献统计',
  userSubmissionsLabel: '提交片段',
  userMinutesSavedLabel: '为他人节省（分钟）',
  userViewsLabel: '帮助跳过次数',
  categories: {
    sponsor: { name: '赞助商 / 恰饭广告', desc: '付费推广、口播广告或商业植入' },
    selfpromo: { name: '自我推广 / 卖课带货', desc: 'UP 主自家店铺、周边、课程或频道宣传' },
    exclusive_access: { name: '免费获取 / 抢先评测（全片）', desc: '产品由厂商免费提供或抢先体验' },
    interaction: { name: '一键三连 / 互动提醒', desc: '求点赞、投币、收藏、订阅、转发等口播' },
    poi_highlight: { name: '高能空降点', desc: '观众最想直接跳转的正片核心瞬间' },
    intro: { name: '片头 / 过场动画', desc: '无实质内容的开场动画或停顿' },
    outro: { name: '片尾 / 致谢画面', desc: '结束画面、鸣谢名单或下期预告' },
    preview: { name: '精彩回顾 / 下期预告', desc: '开头高能剧透或往期内容回顾' },
    hook: { name: '开场引子 (YouTube)', desc: '无实质信息的吊胃口开场白' },
    filler: { name: '跑题闲聊 / 水时长', desc: '偏离主题的玩笑或纯水时长片段' },
    padding: { name: '静默留白 (B站)', desc: '长时间无内容黑屏或空白留白' },
    jumpscare: { name: '惊吓 / 爆音警告 (B站)', desc: '高能恐怖画面或突发刺耳爆音' },
    music_offtopic: { name: 'MV 非音乐片段', desc: '音乐视频中的前奏剧情或非音乐部分' },
    chapter: { name: '视频章节', desc: '社区标注的视频分段章节标题' },
    aigc_voiceover: { name: 'AIGC 配音 (全片)', desc: 'B站全视频 AI 合成配音标识' },
    aigc_script: { name: 'AIGC 文案 (全片)', desc: 'B站全视频 AI 生成文案标识' },
    aigc_video: { name: 'AIGC 画面 (全片)', desc: 'B站全视频 AI 生成视频画面标识' },
    aigc_overall: { name: 'AIGC 内容 (全片)', desc: 'B站全视频整体为 AI 生成内容标识' },
  },
  behaviors: {
    auto_skip: '自动跳过',
    manual_skip: '提示手动跳过',
    mute: '自动静音',
    show_only: '仅显示标记',
    ignore: '忽略不显示',
  },
  actions: {
    skip: '跳过片段 (skip)',
    mute: '静音片段 (mute)',
    poi: '空降坐标 (poi)',
    full: '全视频标签 (full)',
    chapter: '章节分段 (chapter)',
  },
  validationErrors: {
    invalid_category_action: '当前站点不支持该分类与动作的组合',
    invalid_time_range: '起止时间无效（结束时间需大于等于开始时间）',
    full_must_be_zero: '全视频标签的起止时间必须为 0:00',
    poi_must_be_point: '空降坐标的起点与终点必须相同',
    segment_too_short: '片段长度不能小于 0.2 秒',
    exceeds_duration: '结束时间超出了视频总时长',
    chapter_needs_title: '章节片段需要填写章节标题',
    description_too_long: '备注不能超过 256 个字符',
  },
};

const EN: MessageCatalog = {
  appName: 'bsb-mesh',
  tagline: 'Decentralized multi-site segment skipper',
  networkLabel: 'Network',
  nodesLabel: 'Active Nodes',
  refreshNodes: 'Refresh Pool',
  verifyConsensus: 'Verify Roots',
  consensusOk: 'Multi-node roots match',
  consensusMismatch: 'Root hash mismatch detected',
  consensusNeedMore: 'Need >= 2 healthy nodes',
  openOptions: 'Settings',
  enabledLabel: 'Enable Engine',
  statusHealthy: 'Mesh Online',
  statusNoNodes: 'Awaiting Probe',
  skipsCountLabel: 'Segments Skipped',
  savedTimeLabel: 'Time Saved',
  autoRoute: 'Auto Smart Routing',
  pinnedBadge: 'Pinned',
  pinNode: 'Pin',
  unpinNode: 'Unpin',
  anchorRole: 'Anchor',
  communityRole: 'Community',
  readOnlyTag: 'RO',
  writableTag: 'R/W',
  skippedNotice: (cat) => `Skipped "${cat}"`,
  manualSkipPrompt: (cat) => `Found "${cat}"`,
  mutedNotice: (cat) => `Muted "${cat}"`,
  undoSkip: 'Undo',
  skipNow: 'Skip',
  unmuteNow: 'Unmute',
  jumpToPoi: 'Jump to Highlight',
  segmentsTab: 'Segments',
  submitTab: 'Submit',
  noSegmentsFound: 'No community segments for this video yet',
  markStart: 'Set Start',
  markEnd: 'Set End',
  addDraft: 'Add to Queue',
  submitAll: 'Submit to bsb-mesh',
  submitting: 'Submitting (mining bridge PoW)…',
  submitSuccess: (count) => `Submitted ${count} segment(s) to mesh`,
  voteRecorded: 'Vote recorded',
  actionTypeLabel: 'Action',
  categoryLabel: 'Category',
  startLabel: 'Start',
  endLabel: 'End',
  descriptionLabel: 'Note / Chapter Title',
  descriptionPlaceholder: 'Optional chapter title or description',
  lockedCategoryHint: 'This category is locked by moderators',
  sourceNodePrefix: 'Node',
  optionsTitle: 'bsb-mesh Extension Settings',
  tabGeneral: 'General & Keys',
  tabCategories: 'Categories',
  tabMesh: 'Mesh & Nodes',
  tabIdentity: 'Identity & Backup',
  languageLabel: 'Interface Language',
  showProgressBarLabel: 'Show colored segments on player progress bar',
  showFullLabelsLabel: 'Show full-video / AIGC badges on player',
  showPlayerButtonsLabel: 'Inject quick controls into video player bar',
  trackSkipViewsLabel: 'Anonymously report skip counts to network stats',
  noticeDurationLabel: 'Skip toast duration (seconds)',
  siteTogglesTitle: 'Site Adapters (extensible for future sites)',
  keybindsTitle: 'Keyboard Shortcuts (ignored inside text inputs)',
  addCustomNodePlaceholder: 'https://your-node.example.com or http://127.0.0.1:8080',
  addNodeBtn: 'Add Node',
  removeBtn: 'Remove',
  userIdLabel: 'Anonymous User ID (userID)',
  userIdHint: 'Compatible with SponsorBlock / BilibiliSponsorBlock private userID.',
  revealBtn: 'Reveal',
  hideBtn: 'Hide',
  copyBtn: 'Copy',
  copiedBtn: 'Copied',
  regenerateBtn: 'Generate New',
  saveBtn: 'Save',
  savedToast: 'Settings saved',
  usernameLabel: 'Public Display Name',
  setUsernameBtn: 'Update Name',
  exportConfigBtn: 'Export JSON',
  importConfigBtn: 'Import JSON',
  resetDefaultsBtn: 'Reset Defaults',
  userStatsTitle: 'Your Mesh Contribution Stats',
  userSubmissionsLabel: 'Submissions',
  userMinutesSavedLabel: 'Minutes Saved',
  userViewsLabel: 'Skips Helped',
  categories: {
    sponsor: { name: 'Sponsor', desc: 'Paid promotion, paid referrals, and direct ads' },
    selfpromo: { name: 'Unpaid / Self Promotion', desc: 'Merch, personal channel, or unpaid promo' },
    exclusive_access: { name: 'Exclusive Access (Full)', desc: 'Free review units or early access' },
    interaction: { name: 'Interaction Reminder', desc: 'Reminders to like, subscribe, or follow' },
    poi_highlight: { name: 'Highlight (POI)', desc: 'The main point people want to jump to' },
    intro: { name: 'Intermission / Intro', desc: 'Opening animation or silent pause' },
    outro: { name: 'Endcards / Credits', desc: 'Credits or endcards at video finish' },
    preview: { name: 'Preview / Recap', desc: 'Quick summary of previous or upcoming content' },
    hook: { name: 'Hook / Greetings (YouTube)', desc: 'Opening fluff before actual content' },
    filler: { name: 'Filler Tangent', desc: 'Off-topic tangents or jokes' },
    padding: { name: 'Blank Padding (Bilibili)', desc: 'Extended silent or blank screen padding' },
    jumpscare: { name: 'Jumpscare / Loud Audio (Bilibili)', desc: 'Sudden loud noise or scary flash' },
    music_offtopic: { name: 'Music: Non-Music Section', desc: 'Non-music parts in music videos' },
    chapter: { name: 'Chapter', desc: 'Community-labeled video chapters' },
    aigc_voiceover: { name: 'AIGC Voiceover (Full)', desc: 'Bilibili AI-generated voiceover label' },
    aigc_script: { name: 'AIGC Script (Full)', desc: 'Bilibili AI-generated script label' },
    aigc_video: { name: 'AIGC Visuals (Full)', desc: 'Bilibili AI-generated video visuals label' },
    aigc_overall: { name: 'AIGC Overall (Full)', desc: 'Bilibili overall AI-generated content label' },
  },
  behaviors: {
    auto_skip: 'Auto Skip',
    manual_skip: 'Manual Prompt',
    mute: 'Auto Mute',
    show_only: 'Show Only',
    ignore: 'Ignore',
  },
  actions: {
    skip: 'Skip (skip)',
    mute: 'Mute (mute)',
    poi: 'Highlight (poi)',
    full: 'Full Video (full)',
    chapter: 'Chapter (chapter)',
  },
  validationErrors: {
    invalid_category_action: 'Category and action combination is not allowed on this site',
    invalid_time_range: 'End time must be greater than or equal to start time',
    full_must_be_zero: 'Full-video labels must use 0:00 -> 0:00',
    poi_must_be_point: 'POI highlights must have equal start and end times',
    segment_too_short: 'Segment must be at least 0.2 seconds long',
    exceeds_duration: 'Segment end exceeds video duration',
    chapter_needs_title: 'Chapter segments require a title',
    description_too_long: 'Description cannot exceed 256 characters',
  },
};

const CATALOGS: Record<LocaleCode, MessageCatalog> = {
  'zh-CN': ZH_CN,
  en: EN,
};

export function getMessages(locale: LocaleCode): MessageCatalog {
  return CATALOGS[locale] ?? ZH_CN;
}

export function getCategoryLabel(locale: LocaleCode, category: SegmentCategory): string {
  return getMessages(locale).categories[category]?.name ?? category;
}
