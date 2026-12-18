# Seawave

个人文章分享站点，基于 [Astro](https://astro.build) 静态构建，通过 GitHub Actions 自动部署到 GitHub Pages，访问地址：<https://seawave.beer>。

## 技术栈

- **Astro 7**：现代静态站点框架，默认输出零 JS 的静态 HTML，内置 Markdown 与 Shiki 代码高亮
- **Content Collections**：文章以 Markdown 存放在 `src/content/posts/`，带类型校验的 front matter
- **GitHub Actions + GitHub Pages**：push 到 `main` 自动构建并部署，仓库不提交构建产物
- 响应式样式，支持系统浅色/深色模式

## 网站结构

```
.
├── .github/workflows/deploy.yml   # push main → 构建 → 部署 GitHub Pages
├── astro.config.mjs               # Astro 配置（站点域名、代码高亮主题）
├── package.json
├── public/
│   ├── CNAME                      # 自定义域名：seawave.beer
│   └── favicon.svg
└── src/
    ├── content.config.ts          # 文章集合与 front matter 校验
    ├── content/posts/             # 所有文章（Markdown）
    │   └── welcome.md
    ├── layouts/BaseLayout.astro   # 公共布局（页头/导航/页脚）
    ├── pages/
    │   ├── index.astro            # 首页文章列表
    │   ├── about.astro            # 关于页
    │   └── posts/[...slug].astro  # 文章详情页
    └── styles/global.css          # 全局样式
```

## 如何新增一篇文章并发布

1. 在 `src/content/posts/` 下新建 Markdown 文件，**文件名就是文章 URL**，例如 `my-first-trip.md` → `/posts/my-first-trip/`（建议用英文、数字和短横线）。
2. 文件开头写 front matter：

   ```yaml
   ---
   title: 文章标题
   date: 2026-12-20T10:00:00+08:00
   description: 一句话摘要（可选）
   tags:
     - 随笔
   ---

   正文用 Markdown 写在这里。
   ```

3. 提交并推送到 `main` 分支：

   ```bash
   git add src/content/posts/
   git commit -m "post: 文章标题"
   git push origin main
   ```

4. GitHub Actions 会自动构建并部署（约 1–2 分钟）。在 <https://github.com/suj1e/seawave/actions> 查看进度，完成后刷新 <https://seawave.beer> 即可看到新文章。

> 文章日期用于首页排序（新的在前）。

## 本地开发（可选）

```bash
npm install
npm run dev       # 本地预览 http://localhost:4321
npm run build     # 构建到 dist/
npm run preview   # 预览构建结果
```

## 自定义域名与 DNS

站点使用自定义域名 `seawave.beer`（`public/CNAME` 会随构建输出到 `dist/CNAME`）。域名 DNS 需在注册商处配置：

| 类型 | 主机记录 | 记录值 |
| --- | --- | --- |
| A | `@` | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| CNAME | `www` | `suj1e.github.io` |

（可选）IPv6：

| 类型 | 主机记录 | 记录值 |
| --- | --- | --- |
| AAAA | `@` | `2606:50c0:8000::153` |
| AAAA | `@` | `2606:50c0:8001::153` |
| AAAA | `@` | `2606:50c0:8002::153` |
| AAAA | `@` | `2606:50c0:8003::153` |

> 域名当前 NS 为 `dns27.hichina.com` / `dns28.hichina.com`（阿里云·万网 DNS），请在该域名的 DNS 解析控制台添加以上记录。

验证 DNS（任选其一）：

```bash
dig +short A seawave.beer @8.8.8.8
dig +short CNAME www.seawave.beer @8.8.8.8
# 没有 dig 时：
nslookup -type=A seawave.beer 8.8.8.8
nslookup www.seawave.beer 8.8.8.8
```

解析生效后，GitHub Pages 会自动签发 HTTPS 证书（通常几分钟到几小时）。证书签发后在仓库 **Settings → Pages → Enforce HTTPS** 勾选即可（也可用 API：`gh api -X PUT repos/suj1e/seawave/pages -F https_enforced=true`）。
