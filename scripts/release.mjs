import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, realpathSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, sep } from "node:path";

import { createInterface } from "node:readline/promises";

const [mode, input, expected] = process.argv.slice(2);
const registry = "https://registry.npmjs.org/";

function pack() {
  const temp = realpathSync(tmpdir());
  const path = relative(process.cwd(), temp);
  if (path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path)) {
    throw new Error("Set TMPDIR to a directory outside the checkout.");
  }
  const dir = mkdtempSync(join(temp, "pi-guides-"));
  const [artifact] = JSON.parse(execFileSync("npm", ["pack", "--json", "--pack-destination", dir]));
  const tarball = join(dir, artifact.filename);
  console.log(tarball);
  console.log(artifact.integrity);
  return tarball;
}

function integrityOf(tarball) {
  return `sha512-${createHash("sha512").update(readFileSync(tarball)).digest("base64")}`;
}

async function publish(dryRun) {
  if (!dryRun && Boolean(input) !== Boolean(expected)) {
    throw new Error("Supply both the tarball and integrity, or omit both to pack automatically.");
  }
  const tarball = input || pack();
  if (!tarball || !isAbsolute(tarball) || !tarball.endsWith(".tgz") || !statSync(tarball).isFile()) {
    throw new Error("Provide an absolute path to an existing .tgz file.");
  }
  const manifest = JSON.parse(execFileSync("tar", ["-xOf", tarball, "package/package.json"]));
  const { name, version } = JSON.parse(readFileSync("package.json"));
  if (manifest.name !== name || manifest.version !== version) {
    throw new Error(`Expected ${name}@${version}, got ${manifest.name}@${manifest.version}`);
  }
  const integrity = integrityOf(tarball);
  if (input) console.log(integrity);
  if (expected && integrity !== expected) throw new Error("Tarball integrity does not match the reviewed value.");

  const args = [
    "publish", tarball, "--access=public", `--registry=${registry}`,
    `--@jsnetw0rk:registry=${registry}`, "--ignore-scripts",
  ];
  execFileSync("npm", [...args, "--dry-run"], { stdio: "inherit" });
  if (dryRun) return;

  if (!process.stdin.isTTY) throw new Error("Publishing requires an interactive terminal.");
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await prompt.question(`Publish ${name}@${version} publicly to npmjs.org? Type yes to confirm: `);
    if (answer.trim() !== "yes") {
      console.log("Cancelled. Nothing published.");
      return;
    }
  } finally {
    prompt.close();
  }
  if (integrityOf(tarball) !== integrity) throw new Error("Tarball changed after preview.");
  execFileSync("npm", args, { stdio: "inherit" });
}

if (mode === "pack") pack();
else if (mode === "dry") await publish(true);
else if (mode === "publish") await publish(false);
else throw new Error("Expected pack, dry or publish.");
