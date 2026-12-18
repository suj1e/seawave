import satori from "satori";
import sharp from "sharp";
import { readFileSync } from "node:fs";
import path from "node:path";
import config from "@/config";

const WIDTH = 1200;
const HEIGHT = 630;
const MAX_TITLE_UNITS = 86;
const MAX_DESCRIPTION_UNITS = 148;
const MAX_TAGS_UNITS = 46;

type FontOptions = NonNullable<Parameters<typeof satori>[1]>["fonts"];

let cachedFonts: FontOptions | undefined;

function loadFonts(): FontOptions {
  if (!cachedFonts) {
    const fontsDir = path.resolve(process.cwd(), "src/assets/fonts");
    const regular = readFileSync(
      path.join(fontsDir, "NotoSansSC-Regular.otf")
    );
    const bold = readFileSync(path.join(fontsDir, "NotoSansSC-Bold.otf"));

    cachedFonts = [
      { name: "Noto Sans SC", data: regular, weight: 400, style: "normal" },
      { name: "Noto Sans SC", data: bold, weight: 700, style: "normal" },
    ];
  }
  return cachedFonts;
}

function charUnits(char: string): number {
  return /[\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]/.test(char) ? 2 : 1;
}

function truncateToUnits(text: string, maxUnits: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  const chars = [...normalized];
  let units = 0;
  let result = "";

  for (let index = 0; index < chars.length; index++) {
    const char = chars[index];
    const unit = charUnits(char);
    if (units + unit > maxUnits) {
      let cut = result.trimEnd();
      const nextChar = chars[index] ?? "";
      if (
        /[A-Za-z0-9]/.test(cut.slice(-1)) &&
        /[A-Za-z0-9]/.test(nextChar)
      ) {
        // Avoid cutting an ASCII word in half when possible.
        const wordStart = cut.search(/[A-Za-z0-9-]+$/);
        if (wordStart > 0) cut = cut.slice(0, wordStart).trimEnd();
      }
      cut = cut.replace(/[，,、；;：:\s]+$/u, "");
      return `${cut}…`;
    }
    result += char;
    units += unit;
  }

  return result;
}

function truncateTags(tags: string[]): string[] {
  const result: string[] = [];
  let units = 0;

  for (const rawTag of tags) {
    const tag = rawTag.trim();
    if (!tag) continue;
    const tagUnits = [...tag].reduce((total, char) => total + charUnits(char), 0) + 2;
    if (units + tagUnits > MAX_TAGS_UNITS) break;
    result.push(tag);
    units += tagUnits;
  }

  return result;
}

function titleFontSize(titleUnits: number): number {
  if (titleUnits <= 24) return 72;
  if (titleUnits <= 40) return 60;
  if (titleUnits <= 56) return 52;
  if (titleUnits <= 70) return 46;
  return 42;
}

export interface OgImageOptions {
  eyebrow: string;
  title: string;
  description?: string;
  tags?: string[];
}

export async function generateOgImage({
  eyebrow,
  title,
  description = "",
  tags = [],
}: OgImageOptions): Promise<Buffer> {
  const siteHost = new URL(config.site.url).hostname;
  const displayTitle = truncateToUnits(title, MAX_TITLE_UNITS);
  const titleSize = titleFontSize(
    [...displayTitle].reduce((total, char) => total + charUnits(char), 0)
  );
  const displayDescription = description
    ? truncateToUnits(description, MAX_DESCRIPTION_UNITS)
    : "";
  const displayTags = truncateTags(tags);

  const tree: Parameters<typeof satori>[0] = {
    type: "div",
    props: {
      style: {
        width: `${WIDTH}px`,
        height: `${HEIGHT}px`,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        boxSizing: "border-box",
        background: "#fdfdfd",
        color: "#282728",
        fontFamily: "Noto Sans SC",
        padding: "52px 72px 48px 72px",
        borderTop: "10px solid #006cac",
      },
      children: [
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "24px",
              fontWeight: 700,
              color: "#006cac",
            },
            children: [
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: "12px",
                  },
                  children: [
                    {
                      type: "div",
                      props: {
                        style: {
                          width: "18px",
                          height: "18px",
                          borderRadius: "5px",
                          background: "#006cac",
                        },
                      },
                    },
                    { type: "span", props: { children: config.site.title } },
                  ],
                },
              },
              {
                type: "div",
                props: {
                  style: {
                    fontSize: "20px",
                    fontWeight: 400,
                    color: "#6b7280",
                    letterSpacing: "0.08em",
                  },
                  children: eyebrow,
                },
              },
            ],
          },
        },
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              flexDirection: "column",
              marginTop: "6px",
              marginBottom: "6px",
            },
            children: [
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    fontSize: `${titleSize}px`,
                    fontWeight: 700,
                    lineHeight: 1.24,
                    letterSpacing: "-0.01em",
                    maxHeight: "252px",
                    overflow: "hidden",
                  },
                  children: displayTitle,
                },
              },
              ...(displayDescription
                ? [
                    {
                      type: "div",
                      props: {
                        style: {
                          display: "flex",
                          marginTop: "20px",
                          fontSize: "26px",
                          fontWeight: 400,
                          lineHeight: 1.55,
                          color: "#6b7280",
                          maxHeight: "84px",
                          overflow: "hidden",
                        },
                        children: displayDescription,
                      },
                    },
                  ]
                : []),
            ],
          },
        },
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "20px",
              fontWeight: 400,
              color: "#6b7280",
            },
            children: [
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: "10px",
                  },
                  children: displayTags.map((tag) => ({
                    type: "div",
                    props: {
                      style: {
                        display: "flex",
                        padding: "5px 14px",
                        borderRadius: "999px",
                        background: "#eaf4f8",
                        color: "#006cac",
                        fontSize: "18px",
                        fontWeight: 700,
                      },
                      children: `#${tag}`,
                    },
                  })),
                },
              },
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    fontSize: "20px",
                    fontWeight: 700,
                    color: "#282728",
                  },
                  children: siteHost,
                },
              },
            ],
          },
        },
      ],
    },
  };

  const svg = await satori(tree, {
    width: WIDTH,
    height: HEIGHT,
    fonts: loadFonts(),
  });

  return sharp(Buffer.from(svg)).png().toBuffer();
}

export function ogImageResponse(png: Buffer): Response {
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
