import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { parseFrontmatter } from "@earendil-works/pi-coding-agent";
import { Marked } from "@earendil-works/pi-tui";
import type { Guide } from "./discovery.ts";

const markdown = new Marked();

export function extractDescription(text: string) {
  let body = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  let summary = "";
  if (body.startsWith("---\n")) {
    const end = /^---[ \t]*$/m.exec(body.slice(4));
    if (!end) return "";
    try {
      const { frontmatter } = parseFrontmatter(body);
      if (typeof frontmatter.description === "string") summary = frontmatter.description.trim();
    } catch { /* Fall back to the body when the YAML is invalid. */ }
    body = body.slice(4 + end.index + end[0].length);
  }
  if (!summary) {
    for (const token of markdown.lexer(body)) {
      if (token.type === "heading" && token.text.trim()) {
        summary = token.text;
        break;
      }
      if (!summary && token.type === "paragraph") summary = token.text;
    }
  }
  return summary.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, 240);
}

// A guide can be replaced between discovery and the user's selection.
export async function readGuide(path: string, limit: number) {
  if (await realpath(path) !== path) throw new Error("Guide path changed; refresh the list");
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile()) throw new Error("Not a regular guide file");
    const buffer = Buffer.alloc(Math.min(limit, info.size));
    const { bytesRead } = await file.read(buffer);
    const text = buffer.toString("utf8", 0, bytesRead);
    return { text, truncated: bytesRead < info.size };
  } finally {
    await file.close();
  }
}

export function createDescriptionCache() {
  const cache = new Map<string, { stamp: string; summary: string }>();
  return async (matches: Guide[], signal: AbortSignal) => {
    const summaries = new Map<string, string>();
    // Bound simultaneous opens even for an empty query over a large collection.
    for (let i = 0; i < matches.length && !signal.aborted; i += 16) {
      await Promise.all(matches.slice(i, i + 16).map(async ({ path }) => {
        try {
          const info = await lstat(path, { bigint: true });
          if (!info.isFile()) return;
          const stamp = `${info.ino}:${info.ctimeNs}:${info.mtimeNs}:${info.size}`;
          let entry = cache.get(path);
          if (entry?.stamp !== stamp) {
            if (signal.aborted) return;
            const { text } = await readGuide(path, 4096);
            entry = { stamp, summary: extractDescription(text) };
            cache.set(path, entry);
          }
          summaries.set(path, entry.summary);
        } catch {
          // Unreadable guides remain selectable by path.
          cache.delete(path);
        }
      }));
    }
    return summaries;
  };
}
