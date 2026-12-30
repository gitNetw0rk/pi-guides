import { readFile } from "node:fs/promises";
import { delimiter, join } from "node:path";

export interface GuideLayer {
  source: string;
  projectOnly?: boolean;
  paths: string[];
}

async function readConfig(file: string): Promise<{ paths: string[]; inherit?: boolean } | undefined> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }

  let config;
  try {
    config = JSON.parse(text);
  } catch {
    throw new Error(`${file}: invalid JSON`);
  }
  const paths = config?.paths;
  if (!Array.isArray(paths) || paths.some(p => typeof p !== "string" || !p.trim() || p.includes("\0"))) {
    throw new Error(`${file}: expected "paths" to be an array of nonblank folder paths`);
  }
  if (config.inherit !== undefined && typeof config.inherit !== "boolean") {
    throw new Error(`${file}: expected "inherit" to be a boolean`);
  }
  return config;
}

export async function loadConfig(
  agentDir: string, trustedCwd: string | undefined, override = process.env.PI_GUIDES_PATH,
): Promise<GuideLayer[]> {
  if (override) return [{ source: "PI_GUIDES_PATH", paths: override.split(delimiter).filter(Boolean) }];

  const local = trustedCwd ? await readConfig(join(trustedCwd, ".pi", "guides.json")) : undefined;
  const project = local && {
    source: local.inherit === false ? ".pi/guides.json (replace)" : ".pi/guides.json (extend)",
    paths: local.paths,
    projectOnly: true,
  };
  if (project && local.inherit === false) return [project];

  const file = join(agentDir, "guides.json");
  const global = await readConfig(file);
  const layers: GuideLayer[] = [global
    ? { source: file, paths: global.paths }
    : { source: "Default roots", paths: ["~/.agents/guides", ".agents/guides"] }];
  if (project) layers.push(project);
  return layers;
}
