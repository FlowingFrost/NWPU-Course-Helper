# 选课助手（CourseHelper）

西北工业大学选课与排课工具。课表保存在本机，支持预览教学班、比较排课方案和导入导出 JSON。

## 直接下载

| 版本 | 使用方式 |
| --- | --- |
| [浏览器插件 ZIP](https://github.com/FlowingFrost/NWPU-Course-Helper/raw/refs/heads/main/downloads/翱翔选课助手-浏览器版.zip) | 内置完整课表，点击工具栏图标打开。可以从教务页面预览课程、导入候选、同步已选课程和教材。 |
| [单文件 HTML](https://github.com/FlowingFrost/NWPU-Course-Helper/raw/refs/heads/main/downloads/翱翔选课助手.html) | 下载后用 Edge 或 Chrome 打开，适合离线排课、手动录入和导入 JSON。 |

两个版本均无需启动本机服务器或安装 Node.js。首次打开是空白课表，存档彼此独立。换版本时，先在原来的课表里导出 JSON，再将文件拖入新版本。**卸载扩展或清理浏览器数据前，请先导出备份。**

### 安装浏览器插件

1. 把 ZIP 解压到准备长期保留的文件夹。若已安装旧版教务插件，先将旧版停用，避免重复显示按钮。
2. 打开 Edge 的 `edge://extensions` 或 Chrome 的 `chrome://extensions`，启用开发者模式。点击「加载解压缩的扩展」，选择包含 `manifest.json` 的文件夹。
3. 固定「翱翔选课助手」到工具栏。点击图标打开课表，再次点击会切回现有课表页。
4. 在同一浏览器中登录教务系统，刷新已经打开的教务页面即可使用。插件无需访问本地文件。导入候选只会更新本机课表，选课仍需在教务系统中提交。

浏览器插件要求 Chromium 116 或更高版本。详细的[离线版使用与构建说明](offline/README.md)包含存档管理、打包和测试步骤。

> 功能说明、算法、架构与扩展开发见 **[开发说明.md](开发说明.md)**。

## 开发与本地服务版

以下步骤适用于开发项目或使用原有本机 API 服务。

### 环境要求

- Node.js ≥ 18（推荐 20 LTS）

### 1. 安装依赖

```bash
cd CourseHelper
npm install
```

### 2. 启动网页端

```bash
npm run dev
```

打开 **http://localhost:5173**（前端界面；API 在 3001，已自动代理）。

生产模式（单端口）：

```bash
npm run build
npm start
```

打开 **http://localhost:3001**。

### 3. 安装连接本机服务的旧版插件（可选）

```bash
npm run build:ext     # 打包到 extension/dist/
```

1. Chrome 打开 `chrome://extensions`（Edge 为 `edge://extensions`）。
2. 打开右上角「开发者模式」。
3. 点「加载已解压的扩展程序」，选择本项目的 **`extension/dist`** 目录。
4. 先确保网页端服务已启动，插件才能把数据写入本机。

## 更多

- **开发文档（面向 AI / 新开发者，代码地图 + 扩展手册）：[docs/开发指南.md](docs/开发指南.md)**
- 功能与使用说明、意愿值/评分算法、插件开发、FAQ：[开发说明.md](开发说明.md)
- AI / 外部工具接口：[docs/AI接口协议.md](docs/AI接口协议.md)
- 完整设计稿：[DESIGN.md](DESIGN.md)
- **发布 / 代码签名（Windows）：[docs/发布与签名.md](docs/发布与签名.md)**

## 创建分发

```bash
# 打「源码版」zip（含 --version 时会同步更新本地 package.json 的版本号）
npm run pack:src -- --version v0.5.0alpha
```

在 Windows 端构建完整客户端（含托盘壳，需已装 Rust MSVC 工具链）：

```bash
npm install
npm run build:tray
npm run pack:win -- --version v0.5.0alpha
```

产物在 `releases/windows-amd64-v<版本>/`（及同名 `.zip`）。Windows 下数据保存在 `%APPDATA%\CourseHelper`，正式对外发布前请按 [docs/发布与签名.md](docs/发布与签名.md) 做代码签名。
