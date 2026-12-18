import type { APIRoute } from "astro";
import { generateOgImage, ogImageResponse } from "@/utils/og-image";

export const GET: APIRoute = async () => {
  const png = await generateOgImage({
    eyebrow: "关于 · ABOUT",
    title: "关于 Seawave",
    description:
      "个人文章分享站点：记录 AI 工具、创作流程与工程实践中的一些想法和笔记。",
    tags: ["Seawave", "技术与想法"],
  });

  return ogImageResponse(png);
};
