---
title: 欢迎来到 Seawave
published: 2026-12-18T10:50:00+08:00
description: 第一篇文章，以及如何在这个站点新增文章。
tags:
  - 公告
category: 随笔
draft: false
---

欢迎来到 **Seawave**，这里会陆续分享一些个人文章。

## 如何新增一篇文章

1. 在 `src/content/posts/` 目录下新建一个 Markdown 文件，文件名就是文章链接的路径，例如 `my-first-trip.md` 对应 `/posts/my-first-trip/`。
2. 文件开头写入以下信息（front matter）：

   ```yaml
   ---
   title: 文章标题
   published: 2026-12-20T10:00:00+08:00
   description: 一句话摘要（可选）
   tags:
     - 随笔
   category: 随笔
   draft: false
   ---
   ```

3. 空一行后用 Markdown 写正文即可（支持标题、列表、代码块、图片、链接等）；图片放到 `public/images/` 下，用 `/images/文件名` 引用。
4. 保存后提交并推送到 `main` 分支，GitHub Actions 会自动构建并发布，通常一两分钟后首页就能看到。

```bash
git add src/content/posts/
git commit -m "post: 文章标题"
git push origin main
```

就这么简单。
