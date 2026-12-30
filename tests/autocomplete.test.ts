import assert from "node:assert/strict";
import fs, { mkdir, mkdtemp, realpath, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import test from "node:test";
import { CombinedAutocompleteProvider } from "@earendil-works/pi-tui";
import { loadConfig } from "../guides/config.ts";
import { discoverGuides } from "../guides/discovery.ts";
import { createGuideAutocomplete } from "../guides/autocomplete.ts";

const signal = new AbortController().signal;

test("empty and fuzzy queries list only eligible fixture paths, including duplicate IDs", async () => {
  const cwd = join(import.meta.dirname, "fixtures");
  const paths = ["guides", "other"].map(name => join(cwd, name));
  const layers = await loadConfig(cwd, cwd, paths.join(delimiter));
  const result = await discoverGuides(cwd, true, signal, layers);
  const provider = createGuideAutocomplete(new CombinedAutocompleteProvider([], cwd), async () => result);
  const suggest = (token: string) => provider.getSuggestions([token], 0, token.length, { signal });
  const all = await suggest("@guide:");
  assert.deepEqual(all?.items.map(i => i.label).sort(), [
    "docker/cleanup", "git/cleanup", "git/cleanup", "installation", "with spaces",
  ]);
  const clean = await suggest("@guide:clean");
  assert.equal(clean?.items.length, 3);
  const folders = await suggest("@guides:");
  assert.deepEqual(folders?.items.map(i => i.label), ["[1] guides", "[2] other"]);
  assert.deepEqual(folders?.items.map(i => i.description), [
    `4 guides · ${paths[0]} · PI_GUIDES_PATH`, `1 guide · ${paths[1]} · PI_GUIDES_PATH`,
  ]);
  assert.deepEqual(clean?.items.filter(i => i.label === "git/cleanup").map(i => i.description?.split(" · ").at(-1)), paths);
  assert.ok(all?.items.every(i => i.description && !i.value.includes(i.description)));
  assert.match(clean!.items.find(i => i.label === "git/cleanup")!.description!, /^\[1\] Review merged branches/);
});

test("@guides: selects only available roots, including empty folders, and quotes paths", async () => {
  const cwd = await realpath(await mkdtemp(join(tmpdir(), "pi-folders-")));
  const empty = join(cwd, "empty folder");
  await mkdir(empty);
  await mkdir(join(cwd, "other"));
  await writeFile(join(cwd, "file.md"), "# Not a directory");
  const layers = [{ source: "Test", paths: [empty, "missing", "other", "file.md"] }];
  let trusted = true;
  const provider = createGuideAutocomplete(new CombinedAutocompleteProvider([], cwd),
    async () => discoverGuides(cwd, trusted, signal, layers));
  const suggest = (line: string) => provider.getSuggestions([line], 0, line.length, { signal });
  assert.deepEqual((await suggest("@guides:"))?.items.map(i => i.label), ["[1] empty folder", "[3] other"]);
  const line = "Create a guide in @guides:emptyfld";
  const match = await suggest(line);
  assert.ok(match);
  assert.equal(match.prefix, "@guides:emptyfld");
  assert.deepEqual(match.items, [{ label: "[1] empty folder", description: `0 guides · ${empty} · Test`, value: JSON.stringify(empty) }]);
  assert.deepEqual(provider.applyCompletion([line], 0, line.length, match.items[0], match.prefix).lines,
    [`Create a guide in ${JSON.stringify(empty)}`]);
  assert.equal(await suggest("@guide:"), null);
  trusted = false;
  assert.equal(await suggest("@guides:"), null);
});

test("autocomplete caches only the first 4 KiB, refreshes edits and never inserts descriptions", async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "guides-summary-")));
  const path = join(root, "example.md");
  await writeFile(path, "Intro\n\n" + " ".repeat(4096) + "\n# Beyond limit");
  const guide = { root, path, id: "example", kind: "guide" as const, rootNumber: 1 };
  const provider = createGuideAutocomplete(new CombinedAutocompleteProvider([], root), async () => ({ guides: [guide], layers: [], roots: [] }));
  const opens = t.mock.method(fs, "open");
  syncBuiltinESMExports();
  t.after(() => {
    opens.mock.restore();
    syncBuiltinESMExports();
  });
  const suggest = async () => (await provider.getSuggestions(["@guide:"], 0, 7, { signal }))!.items[0];
  assert.equal((await suggest()).description, "Intro");
  assert.equal((await suggest()).value, path);
  assert.equal(opens.mock.callCount(), 1);
  await writeFile(path, "# Updated");
  assert.equal((await suggest()).description, "Updated");
});

test("only guide tokens invoke discovery; completion preserves the suffix and prior paths", async () => {
  const current = new CombinedAutocompleteProvider([], process.cwd());
  let calls = 0;
  current.getSuggestions = async () => ({ prefix: "normal", items: [] });
  const provider = createGuideAutocomplete(current, async () => {
    calls++;
    const guides = ["/first", "/with spaces"].map((root, i) => ({ root, kind: "guide" as const, rootNumber: i + 1, id: "git/cleanup", path: `${root}/git/cleanup.md` }));
    return { guides, layers: [], roots: [] };
  });
  for (const token of ["@", "@src", "/", "/help", "plain text", "@guide", "@guides", "a@guide:clean", "a@guides:clean"]) {
    assert.equal((await provider.getSuggestions([token], 0, token.length, { signal }))?.prefix, "normal");
  }
  assert.equal(calls, 0);
  const before = "/first/git/cleanup.md Follow ";
  const prefix = "@guide:cln";
  const suffix = " then review the diff";
  const lines = [before + prefix + suffix];
  const col = before.length + prefix.length;
  const suggestions = await provider.getSuggestions(lines, 0, col, { signal });
  assert.ok(suggestions);
  assert.deepEqual(suggestions.items.map(i => i.description), ["[1] /first", "[2] /with spaces"]);
  const path = '"/with spaces/git/cleanup.md"';
  assert.deepEqual(provider.applyCompletion(lines, 0, col, suggestions.items[1], suggestions.prefix), {
    lines: [before + path + suffix], cursorLine: 0, cursorCol: before.length + path.length,
  });
  assert.equal(await provider.getSuggestions(["@guide:zzz"], 0, 10, { signal }), null);
  assert.equal(await provider.getSuggestions(lines, 0, col, { signal: AbortSignal.abort() }), null);
  assert.equal(calls, 2);
});

test("a folder lookup cancelled during discovery returns no suggestions", async () => {
  const request = new AbortController();
  const provider = createGuideAutocomplete(new CombinedAutocompleteProvider([], process.cwd()), async () => {
    request.abort();
    return { layers: [], guides: [], roots: [{ path: "/docs", source: "test", count: 0 }] };
  });
  assert.equal(await provider.getSuggestions(["@guides:"], 0, 8, request), null);
});
