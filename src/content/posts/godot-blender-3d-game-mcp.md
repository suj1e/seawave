---
title: Godot + Blender 做 3D 游戏的方案与 MCP 配置
pubDatetime: 2026-12-21T10:00:00+08:00
description: 用 Blender 5.3 建模、Godot 4.8 组装与运行 3D 游戏，并把 Blender MCP 与 Godot AI MCP 统一收进 Magpie：配置命令、自动连接流程、实测边界，以及一个真实项目 RACER3D 的分工示例。
tags:
  - Godot
  - Blender
  - MCP
  - 3D
  - AI
  - gdext
featured: false
draft: false
---

把 Blender 和 Godot 接进同一套 AI 工作流，关键不是“让 AI 一句话做出游戏”，而是把**资产生产**（Blender）和**引擎内组装/脚本/场景操作**（Godot）拆成两条可控的链路，再用统一的 MCP 面板交给 Agent 调用。本文基于本机真实环境核实：Godot 4.8、Blender 5.3.1、Blender Lab MCP 扩展 v1.0.3、`godot-ai` 4.6.2，以及 Magpie 的 MCP 配置面板；同时引用同机实测记录与一个完整项目 [RACER3D / GT Sprint](https://github.com/suj1e/racer3d) 作为分工示例。文中只保留通用路径占位符，实际使用时替换成自己的安装目录。

## 一、整体方案：两条 MCP 链路 + 一个引擎闭环

```txt
                    ┌─────────────────────────────┐
                    │  AI Agent（经 Magpie MCP）   │
                    └──────────┬──────────────────┘
             ┌─────────────────┴─────────────────┐
             │                                   │
   ┌─────────▼──────────┐              ┌─────────▼──────────┐
   │ blender (stdio)    │              │ godot-ai (stdio)   │
   │ blender-mcp v1.0.3 │              │ godot-ai 4.6.2     │
   └─────────┬──────────┘              └─────────┬──────────┘
             │ TCP localhost:9876              │ 8642 (MCP/HTTP) + 9500 (WS)
   ┌─────────▼──────────┐              ┌─────────▼──────────┐
   │ Blender 5.3.1      │              │ Godot 4.8 编辑器    │
   │ MCP 扩展（Add-on） │              │ addons/godot_ai     │
   └─────────┬──────────┘              └─────────┬──────────┘
             │ .blend / .glb（glTF 2.0）          │ 场景 / 脚本 / 资源
             └──────────────► Godot 项目 ◄───────┘
```

职责边界可以先记住三条：

- **Blender MCP**：操作正在运行的 Blender，执行 `bpy` 代码、读写场景、导出资产、渲染预览；它不会启动 Blender，也不能替你安装扩展。
- **Godot AI MCP**：操作正在运行的 Godot 编辑器会话，管理场景/节点/脚本/资源/项目设置/运行测试等；它不会下载或安装 Godot 工程里的 `addons/godot_ai` 插件。
- **Magpie**：只负责统一管理这两条 stdio MCP 的命令、参数、环境变量和「给哪些 Agent 用」，避免在每个 Agent 客户端里各配一遍、配置漂移。

## 二、核实过的本机环境

| 组件 | 版本 / 形态 | 说明 |
| --- | --- | --- |
| Godot | 4.8-stable（Windows x64） | 可执行文件位于 `<Godot 安装目录>/Godot_v4.8-stable_win64.exe`，同目录还有 `_console.exe` |
| Blender | 5.3.1（build 2026-12-08） | 位于 `<Blender 安装目录>/blender.exe` |
| Blender Lab MCP 扩展 | v1.0.3 | 安装在 Blender 用户扩展目录的 `lab_blender_org/mcp`，桥接默认监听 `localhost:9876` |
| `blender-mcp` 服务 | v1.0.3（官方 `lab/blender_mcp` 的 `mcp` 子目录） | 通过 `uv` 以 stdio 方式拉起，转发到 Blender 扩展 |
| Godot AI MCP | `godot-ai` 4.6.2（PyPI / `uvx`） | 47 个 MCP 工具；配套工程插件 `addons/godot_ai` |
| 统一入口 | Magpie MCP 面板 | 本机配置了 `blender` 与 `godot-ai` 两条条目，启用给多个 Agent |

> 说明：本文的配置流程来自本机实测；Blender MCP 的安装与踩坑细节另有一篇[《Blender MCP 配置指南》](/posts/blender-mcp-setup/)可对照。不同版本的扩展/插件/工具数量可能变化，以官方 Release 为准。

## 三、Blender MCP 配置（建模与资产侧）

### 3.1 三步链路

1. **Blender 内装扩展**：`编辑 → 偏好设置 → 获取扩展`，添加 `https://lab.blender.org/` 远程仓库，安装并启用 Blender Lab 的 **MCP** 扩展。需要先在 `偏好设置 → 系统 → 网络` 打开「允许联机访问」，否则扩展仓库和桥接都会报错。
2. **启动桥接**：
   - GUI 模式：保持扩展偏好里的 Auto Start 开启，打开 Blender 后自动监听 `localhost:9876`；也可以点 `Start MCP Bridge Server`。
   - 后台模式（无界面）：必须用 Blender 的 `--command blender_mcp` 子命令并带 `--online-mode`：

     ```powershell
     & '<Blender 安装目录>\blender.exe' `
       --online-mode --background --command blender_mcp --port 9876
     ```

   不要同时让两个 Blender 实例监听 9876。
3. **保存偏好设置**：在偏好设置左下角执行「保存偏好设置」，否则重启后扩展/设置可能丢失。

### 3.2 在 Magpie 里配置

新建 MCP 条目：

- **名称**：`blender`
- **运行方式**：命令（stdio）
- **命令**：`uv --directory <blender_mcp 检出目录>/mcp run blender-mcp`
- **环境变量**：默认留空；如果改过扩展的 Host/Port，再设置 `BLENDER_MCP_HOST` / `BLENDER_MCP_PORT`，且两边必须一致
- **Agent**：勾选需要使用的 Agent（本机为全部）

配置后新开一个 Agent 会话，确认工具列表里出现 blender 工具（官方服务暴露 26 个工具，例如 `execute_blender_code`、`get_objects_summary`、`get_screenshot_of_window_as_image` 等）。验证时可以先在 Blender 内执行一段只读代码：

```python
import bpy
result = {"version": bpy.app.version_string, "scene": bpy.context.scene.name}
```

返回 `5.3.1` 和当前场景名，说明 MCP 请求已经到达运行中的 Blender。

### 3.3 实测踩坑（提前知道能省很多时间）

- **300 秒 socket 超时**：`blender-mcp` 连接 Blender 的超时在源码中是 300 秒。1200×900、96 samples、带毛发和透明翅膀的 Cycles 渲染实测跑了约 7 分钟，MCP 客户端会收到 `Blender connection timed out at 127.0.0.1:9876`，但 Blender 后台仍在继续并最终写出了 PNG。**先检查产物文件**，不要把最终渲染放在 MCP 调用里死等；草稿用低采样/低分辨率，最终渲染改走 Blender CLI 后台。
- **弱沙箱限制**：扩展的弱沙箱禁止 `bpy.ops.wm.read_factory_settings`，改用 `bpy.ops.wm.read_homefile(use_empty=True, use_factory_startup=True)`。
- **中文界面节点名被本地化**：默认节点名是「原理化 BSDF」「材质输出」，按英文名 `nodes.get("Principled BSDF")` 找不到，甚至会误建第二个节点导致渲染全白。稳健做法是按 `node.type`（`BSDF_PRINCIPLED`、`OUTPUT_MATERIAL`、`BACKGROUND`）查找。
- **节点颜色参数**：Emission 等颜色输入不要直接传十六进制字符串，先转成 RGBA 元组。
- **后台模式没有界面**：`--background --command blender_mcp` 可以正常建模/导出/渲染（Cycles CPU），但窗口截图、跳转视图类工具不可用。

## 四、Godot AI MCP 配置（引擎侧）

### 4.1 Magpie 条目

- **名称**：`godot-ai`
- **运行方式**：命令（stdio）
- **命令**：`uvx`
- **参数**：`--from godot-ai==4.6.2 godot-ai attach --port 8642 --ws-port 9500`
- **Agent**：勾选需要使用的 Agent（与 blender 保持一致）

等价命令行是：

```bash
uvx --from godot-ai==4.6.2 godot-ai attach --port 8642 --ws-port 9500
```

`attach` 只负责启动/复用 Python 侧 backend，监听 8642（MCP/HTTP）与 9500（WebSocket），**不会**自动打开 Godot，也不会把插件装进工程。

### 4.2 一次性装插件：`addons/godot_ai`

官方路径是：在 Godot 的 Asset Store 安装 **Godot AI**，或从 [godot-ai Releases](https://github.com/hi-godot/godot-ai/releases) 下载 `godot-ai-v4-plugin.zip`（v4.6.2 实测 sha256 为 `3b47ea42…b9b3`，约 2.96 MB），解压到工程根目录得到 `addons/godot_ai/plugin.cfg`，再在 `Project → Project Settings → Plugins` 启用 Godot AI。

启用后 `project.godot` 里会出现：

```ini
[editor_plugins]

enabled=PackedStringArray("res://addons/godot_ai/plugin.cfg")
```

这一步是**每个工程一次**的前置动作：新建工程或换工程都要重做。实测确认 `godot-ai` CLI、47 个 MCP 工具、官方文档里都没有“自动下载/安装插件”的入口——`editor_reload_plugin` 只能重载已存在的插件，`client_manage` 写的是 AI 客户端的 MCP 配置，不是 Godot 插件。

### 4.3 自动连接流程（实测）

插件装好并启用后，之后的流程全自动：

1. 用 **Godot 4.8 GUI 编辑器**正常打开工程（**不要 `--headless`**，源码里 headless 下插件会打印 `MCP | plugin disabled in headless mode` 并直接返回）。
2. 插件 `_enter_tree` 自动探测 `127.0.0.1:8642` 的 backend：兼容则接管（`adopted external server`），否则自己用 `uvx` 启动。
3. 插件连接 `127.0.0.1:9500` 并自动鉴权，编辑器日志依次出现：

   ```txt
   MCP | using uvx (godot-ai==4.6.2)
   MCP | plugin loaded
   MCP | Probing the configured server endpoint.
   MCP | adopted external server
   MCP | connecting to server (attempt 1)
   MCP | connected to server; authenticating
   MCP | authenticated with server
   ```

4. Agent 侧调用 `session_manage({"op":"list"})` 应看到 `count: 1` 的 session（包含工程名、Godot 版本、插件/服务版本、工程路径、`readiness`）；再用 `editor_state`、`scene_get_hierarchy` 确认能读到当前场景和节点树。

实测在临时工程副本上用 Godot 4.8 打开后，session 自动出现且 `editor_state` 返回 `godot_version: "4.8-stable (official)"`、`readiness: "ready"`；全程没有在 Godot 里点任何按钮，也没有改 Magpie 配置。用 `editor_manage({"op":"quit"})` 退出 Godot 后 session 自动归零。

### 4.4 Godot AI MCP 的工具面

47 个工具覆盖：`session_manage` / `session_activate`、`editor_state` / `editor_reload_plugin` / `editor_manage`、`client_manage`、`project_manage`、`scene_*`（打开/保存/层级/增删节点）、`node_*`、`script_*`、`resource_*`、`ui_*`、`theme_*`、`animation_*`、`material_*`、`particle_*`、`camera_*`、`audio_*`、`tilemap_*`、`gridmap_*`、`navigation_*`、`csg_*`、`signal_*`、`autoload_*`、`input_map_*`、`game_*`、`test_*`、`batch_*`、`custom_*` 等。它适合让 Agent 在编辑器里“看状态、改场景、写脚本、跑测试”，不是打包发布器。

## 五、从建模到游戏：实际工作流

### 5.1 Blender 建模 → glTF/GLB → Godot 场景

1. **在 Blender 里生成/编辑资产**：可以用程序化建模脚本，也可以由 Agent 通过 `execute_blender_code` 迭代几何、材质节点、灯光与相机。建议把“生成脚本”也纳入版本管理，保证可重建。
2. **导出 glTF 2.0（`.glb`）**：只选需要导出的物体，应用修改器（`export_apply=True`），导出材质与贴图，不导出相机/灯光/动画（按项目需要）。参考导出调用：

   ```python
   bpy.ops.export_scene.gltf(
       filepath="<项目路径>/assets/models/model.glb",
       export_format="GLB",
       use_selection=True,
       export_apply=True,
       export_yup=True,
       export_materials="EXPORT",
       export_texcoords=True,
       export_normals=True,
       export_tangents=True,
       export_cameras=False,
       export_lights=False,
       export_animations=False,
   )
   ```

3. **Godot 导入与组装**：把 `.glb` 放进工程（例如 `assets/models/`），执行 `godot --headless --path . --import` 或让编辑器导入；在场景中实例化，添加脚本、碰撞体、物理体、相机、灯光与环境。也可以像 RACER3D 那样由 `main.gd` 在运行时加载 `track.glb` / `car.glb` 并构建场景。
4. **脚本 / 物理 / 渲染**：GDScript 负责玩法与 UI，物理可用 Godot 内置 3D 物理，也可以像 RACER3D 一样用 Rust + godot-rust/gdext 写原生节点承载高频率车辆物理（120 Hz 固定步长）。渲染按目标平台选 Forward+ / Mobile / Compatibility（Web 通常选 `gl_compatibility`）。
5. **导出**：桌面/Web 导出仍建议走 Godot 编辑器或 `--export-release <preset> <output>` CLI，并在 CI 里验证导出产物能启动；MCP 工具面里没有替代平台打包流水线的完整能力。

### 5.2 AI 辅助迭代：MCP 能做与不能做

| 环节 | MCP 能做 | 不能做 / 需要人兜底 |
| --- | --- | --- |
| Blender 建模/材质 | 执行 `bpy` 代码批量生成几何、毛发/曲线、材质节点、灯光、相机；读对象摘要与截图 | 不会替你安装扩展或启动 Blender；弱沙箱有限制；长时间渲染会超时；照片级雕刻/贴图仍要人工或外部资产 |
| 资产导出 | 在 Blender 内执行 glTF 导出并检查文件 | 程序化 Bump 等节点不随 GLB 导出；透明/透射材质要在 Godot 里复核；大资产需自己控制面数与贴图体积 |
| Godot 场景/脚本 | 读写场景树、增删节点、编辑脚本/资源/材质/动画、项目设置、运行测试 | 需要先在目标工程装好并启用 `addons/godot_ai`；必须 GUI 编辑器；不是所有编辑器操作都有对应工具 |
| 物理/玩法 | 写 GDScript、改参数、跑 `test_*`/`game_*` 工具验证 | 复杂原生扩展（Rust/C++/GDExtension）仍要自己编译与排查；MCP 不负责构建工具链 |
| 导出发布 | 辅助改 `export_presets.cfg`、项目设置 | 平台导出模板、签名、安装包、Web 部署流水线仍走 Godot CLI/CI |

### 5.3 实例：RACER3D（GT Sprint）的分工

[RACER3D](https://github.com/suj1e/racer3d) 是一个可玩的 3D 赛车原型，适合用来看“Blender + Godot + 原生扩展”怎么配合（**注意：该项目本身是用程序化 Blender 脚本与 Godot 工程构建的，不是全程由 MCP 驱动；MCP 的自动连接是在临时工程副本上另行实测的**）：

- **Blender 5.3**：`blender/*.py` 程序化生成 GT3 风格赛车与 584.8 m、8 弯的赛道环境，导出 `assets/models/car.glb`（约 8.0 MB，27 材质、7 张贴图）和 `assets/models/track.glb`（约 30.0 MB，42 材质、12 张贴图），并保存 `.blend` 源文件。
- **Godot 4.8（Forward+）**：`scenes/main.tscn` + `scripts/main.gd` 在运行时组装场景、天空/太阳光、相机、HUD、计时与结果界面；工程里同样带有 `addons/godot_ai`。
- **Rust + godot-rust/gdext 0.5.6**：`racer3d_native` 通过 `.gdextension` 加载，负责车辆物理、赛道定位、护栏碰撞、圈速与自动驾驶。这里有一个真实的版本兼容点：gdext 0.5.6 最高只提供 `api-4-7`，编译后由 Godot 4.8 加载运行（启动日志会显示 API v4.7、runtime v4.8），实测正常。
- **经验**：Blender 侧把可重建的生成脚本、贴图、`.blend` 和 `.glb` 一起管理；Godot 侧只消费导出的 `.glb` 与贴图，运行时组装比把所有东西手摆进 `.tscn` 更容易版本化。

## 六、常见问题与边界

- **连接失败先查端口和进程**：Blender 侧 `netstat -ano | findstr 9876` 应看到 `LISTENING`；Godot 侧确认 GUI 编辑器在运行、工程里启用了 `addons/godot_ai`，且 Magpie 的 `godot-ai` backend 已在 8642/9500。
- **Agent 看不到新工具**：改完 Magpie 配置后新开 Agent 会话或重载 MCP 连接。
- **插件按工程安装**：换工程要重新解压/启用 `addons/godot_ai`；不要直接覆盖已有版本，按官方 Update 流程升级。
- **不要用 headless 指望插件自动连**：Godot 插件在 headless 下会主动禁用；自动化测试可用 `godot --headless --path . --import` 或脚本测试，但 MCP 会话需要 GUI 编辑器。
- **长任务与超时**：Blender 的最终渲染、Godot 的长时间导入/导出不要塞进一次 MCP 请求；用草稿参数、后台 CLI 或分步执行，并在超时后先检查产物文件。
- **安全边界**：两个 MCP 本质上都允许在本机执行代码/改工程文件，桥接只监听本机地址，不要暴露到公网；重要工程先提交 Git 或备份，批量删除、覆盖、发布类操作保留人工确认。
- **未验证项**：本文没有逐一实跑 Godot AI MCP 的全部 47 个工具；Blender 扩展的窗口截图类工具只在 GUI 模式下可用，后台模式未验证；其他平台（macOS/Linux）的路径和 Godot 导出模板需按本机调整。

## 七、上手清单

1. 安装 Godot 4.8、Blender 5.3+ 与 `uv`。
2. Blender：打开联机访问 → 添加 `lab.blender.org` 仓库 → 安装并启用 MCP 扩展 → 保存偏好设置 → 启动桥接（GUI 自动或后台 `--online-mode --background --command blender_mcp`）。
3. Godot 工程：解压 `godot-ai-v4-plugin.zip` 到工程根目录，或在 Asset Store 安装，启用 `addons/godot_ai` 插件。
4. Magpie：新增 `blender`（`uv --directory <blender_mcp 检出目录>/mcp run blender-mcp`）和 `godot-ai`（`uvx --from godot-ai==4.6.2 godot-ai attach --port 8642 --ws-port 9500`），勾选 Agent。
5. 验证：Blender 侧执行只读 `bpy` 代码；Godot 侧用 GUI 打开工程，确认日志出现 `authenticated with server`，调用 `session_manage`/`editor_state` 能读到场景。
6. 开始迭代：Blender 生成并导出 `.glb` → Godot 导入组装 → 用 MCP 改场景/脚本并跑测试 → 需要发布时走 Godot CLI/CI 导出。

## 参考

- [Godot 官方文档](https://docs.godotengine.org/) · [Godot 下载](https://godotengine.org/download)
- [Blender 官方下载](https://www.blender.org/download/) · [Blender Lab MCP 文档](https://www.blender.org/lab/mcp-server/) · [Blender Lab MCP 仓库](https://projects.blender.org/lab/blender_mcp)
- [godot-ai（Godot AI MCP）](https://github.com/hi-godot/godot-ai)（Releases 提供 `godot-ai-v4-plugin.zip`）
- [godot-rust / gdext](https://github.com/godot-rust/gdext)
- [glTF 2.0 规范](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html)
- [RACER3D（GT Sprint）](https://github.com/suj1e/racer3d)
