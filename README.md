# Seawave

Seawave 是一个清爽的个人文章分享博客，用来记录技术实践、AI 工具和一些想法。

站点使用 [Astro](https://astro.build) 静态构建，文章以 Markdown 存放在仓库中，推送到 `main` 分支后由 GitHub Actions 自动构建并发布。

## 技术栈

- **Astro**：静态站点框架，默认输出零 JS 的静态 HTML，内置 Markdown 与 Shiki 代码高亮
- **Content Collections**：文章放在 `src/content/posts/`，front matter 有类型校验
- **纯 CSS 设计系统**：响应式布局，支持系统浅色 / 深色主题，无额外 UI 依赖
- **GitHub Actions**：push 到 `main` 自动构建并部署

## 目录结构

```
.
├── .github/workflows/deploy.yml   # push main → 构建 → 部署
├── astro.config.mjs               # Astro 配置（站点信息、代码高亮）
├── public/
│   ├── favicon.svg
│   └── images/                    # 文章配图
└── src/
    ├── content.config.ts          # 文章集合与 front matter 校验
    ├── content/posts/             # 所有文章（Markdown）
    ├── layouts/BaseLayout.astro   # 公共布局（页头 / 导航 / 页脚）
    ├── pages/
    │   ├── index.astro            # 首页文章列表与标签筛选
    │   ├── about.astro            # 关于页
    │   └── posts/[...slug].astro  # 文章详情页
    └── styles/global.css          # 全局样式与设计变量
```

## 新增一篇文章

1. 在 `src/content/posts/` 下新建 Markdown 文件，**文件名就是文章 URL**，例如 `my-first-trip.md` → `/posts/my-first-trip/`（建议用英文、数字和短横线）。
2. 文件开头写 front matter：

   ```yaml
   ---
   title: 文章标题
   date: 2026-12-20T10:00:00+08:00
   description: 一句话摘要（可选）
   tags:
     - AI
   ---

   正文用 Markdown 写在这里。
   ```

   `tags` 会显示在文章页，并作为首页标签筛选的分类（例如 `AI`、`公告`）。

3. 配图放到 `public/images/` 下，在 Markdown 中用绝对路径引用，例如 `![说明](/images/example.png)`。
4. 提交并推送到 `main` 分支：

   ```bash
   git add src/content/posts/ public/images/
   git commit -m "post: 文章标题"
   git push origin main
   ```

5. GitHub Actions 会自动构建并发布（约 1–2 分钟）。在仓库的 **Actions** 页面查看进度，完成后刷新站点即可看到新文章。

> 首页按文章日期倒序排列，新文章会排在最前面。

## 本地开发

```bash
npm install
npm run dev       # 本地预览 http://localhost:4321
npm run build     # 构建到 dist/
npm run preview   # 预览构建结果
```
