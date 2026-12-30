import type { Dirent } from "node:fs";
import { lstat, readdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";

import type { GuideLayer } from "./config.ts";

interface GuideRoot {
  source: string;
  path: string;
  count: number;
  skipped?: string;
  error?: string;
}

export type GuideKind = "guide" | "skill";

export interface Guide {
  path: string;
  id: string;
  root: string;
  rootNumber: number;
  kind: GuideKind;
}

export interface DiscoveryResult {
  layers: GuideLayer[];
  roots: GuideRoot[];
  guides: Guide[];
}

function within(parent: string, path: string) {
  const rel = relative(parent, path);
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`);
}

function skillEntry(entries: Dirent[]) {
  const skills = entries.filter(entry => entry.isFile() && entry.name.toLowerCase() === "skill.md");
  return skills.find(entry => entry.name === "SKILL.md") ?? skills[0];
}

function isGuide(entry: Dirent) {
  return entry.isFile() && /\.md$/i.test(entry.name) && entry.name.toLowerCase() !== "readme.md";
}

function report(root: GuideRoot, error: unknown, path: string) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") root.error ??= String(error);
  else if (path === root.path) root.skipped = "Not found";
}

async function inspectRoot(
  path: string, layer: GuideLayer, cwd: string, project: string, trusted: boolean, visited: Set<string>,
) {
  const { projectOnly, source } = layer;
  const root: GuideRoot = { path, source, count: 0 };
  if (projectOnly && !within(cwd, path)) {
    root.skipped = "Outside project";
    return root;
  }
  if (!trusted && within(cwd, path)) {
    root.skipped = "Project not trusted";
    return root;
  }
  try {
    if ((await lstat(path)).isSymbolicLink()) {
      root.skipped = "Symlink skipped";
      return root;
    }
    const canonical = await realpath(path);
    if (projectOnly && !within(project, canonical)) root.skipped = "Outside project";
    else if (!trusted && within(project, canonical)) root.skipped = "Project not trusted";
    else if (visited.has(canonical)) root.skipped = "Covered by an earlier root";
    else root.path = canonical;
  } catch (error) {
    report(root, error, path);
  }
  return root;
}

function configuredRoots(cwd: string, home: string, layers: GuideLayer[]) {
  const sources = new Map<string, GuideLayer>();
  for (const layer of layers) {
    for (const path of layer.paths) {
      if (!path) continue;
      const root = path.startsWith("~/") ? resolve(home, `./${path.slice(2)}`) : resolve(cwd, path);
      if (!sources.has(root)) sources.set(root, layer);
    }
  }
  return sources;
}

function guideId(root: string, path: string) {
  return relative(root, path).slice(0, -3).split(sep).join("/");
}

export async function discoverGuides(
  cwd: string, trusted: boolean, signal: AbortSignal,
  layers: GuideLayer[], home = homedir(),
): Promise<DiscoveryResult> {
  const roots: GuideRoot[] = [];
  const guides: Guide[] = [];
  const project = await realpath(cwd);
  const visited = new Set<string>();

  async function visit(root: GuideRoot, dir: string) {
    if (visited.has(dir)) return;
    visited.add(dir);
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      const skill = skillEntry(entries);
      // A skill owns its supporting files; only its entry point is a guide.
      for (const entry of skill ? [skill] : entries) {
        if (signal.aborted) return;
        if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
        const path = join(dir, entry.name);
        if (!trusted && within(project, path)) continue;
        if (entry.isDirectory()) {
          await visit(root, path);
        } else if (isGuide(entry)) {
          const id = skill ? basename(dir) : guideId(root.path, path);
          guides.push({ path, id, root: root.path, rootNumber: roots.length, kind: skill ? "skill" : "guide" });
          root.count++;
        }
      }
    } catch (error) {
      report(root, error, dir);
    }
  }

  for (const [path, layer] of configuredRoots(cwd, home, layers)) {
    if (signal.aborted) break;
    const root = await inspectRoot(path, layer, cwd, project, trusted, visited);
    roots.push(root);
    if (!root.skipped && !root.error && !signal.aborted) await visit(root, root.path);
  }
  guides.sort((a, b) => a.id.localeCompare(b.id));
  return { layers, roots, guides };
}
