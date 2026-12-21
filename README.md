# dsh-web-file-browser

**DSH 网页端文件浏览器**：在 DeepSeek Harness Web 的右侧栏里浏览这台机器上的任意文件夹，并直接在侧栏里播放音频和视频。

A DeepSeek Harness **Web-only** UI plugin: browse any folder on the host in the right sidebar, preview images and text, play audio and video in place, and open files in a new browser tab.

## 功能

- **文件浏览页**：右侧栏新增“文件浏览”标签。可以输入任意文件夹的绝对路径跳转，或用“上一级”“主目录”“刷新”导航；点文件夹进入，点文件在侧栏打开预览。
- **音频、视频播放**：点开音频或视频文件，在侧栏里用浏览器原生播放器播放，可暂停、拖动进度、调音量、全屏。媒体由 Host 端按 HTTP 字节范围（Range）流式读取，不把整个文件读进标签页，大文件也能跳转进度。
- **在浏览器新标签页打开**：预览工具栏多一个外部链接图标，不支持预览的文件类型还会在空白状态显示一个带文字的“在浏览器新标签页打开”按钮。音视频走流式路由，其余文件走 DSH 自带的 `/api/file`（受它默认 50 MB 的单文件上限约束，超过时请下载后本地打开）。
- **图片和文本**沿用 DSH 自带预览器，本插件不重复实现。
- **只读**：插件不写、不删、不修改任何文件，也没有新建、重命名、上传等操作。
- **桌面端不启用**：检测到 DSH 桌面窗口时前端不注册任何界面；Host 端在 Electron 进程里也不注册路由。

### 支持的媒体格式

| 类型 | 后缀 |
| --- | --- |
| 音频 | `mp3` `wav` `ogg` `oga` `m4a` `aac` `flac` `opus` `weba` |
| 视频 | `mp4` `m4v` `webm` `mov` `ogv` |

能否真正解码取决于浏览器自带的解码器（例如 MP4 里的 H.264/AAC、WebM 里的 VP8/VP9/Opus）。`wma`、`avi`、`mkv`、`flv` 等浏览器通常不支持的格式仍然显示“该格式文件暂时无法预览”，可以下载后用本地播放器打开，或使用预览工具栏的“在浏览器新标签页打开”看浏览器能否处理。

## 安装

需要 DSH `0.3.0-rc.1` 或同一 `0.3.x` 版本线（见 `package.json` 的 `engines.dsh`）。本插件在 `0.3.0-rc.1` 上开发和验证。

在 DSH 的**设置 → 插件 → 添加插件**里选择本仓库所在的本机目录即可（本地目录安装会链接这个目录，改完代码重新启用/重启后生效）。也可以先打包成 tgz 再安装。

安装后插件属于整个 profile，所有会话都能使用；禁用或移除插件会同时移除界面和两条 Host 路由。

## 使用

1. 打开任意会话，展开右侧边栏（对话右上角的侧栏按钮）。
2. 点侧栏标签栏的 **+** 号，在“开始”指南里点 **文件浏览**。
3. 顶部工具行：**上一级**（↑）、**会话工作区**（文件夹，回到当前会话的目录）、**主目录**（房子，操作系统主目录）、**刷新**、**显示/隐藏隐藏文件**（眼睛）。下面的路径输入框显示当前文件夹路径，点进去会自动全选，改成别的绝对路径后按回车或点 **前往**；读取失败时错误框里会提供“返回上一个文件夹”。
4. 点文件夹进入；点文件会在同一个侧栏面板里新开一个预览标签，文件浏览页保留，可以随时切回来。
5. 预览标签的工具栏上，外部链接图标是“在浏览器新标签页打开”。播放器加载失败时，播放器下方也有同样的入口。

文件列表可以用鼠标点，也可以聚焦后用 ↑、↓、Home、End 在行之间移动；只有一行在 Tab 顺序里，移入文件夹后焦点会落到新文件夹的第一行。以点开头的隐藏文件默认不显示（和 DSH 自带的文件树一致，显示时会变淡），点眼睛按钮切换。当前路径、隐藏文件开关和滚动位置会在当前页面会话内按标签页记住；刷新整个页面后回到会话工作目录。

## 权限与范围

- 两条 Host 路由注册在 DSH connection 的 `/api` 通道上，使用和 `/api/file` 相同的登录所有者鉴权：只有这个 Web 部署的登录所有者能调用，未登录或其他 Peer 会被拒绝。
- 列目录和读文件使用运行 DSH 的进程权限，因此可以看到该进程有权读取的任意目录；不会把文件发到其他服务或网络。
- 浏览器看到的是**运行 `dsh web` 的那台机器**上的文件（本地启动就是本机；远程启动就是远端主机），不是浏览器所在电脑，除非两者是同一台机器。
- 媒体路由只服务上表白名单里的后缀，其他后缀返回 415，不会把任意文件当媒体返回。

## 已知限制

- **聊天里指向文件夹的链接仍然不能直接打开。** DSH 自带的目录跳转会把手里的文件夹交给工作区文件页，但只限当前会话工作区内部；指到工作区外的文件夹时仍会显示“该路径不是普通文件”。请用本插件的文件浏览页跳到那个文件夹（路径栏直接输入），或让 agent 链接具体文件。
- 浏览器解码不了的音视频无法在网页里播放，只能下载后本地播放。
- 非音视频文件用“在浏览器新标签页打开”时走 DSH 的 `/api/file`，默认单文件上限 50 MB；超过时该入口显示 413 错误，需要下载后本地打开。
- 不做任何写操作：没有新建、重命名、删除、上传。
- 单个文件夹最多返回 4000 项（按“文件夹优先、名称排序”截取前 4000 项），超出时列表上方会提示显示了多少项、共多少项。
- 隐藏文件按“名称以 `.` 开头”判断；不读取 Windows 的隐藏属性。
- 文件浏览页的当前路径只在当前页面会话内记忆，刷新页面后回到会话工作目录。

## 实现

```text
index.js                 Host 半个插件：检查运行环境并注册路由
src/host/routes.js       /api/web-file-browser/list 与 /media 的路由注册
src/host/directory.js    列目录：校验路径、排序、隐藏标记、截断
src/host/media.js        媒体类型表与 Range 流式响应
src/host/range.js        单段 Range 解析
src/host/paths.js        父目录计算
src/host/responses.js    JSON 响应与文件系统错误映射
client.js                浏览器半个插件（单个可加载 bundle，无构建步骤）
locale/*.json            插件管理页显示用的标题和简介
test/host.test.js        Host 端纯函数与路由单元测试
```

### Host 路由

两条路由都必须携带 DSH 的登录凭据（浏览器页面里由同源 `fetch` / `<audio>` / `<video>` 自动携带）。

`GET /api/web-file-browser/list?path=<绝对路径>`（省略 `path` 时列主目录）

```json
{
  "path": "/workspace",
  "parent": "/",
  "home": "/home/dsh",
  "total": 13,
  "entries": [
    { "name": "dsh-web-file-browser", "path": "/workspace/dsh-web-file-browser", "type": "directory", "hidden": false },
    { "name": "hf.json", "path": "/workspace/hf.json", "type": "file", "hidden": false, "size": 3706 }
  ],
  "truncated": false
}
```

`total` 是过滤掉特殊文件（套接字、FIFO、设备等）后的条目总数；`entries` 最多 4000 项，超出时 `truncated` 为 `true`。

失败时返回 `{ "error": "invalid-path" | "not-found" | "not-directory" | "permission-denied" | "internal" }` 和对应状态码。

`GET|HEAD /api/web-file-browser/media?path=<绝对路径>`

只接受上表里的媒体后缀。支持 `Range: bytes=start-end`、`bytes=start-`、`bytes=-suffix`，返回 `206` 和 `Content-Range`；范围超出文件返回 `416`；无 Range 时返回 `200` 和完整内容，响应体按 1 MiB 分块从文件系统读取。

### 浏览器 bundle

`client.js` 是手写的单个浏览器 bundle，格式就是 DSH 的 `window.__ModuleLoader__.load({ id, factory(require) { ... } })`：只 `require('react')`，不引用任何 Harness 客户端包（不使用 `@deepseek-ai/dsh-client-ui-primitives` 等），样式通过组件内的 `<style>` 注入并只使用 `--dsw-alias-*` 主题变量。注册点：

- `ctx.documentPreviews.register(...)` + `sidebar.right.tab.document` 插槽：音频、视频两个渲染器，`loading: 'renderer'`，通过 `useResource(address).value.absolutePath` 拼出媒体路由地址。
- `sidebar.right.tab.document.actions` 插槽：预览工具栏的“在浏览器新标签页打开”。
- `ctx.sidebarRightTabs.register(...)` + `sidebar.right.pane.tab` / `.title` 插槽：`web-file-browser` 页面类型和侧栏指南卡片。

浏览器端只使用同源 `fetch` 调自己的两个 Host 路由；不做跨域请求，不读取其他插件的 DOM。

## 开发

```sh
npm test
```

测试只用 Node 内置的 `node --test`，不需要安装任何依赖。

本地安装是目录链接：改完插件文件后在插件页禁用再启用（或重启 DSH）让 Host/Client 重新加载；已打开的页面会通过客户端模块热替换收到新的 bundle。

## 许可证

[AGPL-3.0-only](LICENSE)
