<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="nsh-ui/icon-1024.png">
    <img src="nsh-ui/icon-1024.png" alt="Atoll" height="56">
  </picture>
</p>

<p align="center">
  你熟悉的 IDE，用 Rust 重新打造。
</p>

<p align="center">
  <a href="README.md">English</a> · 简体中文
</p>

<p align="center">
  <a href="https://github.com/l0ng-ai/openidea/releases/latest"><b>下载</b></a>
  &nbsp;·&nbsp;
  <a href="#插件">插件</a>
  &nbsp;·&nbsp;
  <a href="#社区">社区</a>
  &nbsp;·&nbsp;
  <a href="#赞助">赞助</a>
</p>

https://github.com/user-attachments/assets/234dd54c-1255-4b3a-b35c-533d78d737c0

Atoll 把 IntelliJ IDEA 的使用方式（快捷键、工具窗口、随处搜索的习惯）带到一个以 Rust
为核心的原生桌面应用里。

编辑器、代码洞察、调试器、Git、终端、数据库客户端和 HTTP 客户端，支持 60 多种语言。
提供 macOS、Windows 和 Linux 版本。

在 macOS 上也可以用 Homebrew 安装：

```bash
brew install --cask l0ng-ai/tap/openidea
```

## 插件

插件可以添加操作、补全、快速修复、工具窗口、自定义编辑器、主题、文件图标和语言。插件以沙箱化的
WebAssembly 组件运行；主题、图标主题和语言无需编写代码。

在“设置 › 插件”中安装，或用 `openidea-plugin new` 创建自己的插件：参见
参见[官方插件](plugins/official)和[`plugins/README.md`](plugins/README.md)。插件 API 目前仍是预览版。

## 社区

- [Discord](https://discord.gg/AsZqMgxZm)：提问、反馈和版本发布消息。
- 微信群，扫码加入：

  <img src=".github/assets/wechat-group-5.png" alt="微信群二维码" width="200">

- 参与贡献：参见 [CONTRIBUTING.md](CONTRIBUTING.md) 和 [AGENTS.md](AGENTS.md)。

## 赞助

如果 Atoll 帮你节省了时间，可以通过支付宝或微信支付支持它的开发。

<table>
  <tr>
    <td align="center"><img src=".github/assets/sponsor-alipay.png" alt="支付宝收款码" width="200"><br>支付宝</td>
    <td align="center"><img src=".github/assets/sponsor-wechat.png" alt="微信支付收款码" width="200"><br>微信支付</td>
  </tr>
</table>

## 许可证

[Apache 2.0](LICENSE)。随附的第三方资源列在 [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md) 中。

<sub>与 JetBrains 无关联。IntelliJ IDEA 是 JetBrains s.r.o. 的商标。</sub>
