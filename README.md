# Seawave

Seawave 是一个个人文章分享博客，记录 AI 工具、创作流程与工程实践中的想法和笔记。

站点是一个纯静态的 Astro 博客，推送到 `main` 分支后由 GitHub Actions 自动构建并发布。

## 主题来源与许可

本项目使用开源 Astro 博客主题 **AstroPaper**：

- 上游仓库：<https://github.com/satnaing/astro-paper>
- 版本：v7.2.1（提交 `217c4e3`）
- 许可证：MIT（见仓库根目录 `LICENSE`，版权归原作者 Sat Naing 所有）
- 技术栈：Astro 7、Tailwind CSS 4、MDX、Pagefind 静态搜索、Shiki 代码高亮

本项目按上游官方方式接入，未重写主题视觉；仅做了必要的站点配置与内容适配：

- `astro-paper.config.ts`：站点标题、描述、语言（zh-CN）、时区、导航/社交链接、每页文章数、搜索、目录
- `astro.config.ts`：站点地址、i18n locale、中文字体回退
- `src/i18n/lang/zh-CN.ts`：中文界面文案
- `src/components/Datetime.astro`：中文日期格式（`YYYY年M月D日`）
- `src/pages/index.astro`：首页标题与中文简介
- `src/utils/og-image.ts`、`src/pages/og.png.ts`、`src/pages/og/about.png.ts`、`src/pages/posts/[...slug]/index.png.ts`：构建期用 satori + sharp 和本地 Noto Sans SC 字体生成中文分享封面（首页/关于页/每篇文章）
- `src/content/posts/` 与 `src/content/pages/about.md`：本站文章与关于页
- `src/assets/fonts/`：自托管 Noto Sans SC（Regular/Bold，OFL-1.1 见 `OFL.txt`）
- `public/`：站点图标、头像、静态兜底分享图与文章配图

主题自带功能：响应式布局、亮 / 暗色模式及手动切换、Pagefind 站内搜索、标签与归档、文章目录（TOC）、上一篇/下一篇、RSS、Sitemap、代码高亮与复制、图片灯箱等。

> 分享封面在构建期动态生成：`/og.png`（首页）、`/og/about.png`（关于页）、每篇文章 `/posts/<slug>/index.png`，均以文章/页面标题和摘要渲染中文，自动跟随标题；`public/default-og.jpg` 保留作静态兜底。中文字体使用仓库内自托管的 [Noto Sans SC](https://github.com/notofonts/noto-cjk)（SIL Open Font License 1.1，见 `src/assets/fonts/OFL.txt`），构建不依赖外部字体下载。

## 新增一篇文章

1. 在 `src/content/posts/` 下新建 Markdown 文件，**文件名就是文章链接的 slug**，例如 `my-first-trip.md` → `/posts/my-first-trip/`（建议使用英文、数字和短横线）。
2. 写入 front matter：

   ```yaml
   ---
   title: 文章标题
   pubDatetime: 2026-12-20T10:00:00+08:00
   description: 一句话摘要
   tags:
     - 随笔
   featured: false
   draft: false
   ---
   ```

   - `pubDatetime` 用于排序（新的在前）
   - `tags` 会生成标签页与归档筛选
   - `featured: true` 会显示在首页「精选文章」，其余显示在「最近文章」
   - `draft: true` 的文章不会发布
   - 可选 `modDatetime`（更新日期）、`ogImage`、`hideToc`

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

## 本地开发

需要 Node.js >= 22.23.4（建议 24）与 pnpm。

```bash
pnpm install       # 安装依赖
pnpm dev           # 本地预览 http://localhost:4321
pnpm build         # 构建到 dist/（含 astro check 与 Pagefind 索引）
pnpm preview       # 预览构建结果
```

## 目录结构

```
.
├── .github/workflows/deploy.yml   # push main → pnpm build → 发布
├── astro-paper.config.ts          # 站点与主题配置
├── astro.config.ts                # Astro 配置（i18n、字体、Markdown）
├── public/
│   ├── favicon.svg / avatar.svg   # 站点图标与头像
│   ├── default-og.jpg             # 默认分享封面（静态兜底）
│   └── images/                    # 文章配图
└── src/
    ├── assets/fonts/              # 自托管 Noto Sans SC（OFL-1.1）
    ├── i18n/lang/zh-CN.ts         # 中文界面文案
    ├── content/
    │   ├── posts/                 # 文章（Markdown / MDX）
    │   └── pages/about.md         # 关于页
    ├── components/ layouts/ pages/ styles/ utils/ ...
```
