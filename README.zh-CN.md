**[English](README.md) | 简体中文**

# bsb-mesh-extension

看 B 站和 YouTube 时，自动跳过视频里的赞助广告；片头、片尾、求三连这些，也能一键跳过。

哪一段该跳，是大家一起标出来的。数据存在去中心化的 **[bsb-mesh](https://github.com/MUMU-DADA/bsb-mesh)** 网络里，不靠某一台服务器。免费、开源，不用注册，没有广告，也不收集您的观看记录。

## 安装

| 浏览器 | 从哪里装 | 怎么更新 |
| --- | --- | --- |
| Chrome、Brave、Vivaldi 等 | [Chrome 应用商店](https://chromewebstore.google.com/detail/jaampimpapgpnjllkpgkhiijljjecimd) | 自动 |
| Microsoft Edge | [Edge 加载项](https://microsoftedge.microsoft.com/addons/detail/gfeiafbediognkedginhpicgibbkaegf) | 自动 |
| Firefox 140 及以上 | [Firefox 附加组件](https://addons.mozilla.org/firefox/addon/bsb-mesh/) | 自动 |
| Safari | [油猴脚本版](https://mumu-dada.github.io/bsb-mesh-extension/#script)，要先装免费的脚本管理器 [Userscripts](https://github.com/quoid/userscripts) | 见下面的常见问题 |

商店打不开的话，去[安装页](https://mumu-dada.github.io/bsb-mesh-extension/)下载安装包，那里有国内加速地址，也写了每一步怎么点。

## 能做什么

- **跳过**：赞助广告直接跳；自我推广、互动提醒、片头、片尾会弹出提示，点一下再跳。每一类怎么处理，都能在「设置 → 分类」里改。跳错了可以撤销。
- **在封面上标出来**：如果整个视频就是广告，首页、搜索和推荐里的封面上会有标记，点开之前就能看到。
- **自己动手**：在播放器里就能标片段、给别人标的投票，不用注册。
- **我的贡献**：点扩展图标，能看到您标的片段一共为大家节省了多少时间。
- **其他**：高能点、章节、AI 内容标记，自定义快捷键，不想跳过的 UP 主可以加进白名单。

## 常见问题

**要注册账号吗？**
不用。安装时，扩展会在您的浏览器里自动生成一把密钥，它就是您的身份，投稿和投票时用来签名。密钥本身不会发给任何人。

**换电脑或者重装，身份还在吗？**
密钥只存在这台电脑的浏览器里，我们没有备份，丢了就找不回来。请到「设置 → 身份」点「导出所有身份的密钥」保存好，在新电脑上导入就行。密钥等于身份，不要发给别人。

**我是下载安装包自己装的，怎么更新？**
这样装的扩展，浏览器不会替您更新。

- **0.8.3 或更早的版本不会提醒您有新版本**，请手动更新一次：到[安装页](https://mumu-dada.github.io/bsb-mesh-extension/)下载新的安装包，解压后**覆盖原来那个文件夹**，再到浏览器的扩展管理页点「重新加载」。
- 之后的版本会自己留意有没有新版，并在「设置 → 关于」里告诉您怎么更新。
- 一定要放回原来的文件夹。换了地方，身份和设置不会跟过去。

Firefox 用签名包装的不用管，它会自己更新。

**油猴脚本版和扩展有什么不同？**
脚本版只管看：跳过、封面上的标记、设置都有，但不能自己标片段，也不能投票。更新时重新打开一次脚本地址，在脚本管理器里确认安装，设置都会保留。0.8.3 之后的版本会自己提醒。

**为什么有的视频没有跳过？**
多半是还没有人标过。您可以自己标一段，之后看这个视频的人就都能跳过了。

**你们会知道我看了什么吗？**
查询视频时，扩展只发送视频号哈希值的开头几位，节点只知道您问的是哪一组，不知道是哪一个。有两种情况会涉及具体的视频：自动上报跳过次数（可以关闭），以及您自己投稿和投票。扩展会发送的每一种请求，都写在[隐私说明](PRIVACY.md#中文)里。

**能换成别的服务器吗？**
能。默认使用主网的节点，会自动选择和切换。也可以在「设置 → 节点」里只用某一个节点，或者接入别人自己搭的网络。

**在用别的空降助手，也能接入这个网络吗？**
很多都可以，见[用其他客户端接入](https://github.com/MUMU-DADA/bsb-mesh/blob/main/docs/CLIENTS.zh-CN.md)。

## 反馈

- 遇到问题、有建议：[提交 Issue](https://github.com/MUMU-DADA/bsb-mesh-extension/issues)，或发邮件到 dev@mumudada.xyz。
- 在「设置 → 关于」里可以一键复制诊断信息，附上它，问题会好查很多。

## 开发

构建、测试和加载方法见[英文 README](README.md#development--loading)，设计说明见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)（英文）。

## 开源协议

[BSD 3-Clause License](LICENSE)
