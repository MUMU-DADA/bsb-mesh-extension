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
  reskip: string;
  unskippedNotice: (catName: string) => string;
  skipNow: string;
  unmuteNow: string;
  jumpToPoi: string;
  previewSkip: string;
  previewMute: string;
  previewingNotice: string;
  previewingMuteNotice: string;
  previewVerifiedNotice: string;
  previewGatePending: string;
  previewGateRunning: string;
  previewGateVerified: string;
  previewGateNeedRange: string;
  previewRequiredError: string;
  recategorizeBtn: string;
  applyCategoryBtn: string;
  markingLiveTitle: string;
  finishMarkBtn: string;
  cancelBtn: string;
  editBtn: string;
  quickPoiBtn: string;
  quickFullSponsorBtn: string;
  quickFullAigcBtn: string;
  hiddenCountLabel: (count: number) => string;
  restoreAllBtn: string;
  netDurationSummary: (net: string, saved: string) => string;
  ctrlTooltipMarkStart: string;
  ctrlTooltipMarkEnd: string;
  ctrlTooltipPanel: string;
  ctrlTooltipPoi: string;
  segmentsTab: string;
  submitTab: string;
  noSegmentsFound: string;
  markStart: string;
  markEnd: string;
  frameStepPrevBtn: string;
  frameStepNextBtn: string;
  frameStepTooltip: string;
  frameRateAutoOption: (fps: number, detected: boolean) => string;
  currentFrameLabel: string;
  seekToBoundaryTooltip: string;
  addDraft: string;
  submitAll: string;
  submitting: string;
  submitSuccess: (count: number) => string;
  voteRecorded: string;
  voteUndone: string;
  upvoteActiveTip: string;
  downvoteActiveTip: string;
  whitelistChannelBtn: string;
  whitelistedChannelBtn: string;
  whitelistedBadge: string;
  overlapWarningTitle: string;
  overlapCommunitySource: string;
  overlapDraftSource: string;
  actionTypeLabel: string;
  categoryLabel: string;
  startLabel: string;
  endLabel: string;
  descriptionLabel: string;
  descriptionPlaceholder: string;
  lockedCategoryHint: string;
  lockedCategoryWithReason: (reason: string) => string;
  sourceNodePrefix: string;
  // Popup active video context
  currentVideoTitle: string;
  currentVideoSegments: (count: number) => string;
  openPlayerPanelBtn: string;
  quickMarkBtn: string;
  quickRefreshBtn: string;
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
  showSkipNoticeLabel: string;
  trackSkipViewsLabel: string;
  noticeDurationLabel: string;
  minSkipDurationLabel: string;
  siteTogglesTitle: string;
  whitelistTitle: string;
  whitelistHint: string;
  whitelistEmpty: string;
  keybindsTitle: string;
  keybindRecording: string;
  keybindUnset: string;
  keybindClearBtn: string;
  keybindLabels: {
    skipOrPoi: string;
    undoSkip: string;
    toggleMark: string;
    togglePanel: string;
    stepFrameBack: string;
    stepFrameForward: string;
  };
  resetColorBtn: string;
  addCustomNodePlaceholder: string;
  addNodeBtn: string;
  removeBtn: string;
  keyIdLabel: string;
  masterSeedLabel: string;
  masterSeedHint: string;
  keyIsolationWarning: string;
  suiteLabel: string;
  downloadKeyBtn: string;
  importIdentityFileBtn: string;
  importSeedBtn: string;
  rotateKeyBtn: string;
  rotateKeyConfirm: string;
  identityTransferTitle: string;
  identityTransferDesc: string;
  lazyClaimHint: string;
  claimedRevLabel: (rev: number) => string;
  saveBtn: string;
  savedToast: string;
  usernameLabel: string;
  usernameHint: string;
  setUsernameBtn: string;
  revealBtn: string;
  hideBtn: string;
  copyBtn: string;
  copiedBtn: string;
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
  reskip: '重新跳过',
  unskippedNotice: (cat) => `已撤销跳过「${cat}」`,
  skipNow: '立即跳过',
  unmuteNow: '恢复声音',
  jumpToPoi: '空降高能点',
  previewSkip: '试跳',
  previewMute: '试听静音',
  previewingNotice: '正在试跳预览切点（前 2 秒起播）…',
  previewingMuteNotice: '正在预览静音切入（前 2 秒起播）…',
  previewVerifiedNotice: '✓ 试跳预览已完成，现在可加入待提交列表',
  previewGatePending: '确认前需先完成一次试跳预览（微调时间后需重新预览）',
  previewGateRunning: '正在播放预览，到达切点后自动解锁确认…',
  previewGateVerified: '✓ 已完成切点试跳审核，可加入待提交列表',
  previewGateNeedRange: '请先设置起止时间（长度 ≥ 0.2s）后再试跳预览',
  previewRequiredError: '请先点击「试跳」完成一次切点预览确认，再加入待提交列表',
  recategorizeBtn: '改分类',
  applyCategoryBtn: '投票改分类',
  markingLiveTitle: '打点中',
  finishMarkBtn: '结束打点',
  cancelBtn: '取消',
  editBtn: '编辑',
  quickPoiBtn: '⚡ 当前高能点',
  quickFullSponsorBtn: '🏷️ 全片赞助',
  quickFullAigcBtn: '🤖 全片 AIGC',
  hiddenCountLabel: (n) => `已本地隐藏 ${n} 条点踩片段`,
  restoreAllBtn: '恢复显示',
  netDurationSummary: (net, saved) => `净长 ${net} · 省 ${saved}`,
  ctrlTooltipMarkStart: 'bsb-mesh：开始打点（快捷键 ;）',
  ctrlTooltipMarkEnd: 'bsb-mesh：结束打点并打开提交（快捷键 ;）',
  ctrlTooltipPanel: "bsb-mesh：片段列表与打点提交（快捷键 '）",
  ctrlTooltipPoi: 'bsb-mesh：空降高能点（快捷键 Enter）',
  segmentsTab: '当前片段',
  submitTab: '打点提交',
  noSegmentsFound: '当前视频暂无社区标注片段',
  markStart: '设为起点',
  markEnd: '设为终点',
  frameStepPrevBtn: '◀ -1帧',
  frameStepNextBtn: '+1帧 ▶',
  frameStepTooltip: '按单帧微调并暂停定位画面（输入框内按 ↑/↓ 键也可单帧步进）',
  frameRateAutoOption: (fps, detected) => (detected ? `自动 (${fps} fps)` : `自动 (~${fps} fps)`),
  currentFrameLabel: '当前帧',
  seekToBoundaryTooltip: '暂停并定位画面到此时间点',
  addDraft: '加入待提交列表',
  submitAll: '提交至 Mesh 主网',
  submitting: '本地后量子签名 + PoW 广播中…',
  submitSuccess: (count) => `已原生双签并广播 ${count} 条片段至主网`,
  voteRecorded: '原生签名投票已广播',
  voteUndone: '已广播撤销投票',
  upvoteActiveTip: '已点赞（再次点击可撤销）',
  downvoteActiveTip: '已点踩（再次点击可撤销）',
  whitelistChannelBtn: '加入白名单',
  whitelistedChannelBtn: '已加白名单',
  whitelistedBadge: '白名单免跳过',
  overlapWarningTitle: '检测到与已有区间高度重叠',
  overlapCommunitySource: '社区已有',
  overlapDraftSource: '待提交草稿',
  actionTypeLabel: '动作类型',
  categoryLabel: '分类',
  startLabel: '起点',
  endLabel: '终点',
  descriptionLabel: '备注 / 章节名',
  descriptionPlaceholder: '章节标题或补充说明（可选）',
  lockedCategoryHint: '该分类已被管理员锁定',
  lockedCategoryWithReason: (reason) => `该分类已被管理员锁定：${reason}`,
  sourceNodePrefix: '数据节点',
  currentVideoTitle: '当前播放视频',
  currentVideoSegments: (n) => `${n} 条片段`,
  openPlayerPanelBtn: '片段面板',
  quickMarkBtn: '开始/结束打点',
  quickRefreshBtn: '刷新片段',
  optionsTitle: 'bsb-mesh 扩展设置',
  tabGeneral: '常规与快捷键',
  tabCategories: '分类策略',
  tabMesh: 'Mesh 节点与网络',
  tabIdentity: '身份与备份',
  languageLabel: '界面语言',
  showProgressBarLabel: '在播放器进度条上显示彩色片段',
  showFullLabelsLabel: '在播放器角落显示全视频 / AIGC 标签',
  showPlayerButtonsLabel: '在播放器控制栏注入快捷按钮',
  showSkipNoticeLabel: '自动跳过后弹出提示浮窗（关闭即静默跳过）',
  trackSkipViewsLabel: '跳过片段后匿名上报计数（帮助全网统计节省时长）',
  noticeDurationLabel: '跳过提示浮窗停留时间（秒）',
  minSkipDurationLabel: '自动跳过最小片段时长（秒，0 表示不限）',
  siteTogglesTitle: '站点开关（支持未来扩展新站点）',
  whitelistTitle: 'UP主 / 频道白名单',
  whitelistHint: '白名单中的创作者视频不会自动跳过或自动静音（片段仍显示在进度条上）。可在播放器面板或弹窗一键添加。',
  whitelistEmpty: '暂无白名单创作者',
  keybindsTitle: '快捷键（点击按钮后直接按下目标按键录制，Esc 取消）',
  keybindRecording: '请按下按键…',
  keybindUnset: '未设置',
  keybindClearBtn: '清除',
  keybindLabels: {
    skipOrPoi: '手动跳过 / 空降高能点',
    undoSkip: '撤销刚跳过的片段',
    toggleMark: '开始 / 结束打点',
    togglePanel: '展开 / 收起片段面板',
    stepFrameBack: '视频单帧后退（可选）',
    stepFrameForward: '视频单帧前进（可选）',
  },
  resetColorBtn: '默认色',
  addCustomNodePlaceholder: 'https://your-node.example.com 或 http://127.0.0.1:8080',
  addNodeBtn: '添加节点',
  removeBtn: '移除',
  keyIdLabel: '公开原生身份 key_id（64 位十六进制）',
  masterSeedLabel: '本地主种子 master_seed（私钥永不出浏览器）',
  masterSeedHint:
    '采用主网原生 Suite-1 混合后量子密码（Ed25519 + ML-DSA-44）。所有片段提交、投票与昵称修改均在本地完成 PoW 与双签名，直发 /fed/v1/events。',
  keyIsolationWarning:
    '安全警告：切勿将测试网密钥、节点密钥或创世密钥导入日常扩展；也不要把本扩展的主种子用于其他网络。',
  suiteLabel: '签名套件',
  downloadKeyBtn: '导出当前身份 (.key)',
  importIdentityFileBtn: '导入已有身份 (.key)',
  importSeedBtn: '应用粘贴种子',
  rotateKeyBtn: '生成全新身份',
  rotateKeyConfirm: '生成全新身份将替换当前本地私钥种子。如果尚未导出备份，旧身份将无法找回。确认继续？',
  identityTransferTitle: '身份迁移与备份',
  identityTransferDesc:
    '导出标准 64 位主种子 .key 文件以便在其他浏览器或设备恢复同一身份；也可直接导入已有的 .key 身份文件（兼容 bsb-mesh keygen 导出的 Suite-1 密钥）。',
  lazyClaimHint: '尚未向主网声明昵称：首次提交片段或投票时将自动声明默认名，也可在下方随时手动广播。',
  claimedRevLabel: (rev) => `已签名广播至主网（rev ${rev}）`,
  revealBtn: '显示',
  hideBtn: '隐藏',
  copyBtn: '复制',
  copiedBtn: '已复制',
  saveBtn: '保存',
  savedToast: '已保存',
  usernameLabel: '自签名公开昵称（SignedDisplayProfile）',
  usernameHint: '由本机混合密钥自签名并经 /fed/v1/profiles 全网联邦同步。',
  setUsernameBtn: '签名并广播昵称',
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
  reskip: 'Reskip',
  unskippedNotice: (cat) => `Unskipped "${cat}"`,
  skipNow: 'Skip',
  unmuteNow: 'Unmute',
  jumpToPoi: 'Highlight',
  previewSkip: 'Preview',
  previewMute: 'Preview Mute',
  previewingNotice: 'Previewing cut transition (-2s lead-in)…',
  previewingMuteNotice: 'Previewing mute transition (-2s lead-in)…',
  previewVerifiedNotice: '✓ Preview verified — ready to add to queue',
  previewGatePending: 'Run a transition preview before confirming (editing resets check)',
  previewGateRunning: 'Previewing — unlocks automatically once cut triggers…',
  previewGateVerified: '✓ Transition preview verified — ready to queue',
  previewGateNeedRange: 'Set a valid start/end range (>= 0.2s) to preview',
  previewRequiredError: 'Please run and complete a transition preview before adding to queue',
  recategorizeBtn: 'Category',
  applyCategoryBtn: 'Vote Category',
  markingLiveTitle: 'Marking',
  finishMarkBtn: 'Finish',
  cancelBtn: 'Cancel',
  editBtn: 'Edit',
  quickPoiBtn: '⚡ Mark Highlight',
  quickFullSponsorBtn: '🏷️ Full Sponsor',
  quickFullAigcBtn: '🤖 Full AIGC',
  hiddenCountLabel: (n) => `${n} downvoted segment(s) hidden locally`,
  restoreAllBtn: 'Restore',
  netDurationSummary: (net, saved) => `Net ${net} · saves ${saved}`,
  ctrlTooltipMarkStart: 'bsb-mesh: Start segment mark (;)',
  ctrlTooltipMarkEnd: 'bsb-mesh: Finish segment mark (;)',
  ctrlTooltipPanel: "bsb-mesh: Segments & Submit (')",
  ctrlTooltipPoi: 'bsb-mesh: Jump to Highlight (Enter)',
  segmentsTab: 'Segments',
  submitTab: 'Submit',
  noSegmentsFound: 'No community segments for this video yet',
  markStart: 'Set Start',
  markEnd: 'Set End',
  frameStepPrevBtn: '◀ -1f',
  frameStepNextBtn: '+1f ▶',
  frameStepTooltip: 'Step by 1 frame and seek video (↑/↓ keys also step inside inputs)',
  frameRateAutoOption: (fps, detected) => (detected ? `Auto (${fps} fps)` : `Auto (~${fps} fps)`),
  currentFrameLabel: 'Now',
  seekToBoundaryTooltip: 'Pause and seek video to this timestamp',
  addDraft: 'Add to Queue',
  submitAll: 'Submit to bsb-mesh',
  submitting: 'Local PQ signing + PoW broadcast…',
  submitSuccess: (count) => `Signed & broadcast ${count} native segment(s)`,
  voteRecorded: 'Native signed vote broadcast',
  voteUndone: 'Vote undo broadcast',
  upvoteActiveTip: 'Upvoted (click again to undo)',
  downvoteActiveTip: 'Downvoted (click again to undo)',
  whitelistChannelBtn: 'Whitelist',
  whitelistedChannelBtn: 'Whitelisted',
  whitelistedBadge: 'Whitelisted',
  overlapWarningTitle: 'Overlaps existing segment',
  overlapCommunitySource: 'Community',
  overlapDraftSource: 'Queued draft',
  actionTypeLabel: 'Action',
  categoryLabel: 'Category',
  startLabel: 'Start',
  endLabel: 'End',
  descriptionLabel: 'Note / Chapter Title',
  descriptionPlaceholder: 'Optional chapter title or description',
  lockedCategoryHint: 'This category is locked by moderators',
  lockedCategoryWithReason: (reason) => `Locked by moderators: ${reason}`,
  sourceNodePrefix: 'Node',
  currentVideoTitle: 'Current Video',
  currentVideoSegments: (n) => `${n} segment(s)`,
  openPlayerPanelBtn: 'Panel',
  quickMarkBtn: 'Mark',
  quickRefreshBtn: 'Refresh',
  optionsTitle: 'bsb-mesh Extension Settings',
  tabGeneral: 'General & Keys',
  tabCategories: 'Categories',
  tabMesh: 'Mesh & Nodes',
  tabIdentity: 'Identity & Backup',
  languageLabel: 'Interface Language',
  showProgressBarLabel: 'Show colored segments on player progress bar',
  showFullLabelsLabel: 'Show full-video / AIGC badges on player',
  showPlayerButtonsLabel: 'Inject quick controls into video player bar',
  showSkipNoticeLabel: 'Show toast notification after auto-skip (off = silent skip)',
  trackSkipViewsLabel: 'Anonymously report skip counts to network stats',
  noticeDurationLabel: 'Skip toast duration (seconds)',
  minSkipDurationLabel: 'Minimum segment duration to auto-skip (seconds, 0 = all)',
  siteTogglesTitle: 'Site Adapters (extensible for future sites)',
  whitelistTitle: 'Creator / Channel Whitelist',
  whitelistHint: 'Whitelisted creators will not be auto-skipped or auto-muted (segments remain visible on the progress bar).',
  whitelistEmpty: 'No whitelisted creators yet',
  keybindsTitle: 'Keyboard Shortcuts (click a button and press any key to record, Esc cancels)',
  keybindRecording: 'Press a key…',
  keybindUnset: 'Unset',
  keybindClearBtn: 'Clear',
  keybindLabels: {
    skipOrPoi: 'Manual Skip / Highlight (POI)',
    undoSkip: 'Undo Skip',
    toggleMark: 'Start / End Mark',
    togglePanel: 'Toggle Segment Panel',
    stepFrameBack: 'Step Back 1 Frame (Optional)',
    stepFrameForward: 'Step Forward 1 Frame (Optional)',
  },
  resetColorBtn: 'Reset',
  addCustomNodePlaceholder: 'https://your-node.example.com or http://127.0.0.1:8080',
  addNodeBtn: 'Add Node',
  removeBtn: 'Remove',
  keyIdLabel: 'Public Native Identity key_id (64-hex)',
  masterSeedLabel: 'Local Master Seed (private key never leaves browser)',
  masterSeedHint:
    'Uses bsb-mesh native Suite-1 post-quantum hybrid cryptography (Ed25519 + ML-DSA-44). All submissions, votes, and display names are mined and signed locally for /fed/v1/events.',
  keyIsolationWarning:
    'Security notice: never reuse testnet, node, bridge, or genesis keys inside this browser extension.',
  suiteLabel: 'Signature Suite',
  downloadKeyBtn: 'Export Identity (.key)',
  importIdentityFileBtn: 'Import Existing Identity (.key)',
  importSeedBtn: 'Apply Pasted Seed',
  rotateKeyBtn: 'Generate New Identity',
  rotateKeyConfirm:
    'Generating a new identity replaces your local master seed. Export a .key backup first or your current identity cannot be recovered. Continue?',
  identityTransferTitle: 'Identity Backup & Migration',
  identityTransferDesc:
    'Export your standard 64-hex .key file to restore this identity on another browser or device, or import an existing Suite-1 .key file.',
  lazyClaimHint:
    'Not yet claimed on-chain: your concise default name will be automatically signed & broadcast on your first submission or vote, or broadcast manually below.',
  claimedRevLabel: (rev) => `Broadcast on-chain (rev ${rev})`,
  revealBtn: 'Reveal',
  hideBtn: 'Hide',
  copyBtn: 'Copy',
  copiedBtn: 'Copied',
  saveBtn: 'Save',
  savedToast: 'Saved',
  usernameLabel: 'Self-Signed Display Name (SignedDisplayProfile)',
  usernameHint: 'Signed locally by your hybrid key and synced via /fed/v1/profiles.',
  setUsernameBtn: 'Sign & Broadcast Name',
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
