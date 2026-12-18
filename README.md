# Seawave

个人文章分享站点，基于 GitHub Pages 原生 Jekyll 构建，访问地址：<https://seawave.beer>。

## 网站结构

```
.
├── _config.yml              # 站点配置（标题、描述、域名等）
├── _layouts/                # 页面模板（default / post / page）
├── _posts/                  # 所有文章（Markdown）
├── assets/css/style.css     # 样式
├── index.html               # 首页（文章列表）
├── about.md                 # 关于页
├── CNAME                    # 自定义域名：seawave.beer
└── README.md
```

## 如何新增一篇文章并发布

1. 在 `_posts/` 下新建文件，命名格式：`YYYY-MM-DD-英文短标题.md`（例如 `_posts/2026-12-20-hello-world.md`）。
2. 文件开头写 front matter：

   ```yaml
   ---
   title: 文章标题
   date: 2026-12-20 10:00:00 +0800
   description: 一句话摘要（可选）
   ---

   正文用 Markdown 写在这里。
   ```

3. 提交并推送到 `main` 分支：

   ```bash
   git add _posts/
   git commit -m "post: 文章标题"
   git push origin main
   ```

4. 等 1–2 分钟，GitHub Pages 会自动重新构建；刷新 <https://seawave.beer> 即可看到新文章。构建状态可在这里查看：<https://github.com/suj1e/seawave/actions> 或 <https://github.com/suj1e/seawave/deployments>。

## 本地预览（可选）

如果本机装有 Ruby 和 Jekyll：

```bash
gem install jekyll bundler
jekyll serve
```

然后打开 <http://localhost:4000>。未安装也可以直接写 Markdown 推送，由 GitHub Pages 构建。

## 自定义域名与 DNS

站点使用自定义域名 `seawave.beer`（`CNAME` 文件已配置）。在域名注册商处需要配置：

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

验证 DNS：

```bash
dig +short seawave.beer A
dig +short www.seawave.beer CNAME
```

解析生效后，GitHub Pages 会自动签发 HTTPS 证书（通常几分钟到几小时）。
