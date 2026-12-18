import type { APIRoute } from "astro";
import { getCollection, type CollectionEntry } from "astro:content";
import config from "@/config";
import { getPostSlug } from "@/utils/getPostPaths";
import { postFilter } from "@/utils/postFilter";
import { generateOgImage, ogImageResponse } from "@/utils/og-image";

export async function getStaticPaths() {
  if (!config.features.dynamicOgImage) {
    return [];
  }

  const posts = await getCollection("posts").then((posts) =>
    posts.filter((post) => postFilter(post) && !post.data.ogImage)
  );

  return posts.map((post) => ({
    params: { slug: getPostSlug(post.id, post.filePath) },
    props: { post },
  }));
}

export const GET: APIRoute = async ({ props }) => {
  const { post } = props as { post: CollectionEntry<"posts"> };

  if (!config.features.dynamicOgImage) {
    return new Response(null, { status: 404 });
  }

  const png = await generateOgImage({
    eyebrow: "文章 · POST",
    title: post.data.title,
    description: post.data.description,
    tags: post.data.tags,
  });

  return ogImageResponse(png);
};
