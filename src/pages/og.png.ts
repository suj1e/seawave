import type { APIRoute } from "astro";
import { generateOgImage, ogImageResponse } from "@/utils/og-image";

export const GET: APIRoute = async () => {
  const png = await generateOgImage({
    eyebrow: "个人博客 · NOTES",
    title: "Seawave",
    description:
      "在潮汐之间，记录技术与想法。这里会写下 AI 工具、创作流程与工程实践中的一些笔记。",
    tags: ["AI", "MCP", "创作笔记"],
  });

  return ogImageResponse(png);
};
