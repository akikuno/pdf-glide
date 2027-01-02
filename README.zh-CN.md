# PDF Glide for Paseo

[English](README.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | [繁體中文（台灣）](README.zh-TW.md) | [한국어](README.ko.md) | [Tiếng Việt](README.vi.md)

适用于 [Paseo](https://github.com/getpaseo/paseo) 的 PDF 专用文件面板。无需离开智能体的工作区，即可直接阅读 PDF，支持全文搜索、连续滚动和应用内全屏阅读。

![全文搜索](docs/desktop-preview.png)

| 高亮模式 | 目录与缩略图 |
| --- | --- |
| ![高亮模式](docs/mobile-preview.png) | ![目录与缩略图](docs/navigation.png) |

## 功能

- 搜索 PDF 的所有页面，不区分大小写，支持跨空白字符或换行的短语。显示匹配数量、高亮位置、页码和摘录，可在匹配项之间跳转。
- 跨页连续纵向滚动、页码跳转、适应页面宽度、缩放（50–200%），放大后可使用全局横向滚动条。
- 按需加载文档目录（PDF 书签）、页面缩略图和可选择、复制的页面文本。
- 适应整页显示、以 90° 为单位旋转，重新加载时恢复阅读位置、缩放比例、旋转角度和横向位置。
- 一键进入或退出 Paseo 应用内全屏；桌面端和网页端可按 Esc 退出，Android 可使用返回操作。
- 优先渲染可见页面，预加载相邻页面，将已渲染图像保存在容量有限的内存缓存中，并在 PDF 发生变化时重新加载。
- 基于 React Native 的自适应界面，面向桌面端、网页端、iPhone 和 Android；无需 Office 转换工具或外部 PDF 命令。

## 安装

需要 Paseo 0.13.0 或更高版本，以及守护进程（daemon）所在主机上的 Node.js 22 或更高版本和 npm。建议将 Paseo、守护进程和移动客户端更新至最新版本。首次安装需要互联网连接。

在 Paseo 的 Settings → Plugins 中启用插件，将以下 URL 粘贴到 **Plugin source**，然后选择 **Install plugin**：

`https://github.com/akikuno/pdf-glide.git`

也可以在守护进程所在主机上运行：

```sh
paseo plugin install https://github.com/akikuno/pdf-glide.git
```

Paseo 会自动安装锁定版本的依赖项。如需更新已安装的插件，请运行：

```sh
paseo plugin update paseo-pdf-reader
```

为保持兼容性，内部 ID 仍为 `paseo-pdf-reader`。版本号显示在插件描述开头；直接从 Git 安装时，Version 字段显示确切的 Git 提交。自定义 PNG 图标用于插件注册表中的展示；目前未在注册表中列出的 Git 安装会在 Paseo 标题栏中显示首字母。

### Windows 本地安装（可选，PowerShell）

1. 将 ZIP 解压至一个固定文件夹。
2. 在 PowerShell 中进入该文件夹并运行：

```powershell
cd "C:\Users\<username>\Documents\pdf-glide"
npm ci --omit=dev --ignore-scripts
paseo plugin install (Get-Location).Path
paseo plugin ls
```

请在 Settings → Plugins 中启用插件。安装后请保留源文件夹；更新后重新安装或使用 Reload。如果无法使用 `paseo` 命令，请使用通过 npm 安装的 CLI，或者按上述方式安装依赖项，再将文件夹的绝对路径输入 Plugin source 并选择 Install plugin。

## 使用方法

在 Files 中打开 PDF。如果有多个插件支持 PDF，请选择 Open with → PDF Glide。可在 Settings → Files 中将其设置为默认查看器。

iPhone 和 Android 无需单独安装插件。通过手机应用连接已安装 PDF Glide 的守护进程主机，然后在 Files 中打开 PDF。

| 操作 | 功能 |
| --- | --- |
| 放大镜 / 搜索 | 输入关键词并搜索全文。随着搜索进行，匹配数量会增加。 |
| ‹ / › | 上一个 / 下一个匹配项 |
| 🖨 / Ctrl+P / Cmd+P | 桌面和网页版可打印原始 PDF。窄屏下请打开 »。若未出现打印对话框，请选择“保存 PDF”。不包含阅读器中的高亮标记。 |
| 页码 | 输入页码后按 Enter 键或轻点输入框外即可跳转。宽屏下还可以用上下箭头翻页。 |
| 缩放菜单 | 选择“使页面适合窗口宽度”“显示完整页面”或 50% 至 200% 的缩放比例。 |
| − / + | 缩放；放大后可使用底部全局横向滚动条。 |
| » → 重新加载 PDF | 重新加载并保留阅读位置 |
| ⛶ / 退出 | 进入 / 退出应用内全屏 |
| » | 打开目录、页面缩略图、阅读页面文本（选择和复制）及工具栏放不下的其他工具。 |

全屏功能仅在 Paseo 应用内生效，不会隐藏操作系统任务栏或浏览器界面边框。

## 版本历史

- v0.6.3：将 PDFium 封装库更新至 3.0.1，收录 PDFium 及其内嵌组件的第三方许可证声明，并补充上游 paseo-file-viewer（DBHQ Consulting Ltd）和 jpeg-js 的版权及许可证声明。阅读功能和界面不变。
- v0.6.2：将紧凑布局中的全屏与退出按钮统一放在工具栏右端，操作组换行时仍保持退出按钮右对齐。桌面端位置及 Android 状态栏处理不变。
- v0.6.1：为 Android 全屏添加顶部安全间距，避免与状态栏重叠；紧凑布局中的 Exit 移至第二行。
- v0.6.0：新增应用内全屏，切换时保留搜索结果、缩放比例、阅读位置和现有页面缓存。
- v0.5.0：加速无损 PNG 编码，减少中间图像内存分配；JPEG 质量、渲染分辨率和 PNG 压缩方式不变。
- v0.4.0：改进滚动、缓存、PDF 变更后重新加载、匹配项横向定位、页码、高亮坐标和工具栏裁切；新增未嵌入日文字体的替代方案。

## 开发与验证

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
```

测试使用 PDFium 渲染合成 PDF，验证 PNG/JPEG 输出、文本、搜索坐标、缓存、旋转与裁切后的尺寸以及许可证文档。不会修改 Paseo 设置或用户工作区中的文件。详见[验证结果](docs/VERIFICATION.md)（英文）。Windows、iPhone 和 Android 的实际设备最终测试尚未完成，请在自己的环境中验证。

## 安全性与限制

- PDF 由守护进程内的 PDFium WebAssembly 工作线程处理，不会发送到外部转换服务。页面图像和搜索结果通过 Paseo 的现有连接传给客户端。
- npm 依赖项通过锁文件固定版本；安装时禁用 npm 生命周期脚本。
- 仅访问工作区内的 PDF；通过 realpath 检查拒绝解析到工作区外部的路径和符号链接。Paseo 插件作为受信任代码以守护进程的权限运行。
- 每个 PDF 上限为 64 MiB、3,000 页，渲染尺寸和并发请求数也有限制；不支持极端页面尺寸。
- 文字搜索依赖 PDF 文本层，不提供 OCR。纯图像扫描件无法搜索；不支持查看加密或受密码保护的 PDF。
- 每次搜索遍历所有页面并统计全部匹配项，但仅前 3,000 项可显示、跳转及高亮。PDF 内部文字顺序和字符映射可能影响搜索结果，特殊 PDF 的高亮位置可能偏移。
- 部分未嵌入日文字体的 PDF 使用守护进程主机上的现有字体（如 MS Gothic、Yu Gothic、Meiryo、Noto Sans CJK）。不会额外下载字体；若字体缺失或字体信息仅存在于压缩对象中，文字仍可能无法显示。
- 目录需要 PDF 内嵌书签。长按后在同一页内左右或跨行拖动，用两端的手柄调整范围，即可复制或高亮。暂不支持链接交互、OCR 或注释编辑；可在 Text 面板中选择并复制当前页文本。阅读位置保存在客户端和 Paseo 标签页状态中，不修改 PDF 原文件。
- 图像较多的页面可能使用 JPEG 以减少传输量，部分细节可能损失。可用双指张开或捏合来缩放页面。

## 许可证

PDF Glide 采用 MIT 许可证。PDFium 工作线程和部分工作区路径解析逻辑源自 [nkwib/paseo-doc-viewer](https://github.com/nkwib/paseo-doc-viewer)（MIT）；路径解析逻辑的上游代码还来自 [DBHQ paseo-file-viewer](https://github.com/dbhq-uk/paseo-file-viewer)（MIT）。

请参阅 [LICENSE](LICENSE)、[NOTICE](NOTICE) 和[第三方许可证](third-party-licenses/)。PDFium 及其内嵌组件、jpeg-js 和 pngjs 保留各自的许可证。分发已编译或打包的副本时，请附上适用的版权声明和许可证文档。
