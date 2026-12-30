import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import manifest from "../package.json" with { type: "json" };

test("Pi manifest points to an extension factory with host-provided peers", async () => {
  const entry = new URL(manifest.pi.extensions[0], new URL("../", import.meta.url));
  assert.equal(typeof (await import(entry.href)).default, "function");
  assert.deepEqual(manifest.peerDependencies, {
    "@earendil-works/pi-coding-agent": "*",
    "@earendil-works/pi-tui": "*",
  });
  assert.ok(!("dependencies" in manifest));
});

test("only release files ship and Pi loads the unpacked extension without a local install", () => {
  const cwd = mkdtempSync(join(tmpdir(), "pi-guides-pack-"));
  const pack = (...args: string[]) => JSON.parse(execFileSync("npm", ["pack", "--json", ...args], { encoding: "utf8" }))[0];
  const expected = [
    "CHANGELOG.md", "LICENSE", "README.md", "package.json",
    "guides/autocomplete.ts", "guides/browser.ts", "guides/config.ts", "guides/content.ts", "guides/discovery.ts", "guides/index.ts", "guides/matching.ts",
  ].sort();
  const files = (result: { files: { path: string }[] }) => result.files.map(f => f.path).sort();
  assert.deepEqual(files(pack("--dry-run")), expected);
  const artifact = pack("--pack-destination", cwd);
  assert.deepEqual(files(artifact), expected);
  execFileSync("tar", ["-xzf", artifact.filename], { cwd });
  const output = execFileSync("pi", ["--offline", "--mode", "rpc", "--no-session", "--no-extensions", "-e", "./package"], {
    cwd, encoding: "utf8", timeout: 20000, input: '{"type":"get_commands"}\n',
    env: { ...process.env, PI_CODING_AGENT_DIR: join(cwd, "agent") },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const response = output.trim().split("\n").map(line => JSON.parse(line)).find(r => r.command === "get_commands");
  assert.ok(response?.success);
  assert.ok(response.data.commands.some((c: { name: string; source: string }) =>
    c.name === "guides" && c.source === "extension"));
});
