import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, symlink, writeFile } from "node:fs/promises";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { CombinedAutocompleteProvider } from "@earendil-works/pi-tui";
import { loadConfig } from "../guides/config.ts";
import { discoverGuides } from "../guides/discovery.ts";
import { createGuideAutocomplete } from "../guides/autocomplete.ts";

const signal = new AbortController().signal;

test("discovery respects trust, filters entries, and refreshes on lookup", async () => {
  const home = await realpath(await mkdtemp(join(tmpdir(), "pi-guides-")));
  const cwd = join(home, "project");
  const local = join(cwd, ".agents/guides");
  const global = join(home, ".agents/guides");
  await mkdir(join(global, "git"), { recursive: true });
  await mkdir(local, { recursive: true });
  for (const file of ["git/cleanup.MD", "readme.md", ".draft.md", "other.txt"]) {
    await writeFile(join(global, file), "");
  }
  await writeFile(join(local, "local.md"), "");
  await symlink(global, join(global, "loop"), "junction");
  await symlink(local, join(home, "alias"), "junction");
  const defaults = await loadConfig(home, undefined, "");
  const scan = (trusted: boolean, paths: string[]) =>
    discoverGuides(cwd, trusted, signal, [{ source: "test", paths }], home);
  const list = async (trusted: boolean, paths = defaults[0].paths) =>
    (await scan(trusted, paths)).guides.map(g => g.id);
  assert.deepEqual(await list(false), ["git/cleanup"]);
  assert.deepEqual(await list(true), ["git/cleanup", "local"]);
  const nested = await scan(true, [global, join(global, "git")]);
  assert.deepEqual(nested.guides.map(g => g.id), ["git/cleanup"]);
  assert.equal(nested.roots[1].skipped, "Covered by an earlier root");
  const paths = ["", "~/alias", local, ".agents/guides", "missing", ""];
  assert.deepEqual(await list(false, paths), []);
  const blocked = await scan(false, paths);
  assert.deepEqual(blocked.roots.map(r => r.skipped), ["Symlink skipped", "Project not trusted", "Project not trusted"]);
  const allowed = await scan(true, paths);
  assert.equal(allowed.roots[1].count, 1);
  assert.equal(allowed.roots[2].skipped, "Not found");
  const invalid = await scan(true, [join(local, "local.md")]);
  assert.match(invalid.roots[0].error ?? "", /ENOTDIR/);
  assert.deepEqual(await list(true, paths), ["local"]);
  await writeFile(join(local, "new.md"), "");
  assert.deepEqual(await list(true, paths), ["local", "new"]);
});

test("project roots stay inside cwd while user-selected roots can be external", async () => {
  const home = await realpath(await mkdtemp(join(tmpdir(), "guides-boundary-")));
  const cwd = join(home, "repo");
  const outside = join(home, "repo-other");
  await mkdir(join(cwd, ".pi"), { recursive: true });
  for (const dir of [cwd, outside]) {
    await mkdir(join(dir, "docs"), { recursive: true });
    await writeFile(join(dir, "docs", "guide.md"), "");
  }
  await symlink(outside, join(cwd, "alias"), "junction");
  await writeFile(join(home, "guides.json"), '{"paths":["~/repo-other/docs"]}');
  const scan = async (override = "") =>
    discoverGuides(cwd, true, signal, await loadConfig(home, cwd, override), home);
  for (const inherit of [true, false]) {
    const paths = ["docs", "../repo-other", "~/external", join(home, "absolute"), "alias/docs"];
    await writeFile(join(cwd, ".pi", "guides.json"), JSON.stringify({ inherit, paths }));
    const result = await scan();
    assert.deepEqual(result.guides.map(g => g.root).sort(), [
      join(cwd, "docs"), ...(inherit ? [join(outside, "docs")] : []),
    ].sort());
    assert.deepEqual(result.roots.filter(r => r.skipped).map(r => r.skipped), Array(4).fill("Outside project"));
  }
  assert.deepEqual((await scan(outside)).guides.map(g => g.id), ["docs/guide"]);
});

test("skill bundles expose only their entry point alongside ordinary guides", async t => {
  const cwd = await realpath(await mkdtemp(join(tmpdir(), "pi-skill-")));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const root = join(cwd, "mixed guides");
  const bundle = join(root, "tools", "docker-cleanup");
  const path = join(bundle, "SKILL.md");
  await mkdir(join(bundle, "references"), { recursive: true });
  await writeFile(path, "---\nname: different-name\ndescription: Review images\n---\n# Instructions");
  await writeFile(join(bundle, "notes.md"), "Internal notes");
  await writeFile(join(bundle, "references", "example.md"), "Internal example");
  await writeFile(join(root, "ordinary.md"), "# Ordinary guide");
  const scan = (paths: string[], trusted = true) =>
    discoverGuides(cwd, trusted, signal, [{ source: "Test", paths }]);
  const result = await scan([root, bundle]);
  assert.deepEqual(result.guides.map(g => g.id), ["docker-cleanup", "ordinary"]);
  assert.deepEqual(result.guides.map(g => g.kind), ["skill", "guide"]);
  assert.deepEqual(result.roots.map(r => r.count), [2, 0]);
  assert.equal((await scan([bundle], false)).guides.length, 0);
  const provider = createGuideAutocomplete(new CombinedAutocompleteProvider([], cwd), async () => result);
  const line = "Read @guide:dck";
  const match = await provider.getSuggestions([line], 0, line.length, { signal });
  assert.ok(match);
  assert.deepEqual(match.items, [
    { label: "docker-cleanup [skill]", description: "Review images", value: JSON.stringify(path) },
  ]);
  assert.deepEqual(provider.applyCompletion([line], 0, line.length, match.items[0], match.prefix).lines,
    [`Read ${JSON.stringify(path)}`]);
  await fs.rename(path, join(bundle, "skill.md"));
  assert.deepEqual((await scan([bundle])).guides.map(g => g.id), ["docker-cleanup"]);
});
