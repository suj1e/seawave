---
title: Blender MCP 配置指南：从扩展安装到 Agent 连通
pubDatetime: 2026-12-18T11:30:00+08:00
description: 在 Windows 上把 Blender 接入 MCP：安装 Blender Lab 扩展、启动桥接、配置 Magpie/herdr 的 stdio 入口，以及实测中值得提前知道的坑。
tags:
  - AI
  - Blender
  - MCP
featured: true
draft: false
---

让 AI Agent 直接操作 Blender 并不复杂，但也绝不是装个包就完事：Blender 内要装扩展并启动桥接服务，MCP 客户端要配好 stdio 入口，两者通过本机端口握手。本文按「安装扩展 → 启动桥接 → 配置 MCP → 验证连通」的顺序整理，测试环境为 Windows、Blender 5.3.1、Blender Lab MCP 扩展 v1.0.3、`blender-mcp` 服务 v1.0.3，命令和路径可按自己的机器替换。

## 先理解整体结构

Blender MCP 由两部分组成，两者通过本机 TCP 端口通信：

```txt
MCP Client / Agent  ⇐ MCP(stdio) ⇒  blender-mcp  ⇐ TCP(localhost:9876) ⇒  Blender MCP 扩展（运行在 Blender 内）
```

- **Blender 扩展（MCP Add-on）**：安装在 Blender 里，负责启动桥接服务器并执行请求；不装或没启用它，所有工具都会连接失败。
- **MCP 服务（`blender-mcp`）**：独立进程，由 MCP 客户端（Magpie、Claude Code、Codex、omp 等）以 stdio 方式拉起，再把请求转发给 Blender 的 9876 端口。
- MCP 服务只做转发，**不会自己启动 Blender**；Blender 必须先打开并运行桥接。

## 前置条件

- Blender 5.1 及以上（本次实测 5.3.1；MCP 扩展 v1.0.3 要求 `blender_version_min = 5.1.0`）。
- 已安装 `uv`（用于启动 `blender-mcp`），或改用 `pip` 安装 MCP 服务包。
- 一个支持 MCP 的 Agent 客户端。本次通过 Magpie 的 MCP 面板配置，接入 Claude Code、Codex、Pi、omp 四个 Agent。
- **提前打开 Blender 的「联机访问」**：`编辑 → 偏好设置 → 系统 → 网络 → 允许联机访问`。未开启时扩展仓库无法下载，桥接也会报错 `Online access must be enabled in the system preferences`。

## 第一步：添加 Blender Lab 扩展仓库并安装 MCP

1. 打开 Blender：`编辑 → 偏好设置 → 获取扩展`。
2. 在存储库下拉菜单中选择「添加远程存储库」（或「存储库」设置），名称可填 `lab.blender.org`，URL 填 `https://lab.blender.org/`，确认后启用该存储库。
3. 在扩展列表中搜索 `MCP`，找到 Blender Lab 的 **MCP** 扩展并点击「安装」；安装完成后确认已勾选启用。
4. 如页面提示需要刷新存储库或勾选「启动时检查更新」，按提示执行即可。

<figure>
  <img src="/images/blender-mcp/blender-lab-extension-repo.png" alt="在 Blender 获取扩展中把存储库切换到 lab.blender.org 并安装启用 MCP 扩展" loading="lazy" />
  <figcaption>把扩展存储库切换到 lab.blender.org，搜索并安装启用 MCP 扩展</figcaption>
</figure>

扩展本身带 `network` 权限声明（"Runs a local TCP socket server for MCP client communication"），失败时优先检查「允许联机访问」是否打开。

## 第二步：启动桥接并保存偏好设置

### 2.1 交互模式（打开 Blender 界面）

在 `偏好设置 → 扩展/插件 → MCP` 的偏好面板里可以看到：Host 默认 `localhost`、Port 默认 `9876`、Auto Start 默认开启（约延迟 1 秒启动），以及计时器、日志等选项；面板下方有 `Start MCP Bridge Server` 按钮和 `Server is running` / `Server is stopped` 状态提示。

- 保持 Auto Start 开启，每次打开 Blender 后会自动监听 `localhost:9876`。
- 也可以手动点击 `Start MCP Bridge Server`，窗口底部会反馈启动结果。
- 不要同时开多个 Blender 实例都监听 9876，否则只有一个能绑定成功。

### 2.2 后台模式（不开界面）

后台模式不运行界面定时器，不能用界面按钮，改用 Blender 的 `--command blender_mcp` 子命令，并且**必须加 `--online-mode`**：

```powershell
& 'D:\opt\Blender Foundation\Blender 5.3\blender.exe' `
  --online-mode --background --command blender_mcp --port 9876
```

如需打开某个场景文件，可把 `.blend` 路径放在 `--background` 之后、`--command` 之前。命令默认监听 `localhost:9876`，也可用 `--host`、`--port` 显式指定；启动成功后终端会打印 `MCP server started on localhost:9876, press Ctrl+C to exit.`。

### 2.3 保存偏好设置

扩展安装、启用状态和 MCP 偏好需要持久化：在偏好设置左下角菜单点击「保存偏好设置」，或勾选「自动保存设置」。否则重启 Blender 后可能恢复原状。

<figure>
  <img src="/images/blender-mcp/blender-save-preferences.png" alt="Blender 偏好设置左下角菜单中的自动保存设置与保存偏好设置" loading="lazy" />
  <figcaption>安装完成后在偏好设置左下角保存偏好设置，避免重启后失效</figcaption>
</figure>

## 第三步：配置 MCP 入口（Magpie / herdr 面板示例）

在 Magpie 的 MCP 配置页面新建一条条目：

- **名称**：`blender`（字母、数字、`-`、`_`，Agent 用这个名字称呼它）。
- **备注**：可选，只保存在资源库里，不会自动发给 Agent。
- **运行方式**：选择「命令」（即 stdio，不要选 HTTP/SSE）。
- **命令**：`uv --directory D:/opt/blender_mcp/mcp run blender-mcp`
- **环境变量**：默认留空；只有修改过扩展的 Host/Port 时，才需要设置 `BLENDER_MCP_HOST` / `BLENDER_MCP_PORT`，且必须与扩展偏好一致。
- **启动超时**：留空即可，使用各 Agent 的默认值。
- **Agent**：勾选需要接入的 Agent，本机选择了「全部」：Claude Code、Codex、Pi、omp。
- 「同步到其他电脑」「经过 MCP 路由」「保持运行」按需开启；本次保持默认关闭。

<figure>
  <img src="/images/blender-mcp/blender-mcp-magpie-config.png" alt="Magpie 中的 MCP 条目配置：名称 blender，命令方式，uv --directory D:/opt/blender_mcp/mcp run blender-mcp，Agent 全部勾选" loading="lazy" />
  <figcaption>Magpie 中的 MCP 条目：命令方式、uv 启动参数与 Agent 勾选</figcaption>
</figure>

补充说明：

- `D:/opt/blender_mcp/mcp` 是官方仓库 `lab/blender_mcp` 的 `mcp` 子目录（本地检出的 v1.0.3）。换成自己的路径即可；Windows 路径建议使用正斜杠 `/`，避免转义问题。
- 不用 Magpie、而是在 Agent 客户端里直接配置 MCP 时，填等价的 stdio 启动项即可：命令 `uv`，参数 `["--directory", "D:/opt/blender_mcp/mcp", "run", "blender-mcp"]`。
- 也可以用官方 README 给出的 pip 安装方式：`pip install git+https://projects.blender.org/lab/blender_mcp.git#subdirectory=mcp`；安装后命令仍为 `uv run blender-mcp`（或直接 `blender-mcp`，取决于运行环境）。
- 改完配置后，新开一个 Agent 会话，让新的 MCP 配置生效。

## 第四步：验证连通

1. **确认端口在监听**：Blender 已运行且桥接已启动时，执行：

   ```powershell
   netstat -ano | findstr 9876
   ```

   应看到 `127.0.0.1:9876`（或 `[::1]:9876`）处于 `LISTENING`；交互模式下也可在 MCP 扩展偏好里确认显示 `Server is running`。

2. **让 Agent 调用只读工具**：新开 Agent 会话，确认工具列表中出现 blender 的工具（官方服务暴露 26 个工具，包括 `execute_blender_code`、`get_objects_summary`、`get_python_api_docs`、`get_screenshot_of_window_as_image` 等）。可以先调用 `get_objects_summary`，或让 Agent 执行：

   ```python
   import bpy
   result = {"version": bpy.app.version_string, "scene": bpy.context.scene.name}
   ```

   经 `execute_blender_code` 执行后应返回 Blender 版本（本机为 `5.3.1`）和当前场景名，说明请求已经穿过 MCP 服务到达正在运行的 Blender。

## 常见问题与注意事项

### 连接与安装

- **扩展下载失败 / 列表为空**：检查「允许联机访问」是否开启；仓库 URL 必须是 `https://lab.blender.org/` 且处于启用状态。
- **重启后扩展或设置消失**：在偏好设置左下角执行「保存偏好设置」，并确认「自动保存设置」的状态。
- **`Cannot connect to Blender at localhost:9876` / `Connection refused`**：依次确认 Blender 正在运行、MCP 扩展已启用、桥接已启动、端口一致；后台模式必须有 `--online-mode --command blender_mcp`。若改过端口，MCP 服务侧的 `BLENDER_MCP_PORT` 与扩展 Port 必须一致。
- **端口被占用**：确认没有同时开两个监听 9876 的 Blender（例如 GUI 自动启动 + 后台 `--command`）；只保留一个，或给另一个换 `--port`。
- **后台模式不能点 Start**：界面操作符在后台模式会提示改用 `--command blender_mcp`；后台也没有 `check_is_finished` 延迟响应，每个请求必须同步完成。

### 超时与长任务

- `blender-mcp` 连接 Blender 的 socket 超时在源码中为 **300 秒**。实测 1200×900、96 samples 的 Cycles 渲染耗时约 6 分多钟，客户端会收到 `Blender connection timed out at 127.0.0.1:9876`，但 Blender 后台仍在继续执行并最终写出了 PNG。
- 处理方式：先检查目标产物文件是否已经生成；把最终渲染拆成草稿（如 24 samples、720×540）和最终渲染，或改用 Blender CLI 后台渲染；长时间任务不要盲目重试，以免重复启动进程。

### 在 Blender 内执行代码的坑（本次实测）

- **弱沙箱限制**：扩展的弱沙箱禁止 `bpy.ops.wm.read_factory_settings`，应改用 `bpy.ops.wm.read_homefile(use_empty=True, use_factory_startup=True)`。
- **中文界面节点名被本地化**：节点名会变成「原理化 BSDF」「材质输出」等，按英文名 `nodes.get("Principled BSDF")` 查找会失败，甚至误建第二个节点（曾导致渲染全白）。稳健做法是按 `node.type`（如 `BSDF_PRINCIPLED`、`OUTPUT_MATERIAL`、`BACKGROUND`）查找。
- **节点颜色参数**：Emission 等颜色输入不要直接传十六进制字符串，先转成 RGBA 元组。

### 安全边界

- `execute_blender_code` 可在 Blender 的 Python 环境执行任意代码；弱沙箱只防误操作，不是安全隔离。
- 桥接默认只监听本机（`localhost:9876`），不要把它暴露到公网或不可信网络；只用自己信任的机器和项目。
- 修改文件、批量删除、渲染发布等有副作用的操作建议保留人工确认。

## 参考

- [Blender Lab MCP 官方仓库 mcp 目录](https://projects.blender.org/lab/blender_mcp/src/branch/main/mcp)（README、安装说明与工具列表；网页有 Cloudflare 验证时可用 `git clone https://projects.blender.org/lab/blender_mcp.git` 读取同一份源码）
- [Blender Lab MCP 官方文档](https://www.blender.org/lab/mcp-server/)
