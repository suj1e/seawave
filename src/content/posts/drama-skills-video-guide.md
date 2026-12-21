---
title: 用 drama-skills 做视频与短剧：从创意到成片的 AI 导演工作流
pubDatetime: 2026-12-21T20:00:00+08:00
description: zenstory-ai/drama-skills 是 MIT 开源的中文短剧/漫剧 Agent Skill 集：12 个 SKILL.md 加本地 Python 脚本，把剧本、视觉设定、分镜、图/视频提示词、批量生成、剪辑串成一条可检查的流水线。本文讲清怎么装、每一步做什么、哪些阶段免费、哪些需要 API/Key、怎么和 Blender 配合，以及一个 20–30 秒竖屏的最小试玩计划。
tags:
  - AI
  - 短剧
  - 视频
  - Agent Skill
  - MCP
  - 工作流
featured: false
draft: false
---

用 AI 做一支短剧/漫剧，最麻烦的不是“写不出提示词”，而是**流水线没有骨架**：人物设定前后不一致、分镜和剧本对不上、图片/视频素材散落各处、生成接口一调就花钱却不知道结果在哪。`zenstory-ai/drama-skills` 解决的就是这段工程化问题——它不是一个模型，而是一套给 AI Agent 用的**导演工作流技能包**：把“创意 → 剧本 → 视觉设定 → 分镜 → 图/视频提示词 → 批量生成 → 剪辑成片”拆成 12 个技能和一套本地脚本，用标准中文项目目录把文档、素材和检查串起来。

本文基于 2026-12-21 对 [zenstory-ai/drama-skills](https://github.com/zenstory-ai/drama-skills) 仓库 v0.14.2（commit `c424432`，MIT，约 6.0k stars，12 个 skill、37 个测试文件）的只读核查；**没有实跑完整出片流程**，涉及运行结果和外部接口的部分以仓库文档与源码为准，具体以最新版本为准。

## 一、drama-skills 是什么

一句话：**给 Agent 装一个“短剧导演组”，用 Markdown 管创作、用 Python 脚本管校验和外部生成、用 ffmpeg 管成片。**

- **不是纯文档，也不只是 CLI**：包含 12 个标准 `SKILL.md` 技能（支持 Claude Code、Codex、Antigravity、WorkBuddy 等 Agent Skills 宿主），其中 7 个带本地 Python 脚本（共 11 个脚本，核心如 `project_tool.py`、`production_tool.py`、`edit_tool.py`、`provider_adapters.py`、`creator_markdown_check.py`、`dashboard_server.py`）。脚本只用 Python 3.9+ 标准库，没有第三方依赖。
- **没有内置模型，也没有 MCP server**：写剧本、拆分镜、写提示词，靠的是宿主 Agent 自己的大模型；真正调用外部模型生成图片/视频/配音发生在 `short-drama-produce` 阶段，走外部 HTTP 接口。
- **不绑定特定供应商**：提示词支持 Seedance 2.0/2.5/2.6、Kling 4.0/4.5 Preview、MiniMax H3、MAGI-2、HappyWan、Wan 3.0、generic 等写法；内置生成适配器只有 Seedance（火山方舟）、OpenAI GPT Image、MiniMax H3 视频、MiniMax Speech、MiniMax Music。
- **人负责确认，脚本负责执行**：`prepare-batch` 先出整批预览（条数/模型/参数/参考图/输出路径），用户明确确认后写入确认回执，`run-batch` 才真正调用付费接口；可断点续跑、`collect` 找回中断任务。
- **许可证**：MIT（只覆盖仓库原创内容；外部平台/模型文档另有条款）。

## 二、怎么装、怎么触发

### 2.1 依赖

- **Python 3.9+**（脚本纯标准库，不需要 GPU）。
- **ffmpeg / ffprobe**（`short-drama-edit` 剪辑成片、对标拆解都要用；默认硬字幕依赖 `libass`，macOS 可能要用带 libass 的 ffmpeg，如 `ffmpeg-full`）。
- **Node / npm / npx**：仅安装技能和可选的 Remotion 复杂字幕/画面文字叠层；默认 ffmpeg + libass 就能出片。
- 如果要走内置自动生成：外部接口的 API Key 通过环境变量提供（放在项目目录之外，不要提交进仓库）。

### 2.2 安装

官方推荐：

```bash
npx skills add zenstory-ai/drama-skills -y -g
```

也可以手动 clone 后把 12 个技能目录软链到对应宿主的技能目录，例如 `~/.claude/skills/`、`~/.codex/skills/`、`~/.gemini/config/skills/`；ClawHub 也能安装。

官方点名支持的宿主是 **Claude Code、Codex、Antigravity、WorkBuddy**。**pi / omp 未被官方点名**——如果宿主能读取标准 `SKILL.md` 并执行本地 Python 命令，理论上可以手动软链/加载，但属于未实测路径。

### 2.3 触发

- Claude Code / Antigravity 用 `/short-drama`，Codex 用 `$short-drama`，其他宿主用技能名或自然语言。
- 子技能名：`short-drama-write`、`short-drama-assets`、`short-drama-storyboard`、`short-drama-image-prompts`、`short-drama-video-prompts`、`short-drama-produce`、`short-drama-edit`、`short-drama-review` 等；主技能负责编排流程。
- 本地创作台：`/short-drama dashboard` 启动一个只监听 `127.0.0.1` 的 Python 标准库 HTTP 服务，在浏览器里看分镜/节奏/卡片并直接改 Markdown，不是云端服务。

## 三、全流程 step by step

以新项目 `my-drama`、第一集 `EP001` 为例（目录规范来自仓库中文约定）：

```txt
my-drama/
├─ short-drama.json
└─ 剧集/
   └─ EP001/
      ├─ 剧本.md
      ├─ 视觉设定.md
      ├─ 图片提示词.md
      ├─ 分镜.md
      ├─ 视频提示词.md
      ├─ 剪辑单.md
      └─ 制作成果/
         ├─ images/  video/  audio/
         └─ 成片/
```

1. **初始化项目**（`short-drama`）：运行 `project_tool.py init ./my-drama --title "示例短剧" --aspect-ratio 9:16`，生成 `short-drama.json` 与骨架；随后可在对话里调整集数、目标时长、提示词语言、目标视频模型、节奏、制作形态。初始化不一定先写故事。
2. **可选前置**：`short-drama-novel-analyze`（长篇小说抽样快评/章节索引）、`short-drama-breakdown`（拆标杆剧/视频反推）、`short-drama-develop`（分集大纲/导演阐述）。
3. **写剧本**（`short-drama-write`）：产出 `剧集/EP001/剧本.md`。
4. **视觉设定与连戏锁**（`short-drama-assets`）：整理人物、换装、地点、道具、声线、连戏锁锁定词，产出 `视觉设定.md`——这是后面跨镜头保持一致性的核心文档。
5. **图片提示词**（`short-drama-image-prompts`）：写角色设定图、场景/道具、视觉定调帧提示词，产出 `图片提示词.md`（只写文档，不直接出图）。
6. **分镜**（`short-drama-storyboard`）：把剧本拆成镜头，写机位、调度、起止画面、首帧提示词、参考图绑定，产出 `分镜.md`。
7. **视频提示词**（`short-drama-video-prompts`）：按分镜逐镜写 `MOTION-EP001-xxx` 提示词，可选 `GROUP-*` 多镜合生、`MUSIC-*` 配乐提示词，产出 `视频提示词.md`。
8. **批量生成素材**（`short-drama-produce`）：
   - `prepare-batch`：生成整批任务预览（条数、模型、参数、参考图、输出路径）；
   - 用户明确确认后写确认回执（`confirm-batch` 的 `CONFIRM BATCH ...` 确认码）；
   - `run-batch`：调用外部接口，支持断点续跑，`collect` 找回中断任务；
   - 结果落到 `制作成果/images|video|audio/...`。
9. **剪辑成片**（`short-drama-edit`）：写 `剪辑单.md` → `edit_tool.py check --plan-only`（纸面预检）→ `check` → `render`（ffmpeg 裁切、接镜、混音、字幕、响度；复杂画面文字可选 Remotion）→ `verify` 测量；产出 `制作成果/成片/` 下的 MP4。
10. **审查与交付**：`short-drama-review` 审剧本/提示词/成片；`project_tool.py export --manifest` + `verify` 导出带 SHA-256 清单的交付包。本地创作台可随时查看进度和文档。

**产出层级**（先想清楚做到哪一步，能省很多钱）：

- **纯文字阶段**：5 份 Markdown（剧本、视觉设定、图片提示词、分镜、视频提示词），全部本地完成。
- **静态漫剧**：跳过视频提示词，用首帧图 + 配音直接进 `produce`/`edit` 出片。
- **动态短剧**：再生成图片/视频素材。
- **最终成片**：`edit` 用 ffmpeg 真实渲染出 MP4（只要有素材和 ffmpeg/libass，本地就能剪）。

仓库带完整示例 `examples/creator-first/EP001/`（22 镜、约 62 秒、5 份文档），建议先读它和 `docs/comic-drama-workflow.md` 再动手。

## 四、免费能到哪一步，哪些阶段要 API

### 4.1 完全免费 / 本地

- **全部文字创作**：分集大纲、剧本、视觉设定、图片提示词、分镜、视频提示词、审稿、连戏检查、创作台、纸面预检、导出交付包——**0 付费**，只需要宿主模型额度 + Python/ffmpeg。
- **本地剪辑**：只要有图片/音频素材和 ffmpeg（含 libass），`short-drama-edit` 可以在本机剪出 MP4，不需要任何生成 API。

### 4.2 需要外部 API / Key 的内置适配器

| 用途 | 内置适配器 | 需要的配置（环境变量，放项目外） |
| --- | --- | --- |
| 视频生成 | Seedance（火山方舟） | `ARK_API_KEY` + `SEEDANCE_MODEL`（或接入点 ID），默认端点 `https://ark.cn-beijing.volces.com/api/v3`，按 API 计费 |
| 图片生成 | OpenAI GPT Image | `OPENAI_API_KEY`（按官方/账户计费） |
| 视频生成 | MiniMax H3 | `MINIMAX_API_KEY` |
| 配音 | MiniMax Speech | `MINIMAX_API_KEY` |
| 配乐 | MiniMax Music | `MINIMAX_API_KEY` |

注意：仓库里的 `Kling 4.0/4.5 Preview`、Wan 3.0、MAGI-2、HappyWan 等多数是**提示词写法/模型卡**，并不等于内置调用；要自动生成需自己配外置适配器或手动生成。具体环境变量名以仓库当前文档/源码为准。

### 4.3 即梦（Dreamina）在这里是什么角色

- **即梦**是字节的 AI 创作前台（网页/App，可文生图、图生视频，调用 Seedance 等模型）；**Seedance** 是字节的视频生成模型系列。即梦是前台产品，Seedance 是可通过即梦、火山方舟 API 等不同入口调用的模型。
- **drama-skills 没有直接集成即梦**：脚本里没有即梦登录/CLI/API 调用。想用即梦，有两条路：
  1. **手动路线**：在 Agent 里产出分镜和提示词，人工复制到即梦网页生成图片/视频，把素材下载回项目目录——这是“人工在即梦生成”，不是 `short-drama-produce` 自动调用。
  2. **API 路线**：用火山方舟的 Seedance 适配器（`ARK_API_KEY`），接入 `short-drama-produce` 实现批量/断点自动生成。
- 不付费也能做**静态漫剧**：用免费/手动图片（即梦免费额度、Blender 渲染、其他免费图）+ 自己或免费 TTS 配音，按项目路径放进 `制作成果/images|audio/`，写好 `剪辑单.md`，用 `edit_tool.py check --plan-only` → `check` → `render` 本地剪出 MP4，不需要 Seedance API。
- 不付费但想做**动态镜头**：可以跳过内置 API，改用即梦/可灵网页手动生成后下载回收，或直接用 Blender 渲染 3D 片段替代/混合。
- **成本提示**：无法给固定报价，按即梦会员/积分规则或火山方舟当前 API 计费为准；试玩先用 1–2 个 4–5 秒镜头或静态漫剧/单集 6–10 镜，不要一上来整集批量跑。

## 五、怎么和 Blender 结合

先说边界：**drama-skills 仓库里没有任何 Blender / 3D / MCP 集成**（没有 `.blend`/glTF 读写、不调用 Blender MCP、不渲染 3D；“风格化三维”只是提示词里的一种视觉风格）。它不会驱动 Blender，也不管理 3D 工程。

但可以把 Blender（配合 Blender MCP，见本站[《Blender MCP 配置指南》](/posts/blender-mcp-setup/)）当成**外部上游资产/预演工具**，由宿主 Agent 手动衔接：

1. **Blender 出参考图/关键帧**：建模角色三视图、场景空间布局、道具、3D 定妆照或镜头首帧/尾帧，渲染 PNG/JPG 放进项目路径（如 `剧集/EP001/制作成果/images/`），再让 `short-drama-assets` / `short-drama-storyboard` / `short-drama-video-prompts` 把它登记为 `REF-*`（或用 `PLAN-*` 表示外部挂图）。之后的图生视频或生图参考可用这些图约束外貌、造型、空间布局、构图、起止帧等。注意外部接口有单图 30 MB、Base64 合计 64 MB 等限制，自己压体积。
2. **Blender 做 3D 预演/白模/机位**：用 Blender MCP 出低模白模、走位、机位和运镜序列，作为分镜参考或合成背景；补足 drama-skills 只做文字分镜、不做 3D 预演的空白。
3. **Blender 直接渲染动画片段**：让 Blender MCP 建模/绑定/渲染 MP4 或 PNG 序列，落到 `制作成果/video|images/`，再由 `short-drama-edit` 的剪辑单引用（需要对齐上游 `MOTION-*` / `SHOT-*` / `IMG-*` 编号与相对路径，纯外部素材不会自动生成编号），然后用 ffmpeg 加字幕、混音、拼接成片。

**边界提醒**：两者是并列工具，不是原生联动；drama-skills 不能保证 3D 模型/渲染跨镜头一致，仍要靠设定表和文档人工管理；格式/大小要自己压到限制内；不用 Blender 也能跑完整流程。

## 六、最小试玩计划（约 1–2 小时，先零成本）

目标：做一支 **20–30 秒、6–10 镜的 9:16 竖屏短样片**，验证流程而不烧钱。

1. **读示例（10 分钟）**：看 `examples/creator-first/EP001/` 的五份文档和 `docs/comic-drama-workflow.md`。
2. **装环境（10 分钟）**：`npx skills add zenstory-ai/drama-skills -y -g`，确认 Python ≥ 3.9、`ffmpeg -version` / `ffprobe -version` 正常。
3. **跑文字阶段（约 15–40 分钟，0 费用）**：新建 9:16 单集，按 `short-drama` 的 `init` → `short-drama-write` → `short-drama-assets` → `short-drama-image-prompts` → `short-drama-storyboard` 走完，再用 `creator_markdown_check.py` 看硬/软门禁；这一步就把剧本、连戏锁、分镜、提示词全部落盘。
4. **可选：塞一张 Blender 图**：用 Blender MCP 出一张场景白模或角色三视图 PNG 放进项目，验证 `REF-*`/`PLAN-*` 绑定能过检查。
5. **先做静态漫剧**：用免费/手动图片 + TTS（或 MiniMax 1 条配音试水），写 `剪辑单.md`，跑 `edit_tool.py check --plan-only` → `check` → `render`，拿到第一个 MP4。
6. **再试 1 条动态视频**：用 1 条 Seedance API 请求（4–5 秒，`ARK_API_KEY`）或即梦网页手动出 1 个视频镜，验证动态路线和成本，再决定是否整集批量。

## 七、优缺点、坑与许可

**优点**

- MIT 许可，v0.14.2（2026-12-16）且 12 月仍高频提交，CI/测试/示例较全（37 个测试文件，1 个 open issue）。
- 流程覆盖完整：原著分析 → 剧本 → 设定 → 分镜 → 图/视频提示词 → 预览确认后生成 → 剪辑 → 审查/交付。
- 连戏锁、预览确认码、断点续跑、SHA-256 交付清单等工程细节比较规范；不强制绑定单一供应商；纯 Python 标准库脚本 + ffmpeg 易跑，不强制 GPU。
- 免费文字阶段价值高：就算不调用任何付费 API，也能拿到一套结构化、可检查的剧本/分镜/提示词交付物。

**坑与限制**

- **目录/文档命名约束强**：`剧本.md`、`视觉设定.md`、`图片提示词.md`、`分镜.md`、`视频提示词.md`、`剪辑单.md`、`剧集/EP001/`、`制作成果/` 等中文结构需要按规范来；自动化脚本对非标准结构支持有限。
- **外部 API 要钱**：内置生成适配器需要 Key 且按量计费；`prepare-batch` 预览后必须人工确认，不要绕过确认批量跑。
- **ffmpeg 硬字幕依赖 libass**：没有 libass 时字幕烧录会失败；Remotion 复杂字幕/画面文字需要 Node/npm。
- **没有 Blender/MCP/3D 能力**：需要 3D 预演/参考图/片段时，得自己用 Blender 等外部工具接入并对齐编号。
- **中文为主**：有英文文档，但部分规范和提示词/示例偏中文短剧结构；长剧稳定性与大规模批量效果本次未实测。
- **平台时效与安全**：外部接口/模型名/参数可能变化；API Key 放项目外环境变量，不要写进剧本、分镜或 Git 仓库；模型生成内容与素材版权/商用条款需自行确认。

## 八、参考

- [zenstory-ai/drama-skills（GitHub）](https://github.com/zenstory-ai/drama-skills)
- [示例项目 examples/creator-first/EP001](https://github.com/zenstory-ai/drama-skills/tree/main/examples/creator-first/EP001)
- [漫画/漫剧工作流文档 docs/comic-drama-workflow.md](https://github.com/zenstory-ai/drama-skills/blob/main/docs/comic-drama-workflow.md)
- [FFmpeg 官方文档](https://ffmpeg.org/documentation.html)
- 本站：[Blender MCP 配置指南](/posts/blender-mcp-setup/) · [Godot + Blender 做 3D 游戏的方案与 MCP 配置](/posts/godot-blender-3d-game-mcp/)
