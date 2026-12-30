import { basename, dirname } from "node:path";
import { fuzzyFilter, type AutocompleteProvider } from "@earendil-works/pi-tui";
import { createDescriptionCache } from "./content.ts";
import type { DiscoveryResult, Guide } from "./discovery.ts";
import { escapeDisplayText, filterGuides, guideLabel } from "./matching.ts";

const guideToken = /(?:^|\s)[([{<`]*(@guides?:([^\s@]*))$/u;

function formatPromptPath(path: string) {
  return /[\s"'`\\\p{Cc}]/u.test(path) ? JSON.stringify(path) : path;
}

function createFolderSuggestions(result: DiscoveryResult, query: string) {
  const roots = result.roots.flatMap((root, i) =>
    root.skipped || root.error ? [] : [{ ...root, number: i + 1 }]);
  return fuzzyFilter(roots, query, root => root.path).map(({ path, count, source, number }) => ({
    label: `[${number}] ${escapeDisplayText(basename(path) || path)}`,
    description: `${count} guide${count === 1 ? "" : "s"} · ${escapeDisplayText(path)} · ${escapeDisplayText(source)}`,
    value: formatPromptPath(path),
  }));
}

function createFileSuggestions(matches: Guide[], summaries: Map<string, string>) {
  return matches.map((guide, i) => {
    const { id, path, root, rootNumber } = guide;
    const duplicate = matches[i - 1]?.id === id || matches[i + 1]?.id === id;
    const summary = summaries.get(path);
    const location = guide.kind === "skill" ? dirname(path) : root;
    return {
      label: guideLabel(guide),
      description: duplicate ? `[${rootNumber}] ${summary ? summary + " · " : ""}${escapeDisplayText(location)}` : summary,
      value: formatPromptPath(path),
    };
  });
}

export function createGuideAutocomplete(
  current: AutocompleteProvider,
  lookup: (signal: AbortSignal) => Promise<DiscoveryResult | undefined>,
): AutocompleteProvider {
  const descriptions = createDescriptionCache();
  return {
    triggerCharacters: current.triggerCharacters,
    async getSuggestions(lines, row, col, options) {
      const token = lines[row].slice(0, col).match(guideToken);
      if (!token) return current.getSuggestions(lines, row, col, options);
      const [, prefix, query] = token;
      if (options.signal.aborted) return null;
      const result = await lookup(options.signal);
      if (!result || options.signal.aborted) return null;
      if (prefix.startsWith("@guides:")) {
        const items = createFolderSuggestions(result, query);
        return items.length ? { prefix, items } : null;
      }
      const matches = filterGuides(result.guides, query);
      if (!matches.length) return null;
      const summaries = await descriptions(matches, options.signal);
      if (options.signal.aborted) return null;
      return { prefix, items: createFileSuggestions(matches, summaries) };
    },
    applyCompletion(lines, row, col, item, prefix) {
      if (prefix.match(guideToken)?.[1] !== prefix) return current.applyCompletion(lines, row, col, item, prefix);
      // Pi adds a space for @ attachments even when whitespace already follows.
      const start = col - prefix.length;
      const result = lines.slice();
      result[row] = lines[row].slice(0, start) + item.value + lines[row].slice(col);
      return { lines: result, cursorLine: row, cursorCol: start + item.value.length };
    },
    shouldTriggerFileCompletion(lines, row, col) {
      return current.shouldTriggerFileCompletion?.(lines, row, col) ?? true;
    },
  };
}
