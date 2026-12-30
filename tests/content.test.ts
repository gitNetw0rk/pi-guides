import assert from "node:assert/strict";
import { mkdtemp, realpath, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { extractDescription, readGuide } from "../guides/content.ts";

test("reading a guide limits bytes and rejects a replaced path", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "guides-read-")));
  const path = join(root, "example.md");
  await writeFile(path, "# Updated");
  assert.deepEqual(await readGuide(path, 3), { text: "# U", truncated: true });
  const link = join(root, "link.md");
  await symlink(path, link);
  await assert.rejects(readGuide(link, 4096), /path changed/);
});

test("summaries prefer YAML, then headings outside code, then a paragraph", () => {
  assert.equal(extractDescription("---\ndescription: >\n  My\n  guide\n---\n# Title"), "My guide");
  assert.equal(extractDescription("---\nbad: [\n---\nIntro\n\n# Title"), "Title");
  assert.equal(extractDescription("Intro\n\n```\n# code\n```\n\nHeading\n======="), "Heading");
  assert.equal(extractDescription("First\nparagraph\n\nMore"), "First paragraph");
  assert.equal(extractDescription(""), "");
  assert.equal(extractDescription("---\ndescription: incomplete"), "");
  assert.doesNotMatch(extractDescription("# Hello\x1b[31m"), /\x1b/);
});
