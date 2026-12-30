import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import test from "node:test";
import { loadConfig } from "../guides/config.ts";
import { discoverGuides } from "../guides/discovery.ts";

const signal = new AbortController().signal;

test("JSON replaces defaults, rejects bad configuration and yields to the environment", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pi-config-"));
  const file = join(dir, "guides.json");
  await writeFile(file, JSON.stringify({ paths: ["~/my guides", "./project", "./project"] }));
  const config = await loadConfig(dir, undefined, "");
  assert.equal(config[0].source, file);
  const result = await discoverGuides(dir, false, signal, config, dir);
  assert.deepEqual(result.roots.map(r => r.skipped), ["Project not trusted", "Project not trusted"]);
  await writeFile(file, '{"paths":[]}');
  assert.deepEqual((await loadConfig(dir, undefined, ""))[0].paths, []);
  for (const invalid of ["{", "null", "{}", '{"paths":"."}', '{"paths":[" "]}', '{"paths":[1]}']) {
    await writeFile(file, invalid);
    await assert.rejects(loadConfig(dir, undefined, ""), /guides\.json:/);
  }
  assert.deepEqual(await loadConfig(dir, undefined, ["", "override", ""].join(delimiter)), [{
    source: "PI_GUIDES_PATH", paths: ["override"],
  }]);
});

test("project config is trust-gated and replacement skips the global file", async () => {
  const agent = await mkdtemp(join(tmpdir(), "guides-agent-"));
  const cwd = join(agent, "project");
  await mkdir(join(cwd, ".pi"), { recursive: true });
  const local = join(cwd, ".pi", "guides.json");
  await writeFile(local, '{"inherit":true,"paths":["docs"]}');
  const layers = await loadConfig(agent, cwd, "");
  assert.deepEqual(layers.map(l => l.paths), [["~/.agents/guides", ".agents/guides"], ["docs"]]);
  await writeFile(local, '{"inherit":"false","paths":[]}');
  await assert.rejects(loadConfig(agent, cwd, ""), /inherit/);
  assert.equal((await loadConfig(agent, undefined, ""))[0].source, "Default roots");
  assert.deepEqual(await loadConfig(agent, cwd, "forced"), [{ source: "PI_GUIDES_PATH", paths: ["forced"] }]);
  await writeFile(join(agent, "guides.json"), "invalid");
  await writeFile(local, '{"inherit":false,"paths":["docs"]}');
  assert.deepEqual(await loadConfig(agent, cwd, ""), [{ source: ".pi/guides.json (replace)", paths: ["docs"], projectOnly: true }]);
});
