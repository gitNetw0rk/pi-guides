import { getAgentDir, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { createGuideAutocomplete } from "./autocomplete.ts";
import { showBrowser } from "./browser.ts";
import { loadConfig } from "./config.ts";
import { discoverGuides } from "./discovery.ts";
import { escapeDisplayText } from "./matching.ts";

async function discoverConfiguredGuides(ctx: ExtensionContext, signal: AbortSignal) {
  let trusted = false;
  try {
    trusted = ctx.isProjectTrusted() === true;
  } catch {
    // Missing trust information must never enable project guides.
  }
  try {
    const layers = await loadConfig(getAgentDir(), trusted ? ctx.cwd : undefined);
    return await discoverGuides(ctx.cwd, trusted, signal, layers);
  } catch (error) {
    if (!signal.aborted) ctx.ui.notify(`Guides: ${escapeDisplayText(String(error))}`, "warning");
  }
}

async function browse(_args: string, ctx: ExtensionContext) {
  if (!ctx.hasUI) return;
  const signal = ctx.signal ?? new AbortController().signal;
  const result = await discoverConfiguredGuides(ctx, signal);
  if (!result || signal.aborted) return;
  await showBrowser(ctx, result);
}

export default function guides(pi: ExtensionAPI): void {
  pi.registerCommand("guides", {
    description: "Browse and preview local Markdown guides",
    handler: browse,
  });
  pi.on("session_start", (_event, ctx) => {
    if (!ctx.hasUI) return;
    ctx.ui.addAutocompleteProvider(current => createGuideAutocomplete(current, async signal => {
      const result = await discoverConfiguredGuides(ctx, signal);
      if (!result || signal.aborted) return;
      for (const root of result.roots) {
        if (root.error) ctx.ui.notify(`Guides: ${escapeDisplayText(root.error)}`, "warning");
      }
      return result;
    }));
  });
}
