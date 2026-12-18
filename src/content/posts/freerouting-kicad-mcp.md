---
title: KiCad MCP + FreeRouting MCP 指南：AI 读写 PCB、原理图与自动布线
pubDatetime: 2026-12-18T15:00:00+08:00
description: 厘清 KiCAD-MCP-Server（263 工具：PCB/原理图/器件/DRC/制造导出/查料）与 FreeRouting MCP（专精自动布线）的分工，给出本地/云端配置与 DSN/SES 工作流，并记录本机 KiCad 10.0.9 + FreeRouting 2.6.0 离线实测。
tags:
  - MCP
  - KiCad
  - PCB
  - AI
  - FreeRouting
draft: false
---

如果只把 **KiCad MCP** 理解成“让 AI 自动布线”，会低估它。更准确的定位是：**KiCAD-MCP-Server 是操作 KiCad 的“大工具箱”，FreeRouting / FreeRouting MCP 是专精自动布线的“后端引擎”**，两者不是二选一。

- **KiCAD-MCP-Server**：与 KiCad 工程打交道，覆盖工程/PCB 文件管理、板框/层叠/器件布局、铜皮与手/自动布线、原理图读写与 ERC、设计规则与 DRC、制造文件导出、库管理、查料、导入等。官方 README 写 264 个工具，本机 v2.10.0 的 `docs/TOOL_INVENTORY.md` 与启动日志都是 **263 个、21 个分类**。
- **FreeRouting / 官方 FreeRouting MCP**：只专注一件事——把 Specctra DSN 布局布成 SES 会话（GUI、CLI、HTTP API、MCP 或本地 jar 均可），不会读写 KiCad 原理图或工程，也不做 DRC/制造导出。
- **集成关系**：KiCAD-MCP-Server 内置 4 个 Freerouting 工具（`check_freerouting`、`autoroute`、`export_dsn`、`import_ses`），把 FreeRouting 当成可选的自动布线后端；反过来，FreeRouting 官方 MCP 不能替代 KiCad MCP 的工程/原理图/DRC 能力。

本文重点拆解最容易踩坑的“自动布线集成链路”和 DSN/SES 流程，但也会先讲清 KiCad MCP 的完整工具面，避免造成“只能布线”的误解。**核实说明**：内容基于 2026-12-18 的官方 GitHub 仓库、README/源码、npm 包信息，以及本机实际安装环境核实（KiCad 10.0.9 + KiCAD-MCP-Server v2.10.0 + 本地 FreeRouting 2.6.0，均免费/离线可用，不需要云端 API Key）；并已在临时目录用 KiCad 自带 demo 板跑通 **导出 DSN → 本地 FreeRouting 自动布线 → 导回 SES → KiCad DRC** 的最小闭环。其他 KiCad MCP 工具只核实到仓库/工具清单存在，未逐一实跑；云端公共 API 模式只做了资料核实，未申请 API Key 实测。版本迭代很快，动手前请以最新 Release 为准。

## 一、先厘清几个项目

```
                  ┌────────────────────────────┐
                  │  AI Agent / MCP Client     │
                  │  (Claude / Cursor / ...)   │
                  └────────────┬───────────────┘
           ┌───────────────────┴───────────────────┐
           │                                       │
   ┌───────▼──────────────┐              ┌─────────▼─────────────┐
   │ KiCAD-MCP-Server     │              │ FreeRouting MCP       │
   │ (mixelpixx)          │              │ (官方 npm / 本地 jar) │
   │ 读写工程/原理图/PCB  │              │ 专精：DSN -> SES 布线 │
   │ 布局/DRC/导出/查料   │              │ 不做工程/原理图/DRC   │
   └───────┬──────────────┘              └─────────┬─────────────┘
           │ pcbnew Python API / IPC               │ HTTP API 或本地进程
   ┌───────▼──────────────┐              ┌─────────▼─────────────┐
   │ KiCad 10 (9/10)       │   DSN/SES    │ Freerouting 2.6.0     │
   │ 原理图 / PCB / DRC   │◄────────────►│ 自动布线引擎           │
   └──────────────────────┘              └───────────────────────┘
```

### 1. FreeRouting（自动布线引擎）

- 仓库：[freerouting/freerouting](https://github.com/freerouting/freerouting)，GPL-3.0，约 2.4k stars，仍活跃维护；最新 Release 为 **v2.6.0**（2026-11-25）。
- 核心能力：读取 Specctra/Electra **DSN** 设计文件，完成自动布线后输出 **SES** 会话文件，再导回 EDA 工具。也可用 GUI、CLI、HTTP API 或 MCP 调用。
- 构建配置（`build.gradle`）目标为 Java 25；官方 KiCAD-MCP 集成文档也提示 2.4.x 起需要 Java 25，旧版 2.0–2.3 才是 Java 21+。用 `check_freerouting` 或 Docker 可以省去确认 Java 版本的麻烦。
- v2.6.0 官方 Release 说明给出 PCBench 1,142 块板的项目自测结果：90.0% 干净通过、90.2% 完全布通（项目自报数据，不是独立评测）。复杂板仍可能超时或布不完。

### 2. 官方 FreeRouting MCP Server

- npm 包：[`@freerouting/freerouting-mcp-server`](https://www.npmjs.com/package/@freerouting/freerouting-mcp-server)，版本 **2.6.0**（2026-11-25），许可证 **GPL-3.0-only**，发布者 `freerouting`（官方账号）。
- 官方文档：[Freerouting MCP Guide](https://github.com/freerouting/freerouting/blob/master/docs/API/MCP.md)。
- 两种模式：
  1. **云端公共 API（npx，最省事）**：本地只跑一个无依赖 Node 桥，实际布线请求发给 `https://api.freerouting.app/v1/mcp`，需要到 [freerouting.app](https://www.freerouting.app) 申请 `FREEROUTING_API_KEY`（免费 Key，官方说明新 Key 每周人工审核一次）。API 目前标注 beta，可能变动。
  2. **本地 Java 自托管（离线）**：直接运行 `freerouting-2.6.0.jar`，开启 MCP stdio 模式，不传设计文件给云端，也不需要 API Key。需要 Java 25（或按官方说明匹配版本）。
- 注意：它**只负责布线**，不能读写 KiCad 原理图、不能操作 KiCad 工程，也不包含 KiCad 的 DRC/ERC 工具。

### 3. KiCAD-MCP-Server（社区 KiCad MCP，远不止自动布线）

- 仓库：[mixelpixx/KiCAD-MCP-Server](https://github.com/mixelpixx/KiCAD-MCP-Server)，许可证 **MIT**，约 4.0k stars，最新 Release **v2.10.0**（2026-12-03），维护活跃。
- 当前支持 **KiCad 9 / 10**；README 明确说明从 2027-01-01 起开发目标转向 KiCad 11（10.99 nightly），用 KiCad 8/9/10 的话建议固定当前 Release，不要盲目追 `main`。
- 官方 README 写 **264 个工具**；本机 v2.10.0 的 `docs/TOOL_INVENTORY.md` 与启动日志实际显示 **263 个工具、21 个分类**（可能统计口径/平台差异）。

#### 3.1 工具面核实（来自本机 v2.10.0 的 `docs/TOOL_INVENTORY.md` 与 README）

| 能力域 | 已核实的工具/能力示例 |
| --- | --- |
| 工程与板文件 | `create_project`/`open_project`/`save_project`/`snapshot_project`、`open_board`/`reload_board`/`save_board`、`get_project_info` 等 |
| PCB 板级 | 板子尺寸、板框（矩形/圆/多边形/圆角）、图层与叠层、安装孔、铜皮 zone、keepout、板级文本、`import_svg_logo`（丝印层 SVG）、2D 预览等 |
| 器件与布局 | `place_component`/`move_component`/`rotate_component`、对齐、阵列、复制、`suggest_placement`、`hierarchical_place`、courtyard/placement clearance 检查等 |
| 布线与铜皮 | `route_trace`、`route_pad_to_pad`、`route_differential_pair`、过孔、修改/查询走线、`refill_zones`、GND stitching vias、铜皮区域查询等 |
| 原理图 | 放置/编辑器件与属性、连线与网络标签、无连接标记、ERC、网表、同步到 PCB、`backannotate_footprints`、层次图、批量操作、自动整理字段、SVG/PDF 导出等（README 的 Schematic 段落列出 46 项，含批量/层次/布局） |
| 检查与制造导出 | 设计规则/DRC/净距检查、文件结构校验（`validate_schematic`/`validate_symbol_library`）、Gerber/钻孔/BOM/PDF/3D/位置文件等导出（README 列 27 项导出工具） |
| 库、查料与导入 | 封装/符号库查询与管理、符号/封装创建器、JLCPCB/立创商城、Digi-Key、零件库、Eagle/厂商 PCB 文件导入、可选的 KiCad GUI 驱动等 |
| Freerouting 自动布线 | `check_freerouting`、`autoroute`、`export_dsn`、`import_ses` 共 4 项 |

> 说明：上表是核实到工具清单/文档中确实登记的能力，**本次没有逐一实跑**；本文实测只覆盖 DSN→FreeRouting→SES→DRC 这条自动布线闭环。

#### 3.2 内置 Freerouting 集成（4 个工具）

- `check_freerouting`：检查 Java/Docker/Podman、JAR 路径与所需 Java 版本。
- `autoroute`：一步完成「导出 DSN → 调用 Freerouting → 导入 SES → 保存」，支持 passes、超时、路由范围、规则透传。
- `export_dsn` / `import_ses`：手动导出 DSN、导入 SES，方便配合外部 Freerouting GUI 或云端 MCP。

它通过 KiCad 自带的 Python `pcbnew`（SWIG，部分新能力尝试 IPC）工作，所以对 KiCad 安装路径和 Python 环境比较敏感；macOS 在官方文档中仍标为实验性支持。

### 4. 其他 KiCad MCP 项目（仅做资料核实，未实测）

| 项目 | Stars | 许可证 | 最近更新（核实时） | 特点 |
| --- | ---: | --- | --- | --- |
| [lamaalrajih/kicad-mcp](https://github.com/lamaalrajih/kicad-mcp) | 544 | MIT | 2025-10 | 较早的跨平台 KiCad MCP，更新不如前者活跃 |
| [oaslananka/kicad-mcp-pro](https://github.com/oaslananka/kicad-mcp-pro) | 306 | AGPL-3.0 | 2026-12-18 | 工程/制造/DRC 工作流，支持 npm 启动，文档较全 |
| [Seeed-Studio/kicad-mcp-server](https://github.com/Seeed-Studio/kicad-mcp-server) | 254 | 未声明 | 2026-12-16 | 硅递科技出品，原理图/PCB 分析，许可证需自行确认 |
| [claynicholson/copper-kicad-mcp](https://github.com/claynicholson/copper-kicad-mcp) | 151 | MIT | 2026-12-04 | 面向 LCSC/立创 + JLCPCB 打样的 KiCad MCP |
| [salitronic/eda-agent](https://github.com/salitronic/eda-agent) | 497 | Apache-2.0 | 2026-12-16 | Altium 为主，可选 KiCad/EasyEDA，工具数量很多 |

另外，`mixelpixx` 团队把能力迁到了闭源商业插件 **Konnect-EDA**（个人/学生/爱好者免费，商业需授权）；如果只想用 MIT 开源版本，继续用本仓库 v2.10.0 即可。

### 5. 官方 FreeRouting KiCad 插件（不走 MCP 的另一种选择）

Freerouting 官方文档还给出了 **KiCad 9/10/11+ 插件**：在 KiCad 的 Plugin and Content Manager 搜索 `Freerouting` 安装，启用 KiCad 的 Protobuf IPC API 后，直接从 `Tools > External Plugins > Freerouting` 启动，走内存 IPC 读写板子，**不需要 Java，也没有 DSN/SES 往返**，支持实时预览、暂停、撤销。

核实注意：官方 `docs/integrations.md` 写的是 v2.7 的能力；截至核实时，SNAPSHOT Release 提供 `freerouting-kicad-plugin-SNAPSHOT-*.zip`，而 v2.6.0 Release 资产里没有单独列出插件 zip。PCM 稳定版是否已上架、插件实际体验如何，本次没有本机实测，安装前请先在 PCM 搜索或查看最新 Release 说明。

## 二、环境准备

下面按「本地隐私优先」和「云端快速上手」两条路线列出依赖，按自己选的路线准备即可。

### 本地实测环境（2026-12-18，只读核实 + 临时目录演示，未安装新软件）

- **KiCad 10.0.9**：`kicad-cli --version` 与 KiCad 自带 Python 的 `pcbnew.GetBuildVersion()` 均返回 `10.0.9`；位于安装目录 `...\KiCad\10.0\bin`。
- **KiCAD-MCP-Server v2.10.0**（`stable` 分支，提交 `069e08b`）：通过 `node <安装目录>\KiCAD-MCP-Server\dist\index.js` 启动；配套 `.venv` 为 Python 3.11.18，`pcbnew` 10.0.9；启动日志出现 `Warm-up succeeded: pcbnew 10.0.9` 与 `Toolbox mode: 37 of 263 tools visible`（说明 `KICAD_MCP_TOOLBOXES=core` 生效）。
- **FreeRouting 本地版 v2.6.0**（build-date 2026-11-25）：Windows 安装包形式，`%LOCALAPPDATA%\freerouting\freerouting.exe` 启动器 + `%LOCALAPPDATA%\freerouting\app\freerouting-executable.jar`（约 66MB），另有本地 runtime；**不需要 Freerouting API Key**。
- **Java 27.0.1.1**：虽然 2.6.0 构建目标是 Java 25，本机实测用 Java 27 运行本地 jar 可正常布线；保守起见仍建议 Java 25 LTS 或 Docker。
- 本地 MCP 配置实际形态：`kicad` 走 `node` + `KICAD_MCP_TOOLBOXES=core` + `.venv` Python + `PYTHONPATH=...\KiCad\10.0\bin\Lib\site-packages`（37 tools）；`freerouting` 直接走 `freerouting.exe` 本地 MCP stdio（32 tools）。两者都不依赖云端 API Key。

### 通用前置

- **KiCad 9.0 或更高版本**；本机实测为 **KiCad 10.0.9**。
- 验证 KiCad Python（路径换成你的 KiCad 安装目录或直接用 KiCad 自带 Python）：

  ```bash
  python -c "import pcbnew; print(pcbnew.GetBuildVersion())"
  ```

- **Node.js 18+**（KiCAD-MCP-Server 要求；官方 FreeRouting npx 桥要求 Node 16+）。
- **Python 3.9+**：KiCAD-MCP-Server 使用 KiCad 自带 Python 最稳；Linux/Windows 的 KiCad 9/10 通常带 3.11，macOS 带 3.9。
- **备份**：给项目建 Git 仓库，或至少按 KiCad 工程复制一份 `.kicad_pcb` / `.kicad_pro` / `.kicad_sch`。AI 和自动布线都可能改写文件，确认无误前不要覆盖唯一副本。

### 选本地路线还需要

- **Java 25+**（FreeRouting 2.6.0 的构建目标；本机实测 Java 27 也可运行；老版本 2.0–2.3 才可能只需 Java 21）。
  或者用 **Docker / Podman** 拉取 `eclipse-temurin:25-jre` 作为运行时回退。
- **Freerouting 2.6.0 本地安装**：Windows 安装包会装到 `%LOCALAPPDATA%\freerouting\`，自带启动器 `freerouting.exe` 与 `app\freerouting-executable.jar`；已有本地安装时直接使用它，无需再下载 jar。若单独下载 JAR，可从 [Releases](https://github.com/freerouting/freerouting/releases/tag/v2.6.0) 取 `freerouting-2.6.0.jar`，放到例如 `~/.kicad-mcp/freerouting.jar`，或用环境变量 `FREEROUTING_JAR` 指定路径。

### 选云端免费路线还需要

- 在 [www.freerouting.app](https://www.freerouting.app) 申请 API Key。官方文档写明**公共 API 使用免费 API Key**，但新申请由维护者每周审核一次；具体额度/服务条款以官网为准。
- 可以先查询公共 API 是否在线：

  ```bash
  curl https://api.freerouting.app/v1/system/status
  ```

  核实时返回 `"status": "OK"`。注意云端模式会把你的 `.dsn` 上传到 `api.freerouting.app`；如果设计是未公开或客户项目，优先选本地 Java 模式。

## 三、安装与配置

### 方案 A：KiCAD-MCP-Server + 本地 Freerouting（推荐，隐私好）

#### 1. 安装 KiCAD-MCP-Server

官方推荐克隆 `stable` 分支（只随 Release 移动），Windows 提供了自动化脚本：

```powershell
git clone --branch stable https://github.com/mixelpixx/KiCAD-MCP-Server.git
cd KiCAD-MCP-Server
.\setup-windows.ps1
```

Linux 手动安装：

```bash
git clone --branch stable https://github.com/mixelpixx/KiCAD-MCP-Server.git
cd KiCAD-MCP-Server
npm install
# 使用 KiCad 自带 Python 安装依赖
pip3 install -r requirements.txt
npm run build
# 自动检测 KiCad Python 并写入 Claude Desktop 配置
./setup-linux.sh --verify
./setup-linux.sh --dry-run
./setup-linux.sh --apply
```

macOS 需要用 KiCad 自带 Python 建虚拟环境（`--system-site-packages`），官方标为实验性支持，建议先看仓库里的 `setup-macos.sh` 和 Platform Guide。

#### 2. 配置 Freerouting JAR 与 MCP 客户端

本机已有本地 FreeRouting 安装时，**不必复制 jar**：把 `FREEROUTING_JAR` 指向 `%LOCALAPPDATA%\freerouting\app\freerouting-executable.jar` 即可（本机实测该 jar 可直接被 `java -jar` 调用）。若没有本地安装，则把下载的 `freerouting-2.6.0.jar` 放到默认位置 `~/.kicad-mcp/freerouting.jar`。

**本机踩到的坑**：KiCAD-MCP-Server 的 `autoroute` 默认只找 `~/.kicad-mcp/freerouting.jar`；如果只在系统里装了 FreeRouting 而没有设置 `FREEROUTING_JAR`，内置 `autoroute` 工具会报找不到 jar，而不是自动复用已安装的 FreeRouting。

Claude Desktop / 通用 `mcpServers` 配置示例（按本机实测结构整理，路径用占位符）：

```json
{
  "mcpServers": {
    "kicad": {
      "command": "node",
      "args": ["D:\\Tools\\KiCAD-MCP-Server\\dist\\index.js"],
      "env": {
        "KICAD_MCP_TOOLBOXES": "core",
        "KICAD_PYTHON": "D:\\Tools\\KiCAD-MCP-Server\\.venv\\Scripts\\python.exe",
        "PYTHONPATH": "D:\\Tools\\KiCad\\10.0\\bin\\Lib\\site-packages",
        "FREEROUTING_JAR": "C:\\Tools\\freerouting\\freerouting-executable.jar",
        "LOG_LEVEL": "info"
      }
    }
  }
}
```

说明：

- `FREEROUTING_JAR` 指向你本机实际的 FreeRouting 可执行 jar；Windows 安装版通常在 `%LOCALAPPDATA%\freerouting\app\freerouting-executable.jar`（JSON 中请展开成绝对路径并用双反斜杠）。
- `KICAD_MCP_TOOLBOXES=core` 会让客户端只加载 37 个核心工具，而不是一次性加载 260+ 个工具的 schema；本机日志确认 `37 of 263 tools visible`，能明显减少上下文占用，做自动布线时够用。需要更多工具时再去掉或换工具箱列表。
- 只想让 Agent 审查、不让它改设计时，设置 `KICAD_MCP_OPERATING_MODE=readonly`（只读）或 `manufacturing`（只读 + 制造文件导出）。
- VS Code（GitHub Copilot）可以直接复制仓库 `config/vscode-mcp.example.json` 到项目 `.vscode/mcp.json`；Claude Code 用 `claude mcp add ... -- node /path/to/KiCAD-MCP-Server/dist/index.js` 显式注册（Claude Code 不读 Claude Desktop 的配置）。
- 配置文件里不要提交到公开仓库，路径也不要发给不可信的第三方。

#### 3. 没有 Java 时用 Docker/Podman

```bash
docker pull eclipse-temurin:25-jre
```

`autoroute` / `check_freerouting` 会依次探测「满足 JAR 要求的本地 Java → Docker → Podman」。如果都找不到，工具会返回安装提示，而不是静默失败。

### 方案 B：官方 FreeRouting MCP（云端或本地自托管）

#### B1. 云端公共 API（npx）

任意支持 stdio MCP 的客户端里加入（Claude Desktop / Cline / Cursor 等同理）：

```json
{
  "mcpServers": {
    "freerouting-mcp": {
      "command": "npx",
      "args": ["-y", "@freerouting/freerouting-mcp-server"],
      "env": {
        "FREEROUTING_API_KEY": "your_public_api_key_here"
      }
    }
  }
}
```

可选环境变量（官方 MCP 文档）：

- `FREEROUTING_API_URL`：默认 `https://api.freerouting.app/v1/mcp`，可指向自托管 API。
- `FREEROUTING_PROFILE_ID` / `FREEROUTING_PROFILE_EMAIL`：用户标识；不填时本地会生成并保存到 `~/.freerouting/profile_id`。
- `FREEROUTING_MCP_DEBUG=true`：写调试日志到 `~/.freerouting/mcp-debug.log`。

#### B2. 本地 Java 自托管 MCP

下载 `freerouting-2.6.0.jar` 后，客户端配置改为：

```json
{
  "mcpServers": {
    "freerouting-mcp": {
      "command": "java",
      "args": [
        "-jar",
        "C:/Tools/freerouting-2.6.0.jar",
        "--api_server.enabled=true",
        "--api_server.authentication.enabled=false",
        "--mcp_server.enabled=true",
        "--mcp_server.authentication.enabled=false",
        "--mcp_server.stdio=true",
        "--gui.enabled=false"
      ]
    }
  }
}
```

官方特别提醒：`--mcp_server.stdio=true` **必须作为命令行参数传入**（或设置 `FREEROUTING__MCP_SERVER__STDIO=true` 环境变量），只在 `freerouting.json` 里写不生效。本地模式不需要 API Key，但需要 Java 25+；防火墙/杀软可能会询问 Java 进程监听本地端口。

#### B3. 本地 Windows 安装版（`freerouting.exe`）直接作为 MCP（本机实测配置）

如果已经安装了 FreeRouting Windows 版（`%LOCALAPPDATA%\freerouting\freerouting.exe`），可以让 MCP 客户端直接启动这个启动器，不必手动 `java -jar`：

```json
{
  "mcpServers": {
    "freerouting": {
      "command": "C:\\Tools\\freerouting\\freerouting.exe",
      "args": [
        "--api_server.enabled=true",
        "--api_server.authentication.enabled=false",
        "--mcp_server.enabled=true",
        "--mcp_server.authentication.enabled=false",
        "--mcp_server.stdio=true",
        "--gui.enabled=false",
        "--feature_flags.offline_mode=true"
      ]
    }
  }
}
```

本机路径按 `%LOCALAPPDATA%\freerouting\freerouting.exe` 展开即可；实测启动日志显示：

- API web server 启动在 `http://127.0.0.1:37864`，MCP server 启动在 `http://127.0.0.1:37964`（JSON-RPC/SSE/WS）；
- 日志明确警告 `MCP server authentication is DISABLED. Enable it before exposing MCP endpoints to a network.` —— 因此**只在本机使用**，不要把这些端口映射到公网或不可信网络，防火墙保持仅本机访问；
- 应用内 MCP 面板显示 `freerouting` 提供 32 个工具；`--feature_flags.offline_mode=true` 用于离线场景。

这条路线完全本地、免费、无需 Freerouting API Key；如果只通过 MCP 做布线，这种方式比云端 npx 更适合私有设计。

#### 官方 MCP 工具怎么调用

官方文档推荐优先用单轮工具 `autoroute_board`（需要 Freerouting 新版本）：

```
请用 Freerouting MCP 的 autoroute_board 工具，对本地 DSN 文件
C:/Work/Board/Board.dsn 做自动布线，输出格式包含 SES 和 DRC_SUMMARY，
timeout 设 300 秒，并把 SES 保存到同目录的 Board.ses。
```

如果客户端看到的工具不是 `autoroute_board`，则按多轮状态机调用：

1. `create_session` → 得到 session id；
2. `enqueue_job`（请求体字段用 **`session_id`**，不是 `sessionId`）→ 得到 job id；
3. `upload_job_input_from_local_file` 上传本地 DSN（或先 `encode_base64` 再 `upload_job_input_file`，body 字段用 **`data`**）；
4. 可选：`upload_job_input_from_local_file` 同时上传 `.kicad_dru` / `.kicad_pro`，或用 `update_job_settings` 改参数；
5. `start_job`；
6. 每 **2–5 秒**轮询 `get_job_details` / 调 `stream_job_logs`，直到 `COMPLETED`、`TIMED_OUT`、`CANCELLED`、`TERMINATED` 或 `INVALID`；
7. `download_job_output_to_local_file` 或 `download_job_output_file`（返回字段是 **`data`**）取回 SES。

## 四、本机实测：最小 DSN → SES → 导回 → DRC

下面不是纸面流程，而是在本机用已安装的 KiCad 10.0.9 + 本地 FreeRouting 2.6.0 做的一次最小闭环演示（只读核实系统、所有文件操作都在临时目录副本中，没有安装或修改系统组件，也没有使用云端 API Key）。

### 实测环境

- **KiCad 10.0.9**（`kicad-cli --version`、`pcbnew.GetBuildVersion()` 均为 `10.0.9`）；
- **KiCAD-MCP-Server v2.10.0**（`stable` 提交 `069e08b`），`.venv` Python 3.11.18 + `pcbnew` 10.0.9；日志确认 `Warm-up succeeded: pcbnew 10.0.9`、`Toolbox mode: 37 of 263 tools visible`；
- **FreeRouting v2.6.0** 本地安装（`%LOCALAPPDATA%\freerouting\`，启动器 + `app\freerouting-executable.jar`），MCP 面板显示 32 个工具；
- **Java 27.0.1.1**（本地 2.6.0 jar 可直接运行）。

### 实测步骤与真实结果

1. **取 KiCad 自带小 demo 板做测试**：复制 KiCad 安装目录下的 `ecc83-pp.kicad_pcb` 到临时目录（15 个封装、33 个焊盘、14 个网络、原有 59 段走线）。用 KiCad 的 Python `pcbnew` 在内存中移除这 59 条 track/过孔（未改动原安装文件），调用 `pcbnew.ExportSpecctraDSN()` 导出 `ecc83.dsn`，返回 `True`，DSN 大小 35,576 字节。
2. **本地 FreeRouting CLI 自动布线**：用本地安装的 executable jar 在临时目录执行（`-mp 5` 是旧写法，实测日志提示应改用 `--router.autorouter.max_passes=5`）：

   ```powershell
   java -jar "%LOCALAPPDATA%\freerouting\app\freerouting-executable.jar" `
     -de ecc83.dsn -do ecc83.ses -mp 5 `
     --gui.enabled=false --api_server.enabled=false --mcp_server.enabled=false
   ```

   实测日志：`Freerouting v2.6.0 (build-date: 2026-11-25)` 加载 DSN，识别 14 个未布通项；两轮 pass 后 `final score: 1000.00 (0 unrouted and 0 violations)`，auto-routing stage 用时 0.24 秒，Job 状态 `COMPLETED`，成功保存 `ecc83.ses`（4,676 字节）。全程无网络 API Key。

3. **导回 KiCad**：在同一临时目录用 `pcbnew.LoadBoard()` 打开原 demo 板，调用 `pcbnew.ImportSpecctraSES(board, "ecc83.ses")` 返回 `True`；导入后板上有 33 条走线、0 个过孔（原 demo 的 59 条走线被导入流程替换），保存到临时 `.kicad_pcb`。
4. **KiCad DRC（关键）**：
   - 第一次直接跑 `kicad-cli pcb drc`：**25 个 clearance 错误**，都是走线与 GND 填充区（zone）间距不符（提示 `填充区 间距 0.6350 mm; 实际 0.0000 mm`），`unconnected_items` 为 0。也就是说 Freerouting 报的 `0 violations` 并不等于 KiCad DRC 通过。
   - 用另一份副本加 `--refill-zones --save-board` 重填铜皮后再跑 DRC：**0 个未连接网络、0 个 error**，剩 17 个 warning（15 条是临时副本缺少封装库 `Footprints`，2 条是 demo 原本的丝印贴边警告，不是布线短路/间距错误）。

### 实测结论与边界

- **本地路线确实免费、离线、无需 API Key**：KiCad 10.0.9 + KiCAD-MCP-Server 2.10.0 + 本地 FreeRouting 2.6.0 都可用；`ExportSpecctraDSN` → FreeRouting → `ImportSpecctraSES` → DRC 整条闭环在本机成功。
- **未实测部分**：没有通过 MCP 客户端（如 Magpie）实际点选调用 `autoroute` 工具本身；本次核实到 MCP 服务进程/日志可启动、工具数正常，以及底层命令链路可跑通，但没有在 Agent 中执行端到端 `autoroute` 调用。云端官方 API MCP 未用 API Key 实测；官方 KiCad GUI 插件未在 PCM 内实测。
- **必须注意**：本机 KiCAD-MCP-Server 的配置里没有设置 `FREEROUTING_JAR`，而 `~/.kicad-mcp/freerouting.jar` 实际不存在；内置 `autoroute` 工具默认会去该路径找 jar。要用一键 `autoroute`，需把 `FREEROUTING_JAR` 指向本地 FreeRouting 的 `app\freerouting-executable.jar` 或把该 jar 复制到默认路径（本机实测该 jar 可直接 `java -jar` 运行）。直接另起 `freerouting` MCP 服务（本地 exe）则不依赖 `FREEROUTING_JAR`。

## 五、完整工作流：从 KiCad 到 DSN/SES 再回 KiCad

前面的工具面说明：KiCad MCP 的日常主力用途是操作工程、原理图、PCB、布局、DRC 和制造导出；**只有确实需要自动布通剩余网络时，才需要接入 FreeRouting**。下面三条路线都只涉及其中的布线环节，但可以嵌入到“建工程 → 原理图/ERC → 板框/布局 → 自动/手动布线 → DRC → 导出制造文件”的完整流程中。

### 路线 1：KiCAD-MCP-Server 内置 autoroute（一键，本地）

在 Agent 会话里按下面顺序操作（工具名来自 KiCAD-MCP-Server v2.10.0）：

```text
1. 打开项目工程并保存一个快照（open_project / snapshot_project）
2. 检查 Freerouting 是否就绪（check_freerouting）
3. 确认设计规则和网络类已在 KiCad 中设置好，例如清除间距、线宽、过孔尺寸
4. 运行 autoroute：maxPasses 10、timeout 300、kicadRules 保持 true
5. 运行 DRC（run_drc），检查未布通网络和违规
6. 修正后导出 Gerber/钻孔/BOM 到 fabrication 目录
```

CLI 上的等价流程是：KiCAD-MCP-Server 的 `autoroute` 会调用 `pcbnew.ExportSpecctraDSN` 把当前板子导出为 DSN，再以 headless 方式运行 Freerouting JAR：

```bash
java -jar freerouting.jar -de Board.dsn -do Board.ses
```

等 JAR 退出后调用 `pcbnew.ImportSpecctraSES` 把 SES 导回，最后保存 `.kicad_pcb`。

几个有用的 `autoroute` 参数（来自官方 Freerouting Guide）：

- `maxPasses`：默认 20；布不通时可加到 30 或更多，但耗时也增加。
- `timeout` / `jobTimeout`：`timeout` 到点会杀进程并**丢弃本轮结果**；`jobTimeout` 让 Freerouting 在预算内自行停止并保留已布部分（需要 Freerouting 2.4+，2.0.x 不支持）。
- `routerSettings`：例如 `{"routerSettings": {"autorouter.priority_net_classes": ["DIFF"]}}`；不认识的设置会在 `router_settings_rejected` 里返回，不会中断运行。
- `routeNets` / `excludeNets`：只路由部分网络，把电源、射频或关键网络留给你手动处理；这是比「一把梭」更稳的做法。
- `signalLayers` / `layerTraceCosts`：限制布线层或让某层更贵而非完全禁用。
- `kicadRules`：默认 `true`，把 `.kicad_dru` 和 `.kicad_pro` 传给 Freerouting 2.5+；老版本可能不识别，需要在返回值里看 `kicad_rules` 的 `applied` / `ignored` / `warnings` / `unconfirmed`。

### 路线 2：KiCad MCP 导出 DSN → 官方 FreeRouting MCP 布线 → KiCad MCP 导入 SES

适合想用云端 API，或想用官方 MCP 单独做布线的场景：

1. 在 KiCAD-MCP-Server 里让 Agent 调 `export_dsn`（默认输出到板子同目录），得到 `Board.dsn`。
2. 切到官方 `freerouting-mcp` 会话，用 `autoroute_board`（上传 `file_path`，`output_formats: ["SES", "DRC_SUMMARY"]`）或上面的多轮工具，把结果保存为 `Board.ses`。
3. 回到 KiCAD-MCP-Server，调 `import_ses` 指定 `sesPath`；成功后保存板子。
4. 一定再跑一次 `run_drc`。

注意官方 MCP 的 `autoroute_board` 请求参数是包在 `body` 里的，例如：

```json
{
  "body": {
    "file_path": "C:/Work/Board/Board.dsn",
    "output_formats": ["SES", "DRC_SUMMARY"],
    "timeout_seconds": 300
  }
}
```

### 路线 3：只想要 KiCad 里的自动布线按钮（不用 MCP）

如果不需要 Agent 自动化，官方 FreeRouting KiCad 插件（PCM 安装 / SNAPSHOT zip）更轻：启用 KiCad `Preferences > Plugins > Enable KiCad API`，重启后在 PCB Editor 打开 `Tools > External Plugins > Freerouting`，选参数点 Start Routing；可暂停/继续/保留当前最优/放弃，`Ctrl+Z` 可整体撤销。它走 IPC 直接改板，没有 DSN/SES 中间文件，也无需安装 Java。

## 六、坑点、限制与风险

### 版本与环境

- **KiCad 版本错位**：KiCAD-MCP-Server 当前支持 KiCad 9/10，且 2027-01-01 起转向 KiCad 11；老项目或 KiCad 8 需按文档检查兼容性并固定 Release。
- **Python 不是 KiCad 自带的那套**：`ImportError: pcbnew` 是最常见问题。Windows 优先让安装脚本处理，或显式设置 `KICAD_PYTHON` / `PYTHONPATH` 指向 KiCad 安装目录；macOS 必须用 KiCad 自带 Python 建 venv（`--system-site-packages`）。
- **Java 版本**：照搬旧教程装 Java 21 可能起不来 Freerouting 2.6.0，它按源码配置需要 **Java 25**；本机实测 Java 27 也能运行（建议 Java 25 LTS 或 Docker/Podman）。
- **Windows 路径**：JSON 里用双反斜杠或正斜杠；`FREEROUTING_JAR` 默认位置 `~/.kicad-mcp/freerouting.jar` 可覆盖；本机 Windows 10 的 KiCad 自带 Python 路径是 `...\KiCad\10.0\bin\Lib\site-packages`（不是 `dist-packages`），且建议显式设置 `KICAD_PYTHON` 指向专用 `.venv\Scripts\python.exe`。
- **本机实测的两个坑**：① 直接跑 KiCad DRC 时因未重填 GND 铜皮出现 25 个 clearance 错误，`--refill-zones` 后 0 error；② 本机 KiCAD-MCP-Server 未设 `FREEROUTING_JAR`，默认 `~/.kicad-mcp/freerouting.jar` 不存在，直接调 `autoroute` 前要补上。
- **`--mcp_server.stdio=true` 写错位置**：官方明确说必须放命令行参数或环境变量，放 `freerouting.json` 不生效。

### DSN/SES 的固有损失

- **设计规则会丢**：DSN 只携带一部分网络类间距，`.kicad_dru` 的自定义规则、`.kicad_pro` 的最小线宽需要额外传给 Freerouting（KiCAD-MCP-Server 的 `autoroute` 会自动透传，但 Freerouting 2.5 之前不支持读取；`creepage` 等规则只能近似）。
- **导入 SES 会清掉未锁定走线**：KiCAD-MCP-Server 文档提醒，`ImportSpecctraSES` 通常先移除板上未锁定的 track；如果导入失败，不要保存当前内存状态，从磁盘重新打开板子。
- **过孔钻孔、placement 块**：`import_ses` 针对重复 `REF**` 和过孔钻孔做了修正并返回 `placementSkipped` / `viaDrillsRestored`，但仍应把结果和 DRC 报告对一遍；`autoroute` 会直接丢弃 placement 块（headless 不会移动器件）。
- **超时语义不同**：`timeout` 杀掉进程会没有结果；想保留部分结果用 `jobTimeout`（2.4+）或调大预算。布不通时先查规则是否太紧、层数是否不够，再考虑增加 passes。

### 许可、隐私与安全

- **许可证**：Freerouting 和官方 MCP npm 包是 **GPL-3.0-only**；KiCAD-MCP-Server 是 **MIT**；kicad-mcp-pro 是 **AGPL-3.0**；Seeed Studio 项目未声明许可证。二次分发或商用前先确认 GPL/AGPL 义务；本文不构成法律意见。
- **云端上传**：用官方 npx MCP 或公共 API 时，`.dsn`（以及你上传的 `.kicad_dru` / `.kicad_pro`）会发到 `api.freerouting.app`；不要上传客户或未公开设计。优先用本地 JAR 模式或官方 KiCad 插件。
- **遥测**：Freerouting 桌面/CLI 默认开启匿名基础遥测；官方 README 的 `--usage_and_diagnostic_data.basic_telemetry=false` 在本机 v2.6.0 CLI 实测会报 `Unknown settings property`，v2.6.0 的 `freerouting.json` 里有 `usage_and_diagnostic_data.disable_analytics` 字段；更稳妥的是配合本地/离线配置（如本机 MCP 的 `--feature_flags.offline_mode=true`）并在防火墙层限制出站，扩展遥测默认关闭。具体以所用版本源码为准。
- **API Key 与 Beta**：公共 API 仍标注 beta，接口可能变；Key 申请每周人工审核；不要把 Key 写进仓库或截图。
- **AI 改文件**：KiCAD-MCP-Server 的免责声明强调不保证生成的设计/制造文件正确，硬件损坏/打样损失自负。务必保留快照、先跑 ERC/DRC、人工复核关键网络和电源；审查场景用 `KICAD_MCP_OPERATING_MODE=readonly`。
- **工具数量与上下文**：KiCAD-MCP-Server 注册了 260+ 个工具（README 写 264；本机 v2.10.0 日志显示 263），所有工具 schema 都会发给客户端，很占上下文；用 `KICAD_MCP_TOOLBOXES=core` 可以降到 37 个核心工具（本机日志已确认），或按需启用特定 toolbox。官方 MCP 也可以用 `autoroute_board` 单轮工具减少来回调用和 token。
- **本地 MCP 端口安全**：本机 `freerouting` 本地 MCP 启动后会开放 `127.0.0.1:37864`（API）与 `127.0.0.1:37964`（MCP），日志明确提示 MCP 认证被禁用；只在本机回环使用，不要做端口转发。KiCAD-MCP-Server 也建议用 `KICAD_MCP_OPERATING_MODE=readonly` 约束审查 Agent。
- **自动布线不是终点**：v2.6.0 的项目自报基准中仍有约 10% 板子未完全干净或超时；高速、射频、大电流、安规隔离、散热等仍需要人工布局和规则约束。常见做法是先手动锁关键网络/布线，再用 `routeNets` 或 `ignore_net_classes` 只让自动布线处理剩余部分。

## 七、结论：怎么选

**先定定位**：**KiCAD-MCP-Server 是操作 KiCad 的主入口**（263 个工具覆盖原理图/PCB/布局/器件/DRC/制造导出/查料等，远不止布线）；**FreeRouting / 官方 FreeRouting MCP 是专精自动布线的可选后端**。日常做原理图、布局、DRC、出 Gerber 并不需要 FreeRouting；把自动布线接入 KiCad MCP 只是其中一种提效方式。

1. **想本地、隐私可控、功能完整**（推荐，且本机已实测走通底层流程）：`KiCAD-MCP-Server v2.10.0`（263 工具）+ 本地 `FreeRouting 2.6.0`（Windows 安装版 `%LOCALAPPDATA%\freerouting\`，或 Docker/Java）。本地完全免费、离线、无 API Key：`freerouting` 直接走本地 MCP（32 tools），`kicad` 走 `node dist/index.js` + `KICAD_MCP_TOOLBOXES=core`（37 tools，其他工具按需开 toolbox）；要用 KiCAD-MCP-Server 的内置 `autoroute` 记得设 `FREEROUTING_JAR` 指向本地 jar。本机已验证 `ExportSpecctraDSN` → 本地 jar 布线 → `ImportSpecctraSES` → `kicad-cli drc`（重填铜皮后 0 error），Agent 端到端工具调用尚未在本机实测；其他非布线工具未逐一实跑。
2. **想快速试用云端布线**：`@freerouting/freerouting-mcp-server` + 申请 API Key，用本机 KiCAD-MCP-Server 负责导出 DSN 和导回 SES；注意设计文件会上传，且有每周审核等待（本次未实测云端 API）。
3. **完全不想装 Java、也不想传云端**：等/用官方 FreeRouting KiCad 插件（PCM 或 SNAPSHOT），走 IPC 直接布线；它不提供 MCP，但和 AI 无关时最省事（本次未在 PCM 实测）。
4. 无论哪条路线，都先备份工程、设置好 KiCad 规则、把自动布线当作草稿，最后一定重填铜皮并跑 DRC 再人工审查；本机实测 Freerouting 返回 `0 violations` 时，KiCad DRC 仍查出 25 个与 GND 填充区相关的 clearance 错误，重填后才是 0 error。

## 参考来源

- [FreeRouting 主仓库](https://github.com/freerouting/freerouting)（GPL-3.0，v2.6.0 Releases）
- [Freerouting MCP Guide](https://github.com/freerouting/freerouting/blob/master/docs/API/MCP.md) 与 [Freerouting API v1 文档](https://github.com/freerouting/freerouting/blob/master/docs/API/API_v1.md)
- [@freerouting/freerouting-mcp-server on npm](https://www.npmjs.com/package/@freerouting/freerouting-mcp-server)（2.6.0，GPL-3.0-only）
- [FreeRouting KiCad 集成说明](https://github.com/freerouting/freerouting/blob/master/integrations/KiCad/README.md)
- [mixelpixx/KiCAD-MCP-Server](https://github.com/mixelpixx/KiCAD-MCP-Server)（MIT，v2.10.0）及其 [Freerouting Integration Guide](https://github.com/mixelpixx/KiCAD-MCP-Server/blob/main/docs/FREEROUTING_GUIDE.md)
- 其他 KiCad MCP 项目：[lamaalrajih/kicad-mcp](https://github.com/lamaalrajih/kicad-mcp)、[oaslananka/kicad-mcp-pro](https://github.com/oaslananka/kicad-mcp-pro)、[Seeed-Studio/kicad-mcp-server](https://github.com/Seeed-Studio/kicad-mcp-server)、[claynicholson/copper-kicad-mcp](https://github.com/claynicholson/copper-kicad-mcp)、[salitronic/eda-agent](https://github.com/salitronic/eda-agent)
- 公开 API 状态核实时返回 `{"status":"OK"}`：<https://api.freerouting.app/v1/system/status>
