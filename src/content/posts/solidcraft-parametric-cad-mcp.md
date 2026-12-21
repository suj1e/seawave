---
title: Solidcraft 指南：开源参数化 CAD 与 MCP 配置实操
pubDatetime: 2026-12-21T18:00:00+08:00
description: Solidcraft 是什么、和传统 CAD 的区别、桌面/浏览器/CLI/MCP 四种入口、在 Magpie 中配置官方 MCP 的步骤，以及用 JSON 命令脚本建一个参数化带沉头孔板件的完整实操与踩坑。
tags:
  - Solidcraft
  - CAD
  - MCP
  - AI
  - 参数化
featured: false
draft: false
---

如果你想用**写脚本/让 AI Agent 调工具**的方式做参数化 3D CAD，而不是在图形界面里一层层点草图，Solidcraft 值得放进工具箱。它是用 Rust 写的开源参数化 3D CAD（许可证 MIT OR Apache-2.0），同时提供桌面应用、浏览器版、无头 CLI 和官方 MCP server；**所有建模操作都统一成一套 JSON 命令**，MCP 工具只是这套命令的入口。官方 MCP 走本机 stdio，不需要账号、API Key、许可证或云端服务。

本文基于本机只读核实：`solidcraft-cli 0.68.0`、Magpie 中已配置的 `solidcraft` 条目（stdio，启用给 Claude Code / Codex / omp / Pi，`local=true`），以及通过 Magpie 网关调用 `inspect_design` 成功的记录；命令语义与示例来自该版本内置的官方 Agent 指南（`solidcraft-cli skill`）和 [Solidcraft 官方文档](https://docs.solidcraft.io/)。未逐一实跑的能力会单独标注。

## 一、Solidcraft 是什么

- **定位**：开源参数化 3D CAD，核心用 Rust 实现；设计保存为 `.sc` 文件，建模历史是一条可回放的特征时间线（timeline）。
- **四种入口**：
  1. **桌面应用**：Windows / macOS / Linux（安装包、AppImage、apt、Flatpak、Snap 等，详见官方 Getting started）。
  2. **浏览器版**：官方文档提供 Web 入口（本次未实测浏览器端）。
  3. **无头 CLI**：`solidcraft-cli`，可以 `eval` / `run` / `snapshot` / `export`，适合脚本化与 CI。
  4. **MCP server**：`solidcraft-cli mcp`（或 `uvx solidcraft mcp`），以 stdio 方式给 AI Agent 提供建模、检查、截图、导出能力。
- **命令模型**：不是“一个功能一个 API”，而是统一命令目录。草图、实体特征、布尔、阵列、测量、导出等都是 JSON 命令（如 `solid.box`、`sketch.rectangle.center`、`solid.extrude`、`solid.hole`、`file.export`），可以通过 `find_commands` / `call_command` / `batch` / `run_script` 调用。
- **完全本地**：官方 MCP 只启动本机进程，不需要登录或云端渲染；这对未公开的硬件/结构设计更友好。

### 和传统 CAD 的差异

| 维度 | 传统桌面 CAD（常见形态） | Solidcraft |
| --- | --- | --- |
| 交互方式 | 鼠标点草图、拉特征、树形历史 | 同一套 JSON 命令；桌面 GUI、CLI、MCP 共用 |
| 参数化 | 支持，但改参数/批量变体常靠手动或专用脚本 | 参数是表达式（可带单位），`parameters.change` / `--param` 可直接改值重建 |
| 自动化/版本化 | 二进制工程文件，diff 困难 | `.sc` 可用 `solidcraft-cli textconv` 转文本做 git diff；命令脚本本身就是可读文本 |
| AI 协作 | 一般需要 GUI 自动化或专用插件 | 官方 MCP 直接暴露命令目录、批量执行、测量、拓扑、截图、脚本校验 |
| 成熟度/生态 | 多年积累，装配/工程图/导入格式齐全 | 较新的开源项目（本机 0.68.0）；基础零件/特征/导出已可用，但复杂装配、工程图、第三方格式覆盖不如成熟商业 CAD，动手前先确认你的场景 |

> 提醒：Solidcraft 不是“替代所有 CAD”的定位。它最适合**参数化零件、支架、外壳、板件、需要脚本批量生成/改参数的模型**，以及让 AI Agent 在可验证的数值闭环里建模。

## 二、安装与入口

### 2.1 桌面 / 浏览器

- 桌面安装包、各平台安装说明见 [官方 Getting started](https://docs.solidcraft.io/guide/getting-started.html) 和 [GitHub Releases](https://github.com/tangency-labs/solidcraft/releases)。
- 官方仓库：[tangency-labs/solidcraft](https://github.com/tangency-labs/solidcraft)。
- 桌面应用内也可以直接和 AI 对话，或通过 `--connect` 让 MCP 驱动当前打开的桌面会话（本次未实测桌面桥接，仅核实帮助文本存在 `--connect` 选项）。

### 2.2 CLI

本机实测版本为 **`solidcraft-cli 0.68.0`**。常用入口：

```bash
solidcraft-cli --version
solidcraft-cli --help
solidcraft-cli commands --id solid.extrude      # 查单个命令的参数 schema
solidcraft-cli skill                            # 列出内置 Agent 指南
solidcraft-cli skill solidcraft-modeling        # 打印建模指南
solidcraft-cli eval plate.json                  # 运行并测量，不写文件
solidcraft-cli run plate.json --out plate.step --save plate.sc
```

`run` 支持从脚本或已有设计运行，按 `--out` 扩展名导出（`.step`、`.stl`、`.3mf`、`.obj` 等，具体以当前版本帮助为准），`--save` 保存 `.sc`；`snapshot` 可输出 PNG 预览；`--param NAME=EXPR` 可在不改文件的情况下改参数重跑。

### 2.3 MCP server

官方 MCP 是 stdio 进程：

```bash
solidcraft-cli mcp
# 或通过 uvx（不依赖全局安装 CLI）
uvx solidcraft mcp
```

官方还提供 `solidcraft-cli mcp setup [--dry-run] [--client opencode|claude-desktop|claude-code|cursor]`，可以把 `solidcraft` 条目写入已安装的 AI 客户端配置（`--live` 额外加一个连接运行中桌面应用的 `solidcraft-live`）。本机选择的是**在 Magpie 里统一配置**，没有用 `mcp setup` 改各客户端；`mcp setup` 仅从 `--help` 核实存在，未实跑。

MCP 常用选项（来自 0.68.0 `mcp --help`）：

- `--headless`：无头模式；`--in <design.sc|script.json>`：启动时加载设计或脚本。
- `--connect 127.0.0.1:PORT [--token T]`：连接正在运行的桌面应用。
- `--allow-path DIR` / `--allow-any-path` / `--require-allow-path`：限制或放开文件路径访问。
- `--http 127.0.0.1:PORT [--http-token-file FILE]`：可选的本机 Streamable HTTP 模式（只允许回环地址，需要 Bearer token）；默认 stdio 不需要。
- `--all-tools`：`tools/list` 列出全部工具；默认只列核心工具。

## 三、在 Magpie 里配置 Solidcraft MCP

在 Magpie 的 MCP 面板新建条目：

- **名称**：`solidcraft`
- **运行方式**：命令（stdio）
- **命令**：`<SolidCraft 安装目录>/solidcraft-cli.exe`（Linux/macOS 为 `solidcraft-cli`）；如果不想依赖本地安装，也可用命令 `uvx`、参数 `solidcraft mcp`
- **参数**：`mcp`（如需无头/加载设计，可加 `--headless --in <设计文件>`）
- **环境变量**：默认留空；不需要 API Key
- **Agent**：勾选需要使用的 Agent（本机为 Claude Code / Codex / omp / Pi 全部启用）
- **local**：保持本地进程（本机条目为 `local=true`）；不需要云端路由

等价的通用 MCP 配置（给支持标准 stdio 配置的客户端）：

```json
{
  "mcpServers": {
    "solidcraft": {
      "command": "solidcraft-cli",
      "args": ["mcp"]
    }
  }
}
```

Windows 上命令写 `solidcraft-cli.exe` 的完整路径，路径建议用正斜杠 `/` 避免转义；`uvx` 方式则为 `"command": "uvx", "args": ["solidcraft", "mcp"]`。改完 Magpie 配置后新开 Agent 会话或重载 MCP 连接。

**本机验证**：通过 Magpie 网关调用 `inspect_design` 成功返回设计状态；`solidcraft-cli --version` 返回 `0.68.0`。其余工具（如 `run_script`、`screenshot`）本次未逐一经 Magpie 实跑，下面示例以 CLI 与官方内置指南为准。

## 四、工具与命令模型

### 4.1 默认的 10 个核心工具

stdio 的 `tools/list` 默认给出这些核心工具（其他工具仍可按名称调用，`--all-tools` 才全部列出）：

| 工具 | 作用 |
| --- | --- |
| `find_commands` | 按关键词查命令目录（不要拉全量列表，超过 100 KB） |
| `call_command` | 调用单个引擎命令：`{"id":"solid.box","params":{...}}`（注意键名是 `id`） |
| `batch` | 一次提交多步命令，all-or-nothing；可带 `report: true` 看每步变化 |
| `run_script` | 执行一段 TypeScript 程序，内部调用同一批命令，支持循环、计算、`expect`/`check`，失败回滚 |
| `inspect_design` | 查看当前设计概况、时间线错误/警告、测量与草图信息 |
| `measure` | 测量所有或指定 body 的体积、包围盒、面数等 |
| `body_topology` | 查询 body 的面/边/圆柱信息，供拾取边或检查孔位 |
| `screenshot` | 渲染模型截图（可指定视角、宽高、标签、剖切等） |
| `pending` | 查看待处理/未完成的交互状态（用于桌面桥接场景） |
| `skill_reference` | 读取内置 Agent 指南（建模、编辑、检查、钣金、机构、报错等） |

补充：引擎命令（带点的名字，如 `solid.box`、`timeline.edit`、`inspect.measure`）**不是 MCP 工具名**，要经 `call_command`、`batch` 或 `run_script` 调用；`execute` 工具用 `command` 键，`call_command` 用 `id` 键，别混。

### 4.2 JSON 命令脚本的形状

```json
{
  "commands": [
    { "command": "sketch.create", "params": { "plane": "XY" } },
    { "command": "sketch.rectangle.two_point", "params": { "p0": [0, 0], "p1": [40, 30] } },
    { "command": "sketch.finish", "params": {} },
    { "command": "solid.extrude", "params": { "distance": 20 } },
    { "command": "solid.fillet", "params": { "edges": [[0, 0, 10]], "radius": 3 } }
  ]
}
```

约定：

- 长度单位默认 **mm**，角度默认度；支持带单位后缀（`"1 in"`、`"30 deg"`）。
- 参数是表达式：`"w/2 - wall - 6"` 这类字段会随参数变化；纯数字不会自动跟随参数。
- 草图坐标系：`XY` 平面草图 x→+X、y→+Y、法向 +Z；`XZ` 平面草图 y 对应 **-Z**；`YZ` 平面草图 x→+Y、y→+Z、法向 +X。
- 批量执行是原子的：失败会回滚，并按 `failed.index` / `failed.error` 指出出错步骤；先修复再整批重发。
- 草图 id 有规律（`l1`、`c1`、`p1` 等），同批后续步骤可引用；但表达式坐标可能额外产生点，稳妥做法是读返回的 `created`。

## 五、上手示例：参数化带 4 个沉头孔的板

下面直接使用 Solidcraft 内置建模指南里的 CI 验证示例（80×50×6 mm 板，四角 R5 圆角，4 个 M3 级沉头孔，参数为 `L/W/T/inset`），可以存成 `plate.json` 用 CLI 跑，也可以作为 `batch` 的命令列表经 MCP 提交：

```json
{
  "commands": [
    {"command": "parameters.add", "params": {"name": "L", "expression": "80 mm"}},
    {"command": "parameters.add", "params": {"name": "W", "expression": "50 mm"}},
    {"command": "parameters.add", "params": {"name": "T", "expression": "6 mm"}},
    {"command": "parameters.add", "params": {"name": "inset", "expression": "8 mm"}},
    {"command": "sketch.create", "params": {"plane": "XY", "name": "PlateSketch"}},
    {"command": "sketch.draw.dimensioned", "params": {
      "command": "sketch.rectangle.center",
      "params": {"center": [0, 0], "corner": [40, 25]},
      "dimensions": {"width": "L", "height": "W"}
    }},
    {"command": "sketch.finish", "params": {}},
    {"command": "solid.extrude", "params": {"distance": "T", "name": "Plate"}},
    {"command": "solid.fillet", "params": {
      "edges": [[40, 25, 3], [-40, 25, 3], [40, -25, 3], [-40, -25, 3]],
      "radius": 5, "name": "Corners"
    }},
    {"command": "sketch.create", "params": {"plane": "XY", "name": "HolePts", "offset": "T"}},
    {"command": "sketch.point", "params": {"point": [32, 17]}},
    {"command": "sketch.dimension", "params": {"entities": ["origin", "p1"], "type": "horizontal", "value": "L/2 - inset"}},
    {"command": "sketch.dimension", "params": {"entities": ["origin", "p1"], "type": "vertical", "value": "W/2 - inset"}},
    {"command": "sketch.finish", "params": {}},
    {"command": "solid.hole", "params": {
      "sketch": "HolePts", "diameter": 3.4, "type": "counterbore",
      "cb_diameter": 6.5, "cb_depth": 3.3, "name": "Hole"
    }},
    {"command": "solid.pattern.rectangular", "params": {
      "features": ["Hole"], "dir1": [-1, 0, 0], "count1": 2, "spacing1": "L - 2*inset",
      "dir2": [0, -1, 0], "count2": 2, "spacing2": "W - 2*inset", "name": "Holes"
    }}
  ]
}
```

运行与验证：

```bash
solidcraft-cli eval plate.json
solidcraft-cli run plate.json --out plate.step --save plate.sc
solidcraft-cli run --in plate.sc --param L=120 --out plate-long.step
solidcraft-cli snapshot --in plate.sc --out plate.png --view iso
```

官方给出的预期数值（内置指南中由 CI 校验）：

- 原尺寸（L=80）：总体积约 **23335.2 mm³**，**22 个面**；
- 把 `L` 改成 120 mm 后：体积约 **35335.2 mm³**，孔仍保持在四角（由表达式和尺寸约束跟随）。

几个关键点：

- **先写检查再建模**：把关键尺寸、孔数、孔位、壁厚、体积/重量预算写成预期值；用 `eval`/`measure` 对照，不要只看“命令返回成功”。
- **孔位用表达式**：孔草图用 `L/2 - inset`、`W/2 - inset` 约束，改 `L` 后孔跟着走；`solid.pattern.rectangular` 的 `spacing1` 也写成表达式。
- **圆角拾取边用边中点**：`solid.fillet`/`solid.chamfer` 的 `edges` 要传边内部的点（通常是中点），不能传三条边交汇的角点。
- **导出**：`file.export`（MCP）或 CLI `--out` 按扩展名写 `.step`（CAD）、`.stl`/`.3mf`（打印）、`.urdf`（带关节装配，用于机器人仿真，需确认你的版本支持）。保存设计用 `.sc`。

### 用 TypeScript 脚本处理循环和计算

如果孔位要算三角函数、要循环打一圈螺栓孔，用 MCP 的 `run_script`（TypeScript，命令即函数，支持 `expect` 与 `check`）比手写几十步 `batch` 更省 token、更不易错。官方指南里的法兰示例：

```ts
const R = 40, t = 10, bolt = 6.6, pcd = 60, n = 6;
solid.cylinder({ diameter: 2 * R, height: t, base: [0, 0, 0], name: "Flange" },
  { expect: { bodies: 1, volume_mm3: Math.PI * R * R * t } });
let volume = Math.PI * R * R * t;
for (let i = 0; i < n; i++) {
  const a = (2 * Math.PI * i) / n;
  volume -= Math.PI * Math.pow(bolt / 2, 2) * t;
  solid.hole({ position: [(pcd / 2) * Math.cos(a), (pcd / 2) * Math.sin(a), t], diameter: bolt, name: `Bolt${i + 1}` },
    { expect: { volume_mm3: volume } });
}
inspect.holes({}).holes.length
```

脚本运行在沙箱里（无文件/网络/时钟/随机数），`**` 需改写为 `Math.pow`；任何一步期望不满足或把设计变无效，整段回滚。`dry_run: true` 可以先试跑不保留。

## 六、AI Agent 协作流程

官方内置的 `solidcraft-modeling` 指南已经给出一条比较稳的闭环，实践时可以直接让 Agent 按这个顺序做：

1. **读指南**：先调用 `skill_reference {"skill":"solidcraft-modeling"}`（建模前至少读 `reference.md`，复杂循环读 `code-mode.md`）。命令行下对应 `solidcraft-cli skill solidcraft-modeling reference.md`。
2. **看现场**：`inspect_design {"measure":false,"sketches":false}`，确认是空设计、已有时间线还是连接着用户桌面应用；有未保存内容时不要随便 `file.new`。
3. **先算数再建模**：写出参数、放置位置（尽量以原点为中心）、每个特征用到的世界坐标、以及必须通过的检查值（包围盒、孔径、孔位、壁厚、体积/质量）。
4. **分阶段建**：`batch` 按“参数/草图/首特征 → 圆角/抽壳 → 孔/切除/阵列”分批；`batch` 是原子的，失败看 `failed.index`；单步修改用 `call_command`；循环/计算用 `run_script`。
5. **每阶段验证**：`measure` 看尺寸/体积，`body_topology` 查圆柱孔位，`inspect_design` 看时间线错误/警告；多实体配合还要跑干涉检查（`inspect.interference`）。截图只能看外观，**不能用截图判断配合/间隙**。
6. **参数回归**：用 `set_parameter` 或 `check_parameters` 试改参数，确认 `errors: []`、包围盒/孔位按预期移动；批量比较用 `inspect.parameter_variants`。
7. **保存与导出**：`file.save` 写 `.sc`，`file.export` 写 `.step` / `.3mf` / `.stl` / `.urdf`；打印前用 `body.print_face` 标记底面，导出时 `lay_on_print_faces: true`。

这套流程的好处是：每一步都有可核对的数字，Agent 不容易在“看起来差不多”的错误模型上继续叠加。

## 七、坑与限制

### 命令与建模坑（来自 0.68.0 内置指南）

- **键名容易写错**：`call_command` 用 `id`，`execute` 用 `command`；`batch` 每步是 `{"command": "...", "params": {...}}`；`measure` 没有 `bodies` 参数，指定单个 body 用 `{"body": "Body1"}`。
- **基本体参数**：`solid.box` 用 `length`/`width`/`height` + `corner`（最小角）或 `center`（三维质心）；`solid.cylinder` 用 `base`（底面圆心），没有 `center`/`position`；布尔合并用 `solid.combine`。
- **改已有特征**：`set_parameter` 只改用户参数；改特征字段用 `timeline.inspect` 看存储字段名，再 `timeline.edit {"feature": ..., "set": {...}}`（例如 Cylinder 存 `radius` 而不是 `diameter`）。
- **边/面拾取**：圆角/倒角传边中点，不要传角点；面可以用 `body_topology` 给出的名字（如 `F1:+z`）而不是坐标。
- **建模顺序**：先给外轮廓倒圆角再抽壳，抽壳才能跟随圆角；但抽壳要移除的面的边缘、或两个曲面相接的圆角，要放到抽壳之后（曲面相接处抽壳会失败）。
- **命名唯一**：草图和特征不要重名，否则按名字引用会有歧义；`body.rename` 可以改实体名。
- **参数化位置**：纯数字坐标不会跟随参数；要用表达式字段、尺寸约束或 `references` 绑定到边/面。
- **导出细节**：3D 打印件按模型摆放方向导出，不标记打印面就可能不是平躺；STL/3MF 网格质量由 `--quality` / `--chord` 控制，精细公差会增大文件与耗时。

### MCP 与工程限制

- **本地 stdio 为主**：默认 MCP 是本机进程，不提供云端服务；文件访问可用 `--allow-path` 等参数收紧，重要设计先纳入 Git（`.sc` 配合 `textconv`）。
- **MCP 超时/大输出**：复杂建模不要一次让 Agent 拉全量命令列表或全量 `body_topology`（指南提示全量拓扑可能 25–45 KB）；用 `find_commands {"query": "..."}` 和过滤条件。
- **版本迭代**：Solidcraft 迭代较快，本文基于本机 0.68.0；命令参数、工具列表、导出格式以 `solidcraft-cli commands --id ...` 与官方文档/Release 为准。
- **未实测项**：本文没有逐一实跑全部 MCP 工具、桌面应用桥接（`--connect`/`--live`）、浏览器版、HTTP 模式和各类装配/工程图/钣金能力；示例中的体积数值来自官方内置指南的 CI 预期，本地 CLI 仅核实了版本、帮助与 `inspect_design` 经 Magpie 网关调用。涉及生产件时请按自己的关键尺寸做 `eval`/`measure` 与干涉检查。

## 八、参考

- [Solidcraft 官方文档](https://docs.solidcraft.io/)
- [Solidcraft GitHub 仓库（tangency-labs/solidcraft）](https://github.com/tangency-labs/solidcraft) · [Releases](https://github.com/tangency-labs/solidcraft/releases)
- [Getting started](https://docs.solidcraft.io/guide/getting-started.html)
- [命令参考](https://docs.solidcraft.io/reference/commands.html)
- [Python API 文档（solidcraft 包）](https://github.com/tangency-labs/solidcraft/blob/main/docs/python-api.md)
