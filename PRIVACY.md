# Privacy Policy — BSB-Mesh Browser Extension

- **Live Web Page**: https://mumu-dada.github.io/bsb-mesh-extension/privacy.html
- **Source Code**: https://github.com/MUMU-DADA/bsb-mesh-extension
- **Contact**: dev@mumudada.xyz
- **Last updated**: 2026-12-23

---

## English

> BSB-Mesh is a free, open-source browser extension that skips and crowd-sources video segments. It has no accounts, no ads and no analytics. Your signing key is created in your browser and stays there. This page lists every request the extension makes, what is in it, and who receives it.

### 1. What the extension sends, and when

- **Looking up a video (automatic).** On a video page of a supported site (`bilibili.com`, `youtube.com`, `youtube-nocookie.com`) the extension computes the SHA-256 hash of the video ID in your browser and sends only its first characters (4 on Bilibili, 5 on YouTube) and the name of the site to a node. The node answers with all videos that share these characters; the extension picks yours locally. This is done twice per video: for segments and for locked categories. The node does not learn which video you watch. The lookups are spread over the nodes in use: each group of videos is asked for at one of them (at the next one if it does not answer).
- **Marks on covers in lists (automatic; can be switched off in Options).** On pages of a supported site that list videos (home page, search results, recommendations) the extension looks up the videos whose covers, or whose lines in a text-only list, are on your screen, to mark those that carry a label for the whole video (for example “sponsored”). It asks in the same way: only the first characters of the hash and the name of the site are sent, one request for each video shown, and the node answers for all videos that share these characters. A node sees which groups were asked for, not which video of a group is on your screen. Switch it off under Options → General → *Mark whole-video labels on covers*.
- **Reasons for locked categories (only when you open the panel).** If a video has categories that moderators locked and you open the extension's panel on it, the extension asks a node for the reasons. This one request contains the video ID itself.
- **Skip counts (can be switched off in Options; in Firefox not sent until you agree).** When a segment is skipped, the extension sends the ID of that segment, so that the network can count the time saved. A segment belongs to one video, so the node receiving it can tell which video it was. Nothing else is attached: no key, no account, no cookie.
- **Your contributions (only when you act).** When you submit a segment, vote, or set a display name, an introduction or a picture, the extension signs a record with your key and sends it to a node: your public key ID, the video ID, the times and category, your vote, name, introduction or picture, a signature and a proof of work. These records are public. Every node of the network copies them, and they cannot be erased afterwards; other users can vote a segment down so that it is no longer shown. The picture is a drawing of 32×32 pixels made in the extension; an image you turn into one never leaves your browser, only the finished drawing does. A newer name, introduction or picture replaces what is shown, and each can be emptied. Retiring an identity (Options → Identity) publishes one more record of this kind to the network in use, saying that the key is no longer in use; it is public like the others. Your identities are the same in every bsb-mesh network you use (see “Who receives it”): the first time an identity submits or votes in another network, its name, introduction and picture are published there too, and one changed while another network was in use follows at its next contribution there.
- **Your own statistics.** When you open the identity page in Options, once after your first contribution, when you change your name, and when you import a key, the extension sends your public key ID to a node to read the public numbers, name, introduction and picture the network shows for it, and whether it was retired. If you have contributed, it also does so when you open its popup, which shows these numbers: only when the last answer is more than an hour old or you have submitted a segment since, or when you press the refresh button there. For somebody who only watches, opening the popup sends nothing of the kind.
- **The list of nodes.** When the extension is installed, and after that at most every six hours while you are watching videos or looking at lists of videos on a supported site, it asks one node for the current list of node addresses. Right before a contribution, and when you check or compare the nodes in Options, it also asks the nodes it uses about themselves. While you watch videos, a node that had failed or was very slow is asked again now and then, about itself and for the group of the video you just opened, so that it can be used again. The extension has no timer: when you are neither on a page of a supported site that plays or lists videos nor looking at its own pages, it sends nothing.
- **Announcements of the network.** Together with the list of nodes, and when you open the extension's popup or Options while the last answer is older than half an hour, the extension asks one node for the announcements of the network's anchor nodes (maintenance, important notices). The request says nothing about you. Only nodes that the anchor nodes vouch for, or that you added yourself, are asked. Which announcements you closed is remembered on your device only.
- **Looking for a newer version (only where you update the extension yourself).** A copy unpacked from the package on GitHub, and the userscript, look for a newer version once a day at most, while you watch videos or open the extension's own pages. They fetch one small file with the number of the newest version from the project's download mirror (`dl.mumudada.xyz`), or from the project's site on GitHub Pages if the mirror does not answer. The request is the same for everybody: no cookies, no mark of the extension, nothing about you. It can be switched off in Options → About. Copies from a store do not look; in Firefox it only happens when you press the button there.
- **A mark of the extension.** Every request to a node says that it comes from this extension, in which version, where the copy came from (a store, the package from GitHub, or a test build), in which browser family and on which operating system (for example `bsb-mesh-extension 0.7.0, cws, chrome, windows`). Everybody with the same version from the same source on the same platform sends the same mark; it does not identify you or your installation. In Firefox it is only added if you agreed to technical data (see “In Firefox”).
- **Bilibili's own API.** For Bilibili videos with several parts the extension may ask Bilibili (`api.bilibili.com/x/player/pagelist`) for the list of parts, from the video page and without cookies. On the pages of series (`/bangumi/play/…`) it asks Bilibili (`api.bilibili.com/pgc/view/web/season`) for the list of episodes in the same way, to learn which video an episode is.
- Requests to nodes carry no cookies and no referring page.
- **In Firefox.** When you install the add-on, and later in Options → Privacy, Firefox asks whether it may send *technical and interaction data*. Only with your agreement does the extension add its mark to requests and report skips. Firefox also gives every installation an address of its own (`moz-extension://…`) and attaches it to requests an add-on sends to sites it holds no permission for; a node could tell your installation apart by it. In Firefox the extension therefore uses a node only when it holds the permission for that node's site: for the project's nodes from the start, for a node you add and for community nodes after Firefox asked you. With the permission, lookups do not carry that address. Contributions you sign (segments, votes, your name, introduction and picture) still do: the node that receives them can see that they came from the same installation, also after you switched to another identity.

### 2. Who receives it

- **Nodes of the bsb-mesh network.** By default the extension only contacts addresses that the network's anchor nodes vouch for; today these are the nodes operated by the project. Community nodes are run by volunteers on their own. The extension lists them but does not contact them unless you switch on **Also use community nodes** in Options, or add or pin a node yourself.
- **Nodes of another bsb-mesh network (only if you join one).** Anybody can run a bsb-mesh network of their own. To join one (Options → Network) you give the address of one of its nodes; the extension first asks that node which network it belongs to and shows you the answer. Once you confirm, everything described above goes to the nodes of that network instead, until you switch back to the main network. Such networks and their nodes are run by others: we cannot verify what they do with the requests they receive.
- **What a node sees.** Like every web server, a node sees the IP address a request comes from and your browser's `User-Agent`. The published node software does not write IP addresses, video IDs, hash prefixes or key IDs to its logs or its database. It keeps IP addresses in memory for a short time to limit request rates and to count a skip only once. Its log of unusual events (slow requests, errors, rate limits) holds the kind of request and a shortened `User-Agent`. We cannot verify what the operator of a community node does with the requests it receives.
- **Cloudflare.** The project's own nodes are reached through Cloudflare, which delivers and protects them and processes requests under its own privacy policy.
- **The download mirror and GitHub Pages.** When a newer version is looked for, the project's mirror (delivered by Cloudflare) or GitHub Pages sees the IP address the request comes from and your browser's `User-Agent`, as every web server does.
- **The video site.** Bilibili, for the lists of parts and episodes described above.

### 3. What is stored on your device

- In the browser's extension storage, on this device only and not synchronized: your settings, the channel whitelist, unsent drafts, the votes you cast (to show them to you), your local skip counters, the list of nodes, the networks you joined (with what you chose about their nodes, which of your names, introductions and pictures each of them was given, and the public numbers each of them last showed for you), the announcements last received and which of them you closed, the newest version last found, and your identities (up to 12): for each one the name, introduction and picture you published and the 32-byte seed of its signing key (in Firefox, and in Chrome and Edge before version 140, the identities are kept in a database of the extension instead).
- The seeds are kept apart from the settings and are not included when you export them. Scripts the extension runs inside video pages cannot read them. A seed is never sent anywhere; it leaves your browser only if you download or copy it yourself. An identity you retired stays in the list with its seed until you remove it.

### 4. Permissions

- `storage`: to keep the data listed in section 3 on your device.
- Access to `*://*.bilibili.com/*`, `*://*.youtube.com/*`, `*://*.youtube-nocookie.com/*`: to read the video ID and playback time on the page, draw the segment marks, skip or mute, and show the controls for submitting and voting.
- In Firefox also: access to `https://*.mumudada.xyz/*`, the project's nodes, for the reason given under “In Firefox”; access to the site of any other node only after Firefox asked you; and the data consents `browsingActivity` and `websiteContent` (looking videos up and submitting them), with `technicalAndInteraction` optional.

### 5. Sharing, sale and Chrome Web Store Limited Use

- We do not sell, rent or transfer user data to third parties, and we do not use it for advertising, profiling, creditworthiness or lending.
- The use of information received from browser APIs adheres to the **Chrome Web Store User Data Policy**, including the **Limited Use** requirements.

### 6. Your choices

- Switch off **Report skips** in Options → Privacy. In Firefox, give or take back the consent for technical data there or in the add-on manager.
- Switch off **Tell me when there is a newer version** in Options → About (shown where you update the extension yourself).
- Decide which nodes are used in Options → Nodes: use only one node, add your own, or allow community nodes.
- Keep several identities in Options → Identity: make a new one or import a key, switch between them, and download the key of any of them at any time. Removing an identity from the list discards its key from this browser; without a downloaded key it cannot be used again.
- Retire an identity there: the statement goes to the network in use, whose nodes from then on take no new segments or votes from it and no longer show its name, introduction and picture, while the segments it submitted stay; in the network where you retired it, this browser does not use the identity again. Other networks you joined are not told, and there it can still be used. The extension offers no way to undo this.
- Reset your settings (your identities are kept), or uninstall the extension, which removes everything it stored on your device.
- Contributions you published stay part of the public record of the network.

### 7. The userscript

bsb-mesh also comes as a userscript, for Safari with the script manager Userscripts. This policy holds for it too, with these differences:

- It has no identity: it does not submit, vote or publish a name, and it asks for no numbers about you. What this policy says about contributions and identities does not concern it.
- Its requests are made from the video page. A node can therefore see from which site they come (for example `https://www.bilibili.com`), but not the address of the page. No cookies are sent.
- The mark on its requests says `userscript` and names the script manager (for example `userscripts`), besides the version, the browser family and the operating system.
- Your settings, the local skip counters, the list of nodes and the announcements are kept by the script manager, under its own rules. Other scripts of the same manager may be able to read them; there is no key among them.
- Its settings page is a page of this site (`settings.html`, served by GitHub Pages like this one). The page is empty and the script draws the settings into it: nothing you set there is sent to the site.
- Besides the script itself (see section 1), your script manager may look for newer versions, by its own rules. It asks `dl.mumudada.xyz` for them.

### 8. Contact

- Questions about this policy: **dev@mumudada.xyz**, or an issue at https://github.com/MUMU-DADA/bsb-mesh-extension/issues. Changes to this policy are published on this page.

---

## 中文

> BSB-Mesh 是一款免费、开源的浏览器扩展，用来跳过并共同标注视频片段。它没有账号，没有广告，也没有统计埋点。签名密钥在您的浏览器里生成，并一直留在那里。本页列出扩展发出的每一种请求、里面有什么、谁会收到。

### 1. 扩展会发送什么，在什么时候

- **查询视频（自动）。** 在支持的视频网站（`bilibili.com`、`youtube.com`、`youtube-nocookie.com`）的视频页上，扩展在浏览器里计算视频号的 SHA-256 哈希，只把哈希的开头几位（B 站 4 位，YouTube 5 位）和站点名称发给节点。节点返回所有开头相同的视频，扩展在本地挑出您正在看的那一个。每个视频查询两次：片段和被锁定的分类。节点不知道您看的是哪个视频。查询分散在所用的各个节点上：每一组视频只向其中一个节点查询（它没有回应时才问下一个）。
- **列表封面上的标记（自动；可在设置里关闭）。** 在支持的网站上列出视频的页面（首页、搜索结果、推荐列表），扩展会查询屏幕上看得到的封面（或没有封面的列表里看得到的条目）所对应的视频，给带有整片标签（例如“赞助广告”）的视频做标记。查询方式相同：只发送哈希的开头几位和站点名称，每个显示出来的视频一次请求，节点返回所有开头相同的视频。节点看到的是查询了哪几组，不知道屏幕上是每组里的哪一个视频。可以在“设置 → 常规 → 在视频封面上标出整片标签”里关闭。
- **分类被锁定的原因（仅在您打开面板时）。** 如果一个视频有被管理员锁定的分类，而您在它上面打开了扩展的面板，扩展会向节点询问原因。只有这一个请求包含完整的视频号。
- **跳过计数（可在设置里关闭；火狐里在您同意之前不发送）。** 跳过一个片段时，扩展会发送这个片段的编号，用于统计全网节省的时间。一个片段只属于一个视频，所以收到它的节点能知道是哪个视频。除此之外不附带任何东西：没有密钥、账号或 Cookie。
- **您的贡献（仅在您操作时）。** 投稿片段、投票，或者设置昵称、个性签名、头像时，扩展用您的密钥对一条记录签名并发给节点：您的公钥 ID、视频号、时间和分类、您的投票、昵称、个性签名或头像，以及签名和工作量证明。这些记录是公开的，网络里的每个节点都会保存一份，事后无法删除；其他用户可以把片段踩下去，使它不再显示。头像是在扩展里画的一幅 32×32 像素画；用图片生成头像时，图片本身不会离开您的浏览器，发出去的只有画好的像素画。新的昵称、个性签名或头像会替换原来显示的内容，也都可以清空。停用身份（设置 → 身份）也会向正在使用的网络发布一条这样的记录，说明这把密钥不再使用；它和其他记录一样是公开的。您的身份在您使用的每个 bsb-mesh 网络里都通用（见“谁会收到”）：一个身份第一次在另一个网络里投稿或投票时，它的昵称、个性签名和头像也会发布到那个网络；在别的网络里改过的，会在下次在那里贡献时跟过去。
- **您自己的统计。** 打开设置里的身份页时、第一次贡献之后、修改昵称时，以及导入密钥时，扩展会把您的公钥 ID 发给节点，读取网络上公开显示的数字、昵称、个性签名和头像，以及它是否已经停用。如果您贡献过，打开扩展的弹窗时也会这样做，因为弹窗里会显示这些数字：只在上一次的结果已经超过一小时、或者您之后又投稿过片段时，以及您点了弹窗里的刷新按钮时。只看视频、没有贡献过的人，打开弹窗不会因此发送任何内容。
- **节点列表。** 安装时，以及之后在您观看支持的网站的视频或浏览其视频列表时最多每六小时一次，扩展向一个节点询问当前的节点地址列表。在您贡献之前，以及您在设置里重新检查或核对节点时，它还会向所用的节点询问它们自身的状态。您看视频时，之前出过错或特别慢的节点会隔一段时间再被询问一次（它自身的状态，以及您刚打开的视频所在的那一组），这样它恢复之后就能重新使用。扩展没有定时器：您既没有打开支持的网站上播放或列出视频的页面、也没有打开扩展自己的页面时，它什么都不发送。
- **网络公告。** 询问节点列表时，以及您打开扩展的弹窗或设置页而上一次的结果已经超过半小时时，扩展会向一个节点询问网络锚点节点发布的公告（维护通知、重要通知）。这个请求不包含任何关于您的信息。只会询问锚点节点担保的节点，或者您自己添加的节点。您关掉了哪些公告，只记在您的设备上。
- **查找新版本（仅限需要您自己更新的安装方式）。** 用 GitHub 上的安装包解压安装的扩展，以及油猴脚本版，会在您观看视频或打开扩展自己的页面时顺带查找新版本，一天最多一次。它们从项目的下载加速站（`dl.mumudada.xyz`）取一个写有最新版本号的小文件，加速站没有回应时改从项目在 GitHub Pages 上的网站取。所有人的请求完全相同：不带 Cookie，不带扩展的标识，不包含任何关于您的信息。可以在“设置 → 关于”里关闭。从商店安装的扩展不会查找；在火狐里，只有您在那里点了按钮才会查找。
- **扩展的标识。** 发给节点的每个请求都会说明它来自本扩展、扩展的版本、这份扩展的来源（商店、GitHub 上的安装包，或测试版）、浏览器类别和操作系统（例如 `bsb-mesh-extension 0.7.0, cws, chrome, windows`）。同一版本、同一来源、同一平台的所有人发送的标识完全相同，它不能用来识别您或您的这次安装。在火狐里，只有您同意发送技术信息后才会带上（见“在火狐里”）。
- **B 站自己的接口。** 对于多 P 的 B 站视频，扩展可能在视频页内、不带 Cookie 地向 B 站（`api.bilibili.com/x/player/pagelist`）查询分 P 列表。在番剧页面（`/bangumi/play/…`）上，它以同样的方式向 B 站（`api.bilibili.com/pgc/view/web/season`）查询剧集列表，用来确定这一集是哪个视频。
- 发给节点的请求不带 Cookie，也不带来源页面地址。
- **在火狐里。** 安装扩展时，以及之后在“设置 → 隐私”里，火狐会问您是否允许发送*技术和交互数据*。只有您同意，扩展才会在请求里带上自己的标识、才会上报跳过。另外，火狐给每一次安装一个独有的地址（`moz-extension://…`），并把它附在扩展发往未授权网站的请求上，节点可以靠它认出您的这次安装。所以在火狐里，只有已经拿到某个节点所在网站的访问许可，扩展才使用这个节点：项目自己的节点安装时就有许可；您自己添加的节点和社区节点，火狐会先问您。有了许可，查询请求就不带这个地址。您签名的贡献（片段、投票、昵称、个性签名、头像）仍然会带：收到它们的节点能看出它们来自同一次安装，切换到另一个身份之后也一样。

### 2. 谁会收到

- **bsb-mesh 网络的节点。** 默认情况下，扩展只连接网络的锚点节点担保的地址，目前就是项目自己运行的节点。社区节点由志愿者各自运行。扩展会把它们列出来，但不会连接，除非您在设置里打开**也使用社区节点**，或者自己添加、固定了某个节点。
- **其他 bsb-mesh 网络的节点（仅在您接入时）。** 任何人都可以搭建自己的 bsb-mesh 网络。要接入一个（设置 → 网络），您填写它的一个节点的地址；扩展先问这个节点它属于哪个网络，把结果给您看。您确认之后，上面说的所有请求都改发给那个网络的节点，直到您切回主网。这些网络和节点由别人运行，我们无法核实他们如何处理收到的请求。
- **节点能看到什么。** 和所有网站服务器一样，节点能看到请求来自哪个 IP 地址，以及浏览器的 `User-Agent`。公开发布的节点程序不会把 IP 地址、视频号、哈希前缀或密钥 ID 写进日志或数据库；IP 地址只在内存里短时间保留，用于限制请求频率和避免重复计数。它的异常事件日志（慢请求、出错、限流）只记录请求的种类和截短的 `User-Agent`。社区节点的运营者如何处理收到的请求，我们无法核实。
- **Cloudflare。** 项目自己的节点通过 Cloudflare 提供访问和防护，Cloudflare 按它自己的隐私政策处理请求。
- **下载加速站和 GitHub Pages。** 查找新版本时，项目的加速站（通过 Cloudflare 提供）或 GitHub Pages 能看到请求来自哪个 IP 地址，以及浏览器的 `User-Agent`，和所有网站服务器一样。
- **视频网站。** B 站，用于上面说的分 P 列表和剧集列表。

### 3. 保存在您设备上的内容

- 保存在浏览器的扩展存储里，只在这台设备上，不同步：您的设置、UP 主白名单、未提交的草稿、您投过的票（用来显示给您看）、本地的跳过计数、节点列表、您接入的网络（以及您对各个网络的节点做的选择、各个网络收到过您哪些昵称、个性签名和头像、上次显示的您的公开数字）、最近一次收到的公告和您关掉了哪些公告、最近一次查到的最新版本，以及您的身份（最多 12 个）：每个身份发布的昵称、个性签名和头像，和它的签名密钥的 32 字节种子（在火狐里，以及 140 版之前的 Chrome 和 Edge 里，身份存放在扩展自己的数据库中）。
- 种子和设置分开存放，导出设置时不会带上。扩展在视频页里运行的脚本读不到它们。种子不会被发送到任何地方，只有您自己下载或复制时才会离开浏览器。已经停用的身份连同种子仍留在列表里，直到您把它移除。

### 4. 权限

- `storage`：把第 3 节列出的内容保存在您的设备上。
- 访问 `*://*.bilibili.com/*`、`*://*.youtube.com/*`、`*://*.youtube-nocookie.com/*`：读取页面上的视频号和播放时间，绘制片段标记，执行跳过或静音，显示投稿和投票的控件。
- 在火狐里还有：访问 `https://*.mumudada.xyz/*`（项目自己的节点），原因见“在火狐里”；访问其他节点所在的网站要先经您同意；数据许可为 `browsingActivity` 和 `websiteContent`（查询和投稿视频），`technicalAndInteraction` 为可选。

### 5. 共享、出售与 Chrome Web Store 限制使用

- 我们不向第三方出售、出租或转让用户数据，也不把它用于广告、画像、信用评估或放贷。
- 对浏览器接口所提供信息的使用遵守 **Chrome Web Store 用户数据政策**，包括其中的**限制使用（Limited Use）**要求。

### 6. 您可以选择

- 在“设置 → 隐私”里关闭**上报跳过次数**。在火狐里，也可以在那里或在附加组件管理器里给出或收回发送技术信息的许可。
- 在“设置 → 关于”里关闭**有新版本时告诉我**（只在需要您自己更新的安装方式里出现）。
- 在“设置 → 节点”里决定使用哪些节点：只用一个节点、添加自己的节点，或允许使用社区节点。
- 在“设置 → 身份”里保留多个身份：新建或导入，在它们之间切换，随时下载其中任何一个的密钥。把一个身份从列表里移除，它的密钥就从这个浏览器里丢弃，没有下载过密钥就再也用不了。
- 也可以在那里停用一个身份：停用声明发给正在使用的网络，之后这个网络的节点不再接受它的新投稿和新投票，也不再显示它的昵称、个性签名和头像，它已经提交的片段会保留；这个浏览器在这个网络里也不会再使用它。您接入的其他网络不会收到这条声明，在那些网络里它照常可以用。扩展里没有撤销的办法。
- 重置设置（身份保留），或卸载扩展，卸载会清除它保存在您设备上的全部内容。
- 已经发布的贡献会一直留在网络的公开记录里。

### 7. 油猴脚本版

bsb-mesh 也有油猴脚本版，供 Safari 里的脚本管理器 Userscripts 使用。本政策同样适用于它，不同之处是：

- 它没有身份：不投稿、不投票、不发布昵称，也不查询关于您的数字。本政策里关于投稿和身份的内容与它无关。
- 它的请求从视频网页发出，所以节点能看到请求来自哪个网站（例如 `https://www.bilibili.com`），看不到您所在页面的网址。不发送 Cookie。
- 请求里的标记写明是 `userscript`，并带上脚本管理器的名字（例如 `userscripts`），此外和扩展一样有版本、浏览器种类和操作系统。
- 您的设置、本地的跳过计数、节点列表和公告由脚本管理器保存，遵循它自己的规则。同一个脚本管理器里的其他脚本可能读得到它们；其中没有任何密钥。
- 它的设置页是本站的一个网页（`settings.html`，和本页一样由 GitHub Pages 提供）。网页本身是空的，设置由脚本画出来：您在那里做的设置不会发送给本站。
- 除了脚本自己查找新版本（见第 1 节），脚本管理器也可能按它自己的规则去查，查询的是 `dl.mumudada.xyz`。

### 8. 联系我们

- 关于本政策的问题：**dev@mumudada.xyz**，或在 https://github.com/MUMU-DADA/bsb-mesh-extension/issues 提交 Issue。本政策的变更会发布在本页。
