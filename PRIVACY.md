# Privacy Policy — BSB-Mesh Browser Extension

- **Live Web Page**: https://mumu-dada.github.io/bsb-mesh-extension/privacy.html
- **Source Code**: https://github.com/MUMU-DADA/bsb-mesh-extension
- **Contact**: dev@mumudada.xyz

---

## English

### 1. Overview
**BSB-Mesh** is a free, open-source (BSD 3-Clause), decentralized browser extension that helps users skip and crowd-source video segments (such as sponsors, intros, outros, and interaction reminders) on supported video sites including Bilibili and YouTube.

We design BSB-Mesh around **data minimization and local-first cryptography**. We do not run advertising, analytics, cross-site trackers, or commercial data brokers, and we never sell or rent user data.

### 2. Data Handled by the Extension
To deliver its core single purpose, BSB-Mesh handles only the minimum technical data required:

1. **Video Identifiers (Privacy-Preserving Prefix Queries)**
   - When you open a video page on a supported site (`bilibili.com`, `youtube.com`, `youtube-nocookie.com`), the extension reads the video identifier locally in your browser, computes its SHA-256 hash locally, and sends **only a short hash prefix** (e.g., 4–5 hex characters) over HTTPS to your configured `bsb-mesh` node(s) to fetch public segment timestamps.
   - The full video ID is matched locally in your browser.
   - For multi-part Bilibili videos, the extension may query Bilibili's public `api.bilibili.com/x/player/pagelist` endpoint solely to resolve the local part `cid`.

2. **Anonymous Skip Reports (Optional)**
   - When a segment is skipped, the extension may send an anonymous skip counter ping containing only the segment UUID so community statistics can measure time saved. No personal identity, browsing history, or cookies are attached.

3. **Voluntary User Contributions (Segments, Votes, Public Profiles)**
   - If you choose to submit a segment, vote on a segment, set a public display name, bio, or pixel avatar, the extension signs the payload locally using your **Suite-1 (`Ed25519 + ML-DSA-44`) cryptographic keypair** and transmits only the signed public record (public key ID, video ID, segment timestamps/category, signature, and proof-of-work nonce) over HTTPS to the decentralized `bsb-mesh` network.
   - Submitted records become part of the public, replicated `bsb-mesh` ledger so all users and nodes can verify them.

4. **Local Browser Storage (`chrome.storage`)**
   - Stored **strictly locally** on your device: your playback/skip preferences, channel whitelist, segment drafts, custom node list, and your locally generated 32-byte private signing seed.
   - **Your private signing key never leaves your browser** unless you explicitly export it yourself.

### 3. Permissions Used
- **`storage`**: Persist preferences, whitelist, drafts, node discovery cache, and local signing key on your device.
- **`alarms`**: Periodically refresh decentralized node health and service discovery lists in the background.
- **Host access (`*://*.bilibili.com/*`, `*://*.youtube.com/*`, `*://*.youtube-nocookie.com/*`)**: Render the segment progress bar overlay, perform frame-accurate skipping/muting, and provide segment submission/voting controls on video players.

### 4. Data Sharing, Sale & Chrome Web Store Limited Use
- BSB-Mesh does **not** sell, transfer, or monetize user data to third parties.
- BSB-Mesh does **not** use or transfer user data for advertising, profiling, creditworthiness, or lending purposes.
- Network requests are sent only to the decentralized `bsb-mesh` node(s) you use (defaulting to the official public `bsb-mesh-mainnet` nodes or any custom node you configure) and the supported video site itself.
- The use of information received from browser APIs adheres to the **Chrome Web Store User Data Policy**, including the **Limited Use** requirements.

### 5. User Control & Data Deletion
- You can inspect, export, reset, or delete your local key and all local extension data at any time from the extension Options page or by uninstalling the extension.
- You can configure your own self-hosted `bsb-mesh` node at any time.
- Publicly signed contributions replicated across the decentralized network can be voted down or deactivated according to the open `bsb-mesh` protocol.

### 6. Contact
If you have any questions about this privacy policy, please contact **dev@mumudada.xyz** or open an issue at https://github.com/MUMU-DADA/bsb-mesh-extension/issues.

---

## 中文隐私政策

### 1. 概述
**BSB-Mesh** 是一款免费、开源（BSD 3-Clause 协议）的去中心化浏览器扩展，用于在 Bilibili、YouTube 等支持的视频网站上自动跳过与众包标记视频片段（恰饭赞助、片头、片尾、互动提醒等）。

本扩展遵循**数据最小化与本地优先加密**原则：无广告、无第三方统计追踪、绝不出售或出租任何用户数据。

### 2. 扩展处理的数据范围
为实现核心单一功能，BSB-Mesh 仅处理以下必要技术数据：

1. **视频标识（隐私保护哈希前缀查询）**：在支持的视频页（`bilibili.com`、`youtube.com`、`youtube-nocookie.com`）本地读取视频 ID 并计算 SHA-256 哈希，仅通过 HTTPS 向所选 `bsb-mesh` 节点发送**短哈希前缀**（4–5 位十六进制）拉取公开片段列表，完整视频 ID 在浏览器本地匹配；B 站多 P 视频可能查询公开的 `api.bilibili.com/x/player/pagelist` 以解析当前分 P 的 `cid`。
2. **匿名跳过统计（可选）**：触发跳过时仅上报片段 UUID 用于社区省时统计，不附带个人身份或浏览历史。
3. **用户主动提交的公开贡献**：仅当您主动投稿片段、投票或设置公开昵称/简介/头像时，扩展会在本地使用抗量子密钥对（`Ed25519 + ML-DSA-44`）签名，并通过 HTTPS 将公开签名记录发送至去中心化 `bsb-mesh` 网络。
4. **本地存储（`chrome.storage`）**：跳过偏好、白名单、投稿草稿、节点列表与本地生成的私钥种子**仅保存在您的设备本地**；除非您主动导出备份，私钥绝不会离开浏览器。

### 3. 权限用途说明
- **`storage`**：本地保存偏好设置、白名单、草稿、节点缓存与本地签名密钥。
- **`alarms`**：后台定时刷新去中心化节点健康状态与服务发现列表。
- **站点脚本匹配（`bilibili.com`、`youtube.com`、`youtube-nocookie.com`）**：在播放器上绘制空降进度条、执行精准跳过/静音并提供标注与投票控件。

### 4. 数据共享与合规声明
- 不向任何第三方出售、共享或用于广告投放、画像分析或信用评估。
- 所有数据使用均严格遵守 **Chrome Web Store 用户数据政策（含 Limited Use 限制使用条款）**。

### 5. 用户控制与联系我们
- 您可随时在扩展设置页导出、重置或清除全部本地数据，或指向自建节点。
- 隐私相关咨询请联系 **dev@mumudada.xyz** 或前往 GitHub 仓库提交 Issue。
