# Seawave

Seawave 是一个个人文章分享博客，记录 AI 工具、创作流程与工程实践中的想法和笔记。

站点是一个纯静态的 Astro 博客，推送到 `main` 分支后由 GitHub Actions 自动构建并发布。

## 主题来源与许可

本项目使用了开源 Astro 博客主题 **Fuwari**：

- 上游仓库：<https://github.com/saicaca/fuwari>
- 许可证：MIT（见仓库根目录 `LICENSE`，版权归原作者 saicaca 所有）
- 本项目基于上游提交 `6d39b0d`（2025-12-12）接入，使用其官方 `pnpm` 依赖与构建方式，未修改主题核心组件；仅做了必要的站点配置与内容适配：
  - `src/config.ts`：站点标题、副标题、中文界面、主题色、导航、个人资料、图标与头像
  - `astro.config.mjs`：站点地址
  - `tailwind.config.cjs`：补充中文系统字体回退
  - `src/content/posts/` 与 `src/content/spec/about.md`：本站文章与关于页
  - `public/`：站点图标、头像与文章配图

主题自带功能：响应式布局、亮 / 暗色模式、站内搜索（Pagefind）、归档（按分类 / 标签筛选）、文章目录（TOC）、RSS、代码块增强（Expressive Code）、图片查看（PhotoSwipe）、KaTeX 数学公式等。

## 新增一篇文章

1. 在 `src/content/posts/` 下新建 Markdown 文件，**文件名就是文章链接的 slug**，例如 `my-first-trip.md` → `/posts/my-first-trip/`（建议使用英文、数字和短横线）。
2. 写入 front matter：

   ```yaml
   ---
   title: 文章标题
   published: 2026-12-20T10:00:00+08:00
   description: 一句话摘要（可选）
   tags:
     - AI
   category: AI
   draft: false
   ---
   ```

   - `published` 用于排序（新的在前）
   - `category` 是文章分类，`tags` 是标签，会显示在归档页和文章页
   - `draft: true` 的文章不会在生产构建中发布
   - 可选 `updated`（更新日期）、`image`（封面图）

3. 正文直接写 Markdown；配图放到 `public/images/` 下，在文中用绝对路径引用：

   ```markdown
   ![图片说明](/images/example.png)
   ```

4. 提交并推送到 `main`：

   ```bash
   git add src/content/posts/ public/images/
   git commit -m "post: 文章标题"
   git push origin main
   ```

5. GitHub Actions 会自动构建并发布（约 1–2 分钟）。在仓库 **Actions** 页面查看构建进度，完成后刷新站点即可看到新文章。

也可以使用主题自带脚本创建文章骨架：

```bash
pnpm new-post my-first-trip
```

## 本地开发

需要 Node.js >= 20 与 pnpm >= 9。

```bash
pnpm install       # 安装依赖
pnpm dev           # 本地预览 http://localhost:4321
pnpm build         # 构建到 dist/（含 Pagefind 搜索索引）
pnpm preview       # 预览构建结果
```

## 目录结构

```
.
├── .github/workflows/deploy.yml   # push main → pnpm build → 发布
├── astro.config.mjs               # Astro 配置
├── src/
│   ├── config.ts                  # 站点配置（标题、导航、资料、主题色）
│   ├── content/
│   │   ├── posts/                 # 文章（Markdown）
│   │   └── spec/about.md          # 关于页
│   ├── components/ layouts/ pages/ styles/ utils/ ...
├── public/
│   ├── favicon.svg                # 站点图标
│   ├── avatar.svg                 # 头像
│   └── images/                    # 文章配图
└── package.json / pnpm-lock.yaml
```
