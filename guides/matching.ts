import { fuzzyFilter } from "@earendil-works/pi-tui";
import type { Guide } from "./discovery.ts";

export function escapeDisplayText(text: string) {
  return text.replace(/\p{Cc}/gu, char => `\\x${char.charCodeAt(0).toString(16).padStart(2, "0")}`);
}

export function guideLabel({ id, kind }: Guide) {
  return kind === "skill" ? `${escapeDisplayText(id)} [skill]` : escapeDisplayText(id);
}

export function filterGuides(guides: Guide[], query: string) {
  return fuzzyFilter(guides, query, guide => guide.id);
}
