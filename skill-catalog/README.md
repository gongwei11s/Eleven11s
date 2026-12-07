# Skill 目录（`skill-catalog`）Antigravity 插件包

这是一个可直接安装到任意 Antigravity 客户端的独立插件包。**包内不包含任何内置 skill 或个人全局 skill**，安装后会在目标客户端运行环境实时扫描该客户端自身的全局 skill、插件 skill 与内置 skill。

## 环境要求
- 目标机器需安装 Node.js（支持 `node` 命令）。
- 已预打包为单文件服务端（`dist/server.mjs`）与单文件界面（`dist/app.html`），**无需执行 `npm install`** 即可直接运行。

## 安装方法

### 方式一：直接安装到全局插件目录（推荐）
将本目录 `skill-catalog` 整个复制到目标电脑的 Antigravity 全局插件目录：
- **Windows**：`%USERPROFILE%\.gemini\config\plugins\skill-catalog\`
- **macOS / Linux**：`~/.gemini/config/plugins/skill-catalog/`

复制完成后，在 Antigravity 客户端的插件设置中确认 `skill-catalog` 已开启即可使用（如面板未立即出现，新开对话或重启一次客户端）。

### 方式二：使用压缩包分发
可将同目录下的 `skill-catalog.zip` 发送到其他电脑，解压后把里面的 `skill-catalog` 文件夹放入上述 `plugins/` 目录即可。

## 功能说明
1. 在右侧辅助面板顶部 **`+` 号菜单**（或左侧边栏全局入口）打开 **「skill目录」**。
2. 自动列出当前客户端可用全部 skill（字段：序号、skill名、中文简介 ≤100 字）。
3. 勾选 1 个或多个 skill 后，可点击 **「添加到对话框」** 或 **「立即调用」** 直接调起执行任务。
4. 后续新增全局 skill 后，重新打开面板或点击 **「刷新目录」** 即可自动同步。
