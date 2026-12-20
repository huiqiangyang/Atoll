<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="nsh-ui/icon-1024.png">
    <img src="nsh-ui/icon-1024.png" alt="Atoll" height="56">
  </picture>
</p>

<p align="center">
  基于 Native Shell（nsh）构建的 IDE 工作台。
</p>

<p align="center">
  <a href="README.md">English</a> · 简体中文 · <a href="README.tr.md">Türkçe</a>
</p>

Atoll 由两部分组成：

- **Rust 后端（`crates/`，二进制 `atoll-server`）**：项目与工作区、文件搜索、LSP、DAP、
  Git/VCS、终端、构建与运行、语言服务、插件宿主，以及 HTTP、数据库、Docker、SSH/远程、
  JVM 工具和编码 Agent 会话等可选能力。
- **nsh TSX 客户端（`nsh-ui/`）**：当前使用的工作台，基于 nsh 的原生编辑器、窗口外壳和
  渲染器实现。它通过 WebSocket RPC（`/api/ws`，协议 v4）连接 `atoll-server --web`。

原有的 React + Tauri 桌面客户端已移除。同一份 nsh 客户端可打包为 Web、macOS、Windows
和 Linux 版本，并为窄屏提供移动端布局。

## 当前状态

Atoll 仍在积极开发中。nsh 工作台与 Rust 服务端目前可从源码构建运行；发布产物由
`.github/workflows/release.yml` 在 `v*` 标签或手动触发时生成。插件 API 仍为预览版。

`atoll-server --web` 支持用 Token 保护其自带的 HTML 登录页，但 nsh 工作台尚未实现该
登录界面，因此本地开发使用 `--no-auth` 启动服务。

## 工作台能力

- **布局**：可停靠的工具窗口（项目、Git、终端、问题、提交历史、Agent、用法、调用层级、
  插件视图）、可拖动分隔条、编辑器标签与分屏，以及紧凑的移动端界面。
- **编辑器与代码洞察**：nsh 原生编辑器，基于 `languages/` 中 97 份语言定义提供语法高亮；
  文件内与跨文件查找替换、Go to File、Search Everywhere、面包屑、问题列表，以及补全、
  悬停、诊断、跳转定义/实现、查找用法、调用层级、重命名、格式化和优化导入等 LSP 能力。
- **Git**：暂存、提交选项（sign-off、hooks、author）、推送、分支管理、提交历史图、blame、
  stash、工作区与提交差异，以及冲突解决。
- **Agent 会话**：使用已安装的编码 Agent（ACP）启动任务，可在当前检出目录或新 worktree
  中工作，并支持引导（steer）、排队或停止运行中的会话。
- **插件**：沙箱化的 WebAssembly 组件（`wasm32-wasip2`），以及声明式主题、图标主题、语言
  和视图。可在“设置 › 插件”中管理，或用 `atoll-plugin new` 创建。
- **Java 工具**：`java/` 下包含 JDT LS 扩展、JUnit runner、JVM inspect、JDBC bridge、
  Kotlin bridge、Java build/usages 工具包以及打过补丁的 Lombok agent。

部分后端 crate 的能力尚未在 nsh 客户端中暴露。

## 架构

```
nsh TSX 客户端（Web 或原生，nsh-ui/）
        │  通过 WebSocket 传输 JSON：hello / invoke / response / event
        ▼
atoll-server --web  ──►  ide-host（Rust，crates/）
        │                  项目、搜索、VCS、LSP、DAP、终端、插件……
        └─ 从 --web-dir 提供构建好的客户端，页面与 WebSocket 同源
```

原生安装包可以通过 `--bundle-server` 把 `atoll-server` 一并打包，并在随机回环端口启动；
仅客户端包或 Web 版则连接已配置的 `atoll-server`。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `crates/` | Rust 后端：`ide-host`（`atoll-server` 与 `atoll-plugin` 二进制）及各领域 crate（`ide-lsp`、`ide-vcs`、`ide-terminal`、`ide-plugin`、`ide-db`、`ide-web`、`ide-agent` 等） |
| `nsh-ui/` | 当前 nsh TSX 客户端、构建/打包脚本和 mock 服务；详见 [`nsh-ui/README.md`](nsh-ui/README.md) |
| `languages/` | 语言定义（检测、注释、LSP、DAP） |
| `plugins/`、`sdk/`、`wit/` | 官方与示例插件、Rust 插件 SDK，以及 `atoll:plugin@1.0` WIT world |
| `java/` | Java 工具包与打过补丁的 Lombok agent |
| `fixtures/` | 测试与手动检查使用的示例项目 |
| `generators/` | 代码与资源生成器 |

## 构建与运行

依赖：

- Rust 1.100+（版本固定在 `rust-toolchain.toml`）
- 构建客户端需要 [nsh](https://nsh.dev) CLI 0.10+（`export PATH="$PATH:$HOME/.nsh/bin"`）
- 仅在运行 mock 后端时需要 Bun；仅重建插件 `web-src/` 时需要 pnpm

```sh
# 1. 构建后端
cargo build -p ide-host --bin atoll-server

# 2. 构建 nsh 客户端
bash nsh-ui/build.sh

# 3. 同源提供客户端与 RPC
./target/debug/atoll-server --web --no-auth --host 0.0.0.0 --port 8090 \
  --project /path/to/project --web-dir nsh-ui/dist
```

打开 `http://127.0.0.1:8090/`。`--no-auth` 仅用于本地开发。`--project` 会自动信任；
在对话框中打开其他路径时，会先完成信任再加载。

不编译 Rust 也可以只调试界面，mock 后端会读取真实目录（编辑只保存在内存中）：

```sh
bun nsh-ui/dev/mock-server.mjs      # PROJECT=/some/folder 可指定根目录
```

## 打包与发布

`nsh-ui/package.sh` 封装了 `nsh package`：

```sh
# 仅客户端（默认），或把本机 atoll-server 一起打包
bash nsh-ui/package.sh --target macos --out nsh-ui/out-macos
bash nsh-ui/package.sh --target macos --bundle-server \
  --server-bin target/release/atoll-server

# 其他目标与商店格式
bash nsh-ui/package.sh --target linux --bundle-server
bash nsh-ui/package.sh --target windows --bundle-server
bash nsh-ui/package.sh --target web --asset-url https://cdn.example.com/atoll
bash nsh-ui/package.sh --target android --format apk
bash nsh-ui/package.sh --target android --format aab --keystore release.jks --key-alias upload
bash nsh-ui/package.sh --target macos --format pkg --sign "Apple Distribution: ..."
bash nsh-ui/package.sh --target windows --format msix
```

`--bundle-server` 支持 macOS、Linux 和 Windows 的桌面目录/归档包；`pkg` 与 `msix`
需要单独分发服务端。打包的服务端必须与目标操作系统和架构一致。完整参数、签名、商店
发布和更新说明见 [`nsh-ui/README.md`](nsh-ui/README.md)。

`.github/workflows/release.yml` 在 `v*` 标签或手动触发时构建 Web 站点及带服务端的
Linux、macOS、Windows 桌面包并上传为 workflow artifact；标签触发时还会创建 GitHub
Release 并附上产物。

## 插件

插件是面向 `wasm32-wasip2` 的 WebAssembly 组件。`plugin.toml` 清单声明能力与界面贡献；
声明式主题、图标主题和语言无需编写代码。宿主以沙箱方式运行插件，并暴露 `wit/` 中的
`atoll:plugin@1.0` world。

```sh
# 使用内置模板创建新插件
cargo build -p ide-host --bin atoll-plugin
./target/debug/atoll-plugin new my-plugin

# SDK 或 WIT 变更后重建内置插件组件
bash plugins/build.sh
```

参见[官方插件](plugins/official)、[`sdk/rust/atoll-plugin`](sdk/rust/atoll-plugin) 和
[`plugins/README.md`](plugins/README.md)。插件 API 仍为预览版，可能发生变化。

## 检查

```sh
export PATH="$PATH:$HOME/.nsh/bin"

nsh check nsh-ui/App.tsx
nsh test nsh-ui
bash nsh-ui/build.sh

cargo check -p ide-host --bin atoll-server
cargo test --workspace
```

修改界面时，请用真实服务端加载构建后的 `nsh-ui/dist` 并在浏览器中检查，包括控制台和页面
错误。验证 LSP 行为时，在“设置 › 语言”中安装语言服务器并用真实项目测试。

## 贡献与安全

- 贡献指南：[`CONTRIBUTING.md`](CONTRIBUTING.md)
- 贡献者与编码规则：[`AGENTS.md`](AGENTS.md)
- 客户端结构与约定：[`nsh-ui/README.md`](nsh-ui/README.md)
- 安全问题：[`SECURITY.md`](SECURITY.md) —— 请私下报告，不要发在公开 issue 中。

社区：

- [Discord](https://discord.gg/AsZqMgxZm)：提问、反馈与版本消息。
- 微信群，扫码加入：

  <img src=".github/assets/wechat-group-5.png" alt="微信群二维码" width="200">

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
