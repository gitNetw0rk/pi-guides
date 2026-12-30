import { DynamicBorder, getMarkdownTheme, getSelectListTheme, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Box, Markdown, SelectList, Spacer, Text, truncateToWidth } from "@earendil-works/pi-tui";
import { readGuide } from "./content.ts";
import type { DiscoveryResult, Guide } from "./discovery.ts";
import { escapeDisplayText, guideLabel } from "./matching.ts";

function describeRoots(result: DiscoveryResult) {
  const lines = [`Guides: ${result.guides.length}`];
  for (const layer of result.layers) {
    lines.push(escapeDisplayText(layer.source));
    result.roots.forEach(({ source, path, count, skipped, error }, i) => {
      if (source !== layer.source) return;
      const status = skipped ?? `${count} guide${count === 1 ? "" : "s"}`;
      lines.push(escapeDisplayText(`[${i + 1}] ${path} — ${status}${error ? ` · ${error}` : ""}`));
    });
  }
  if (!result.roots.length) lines.push("No search roots configured");
  return lines;
}

async function loadPreview(path: string) {
  const { text, truncated } = await readGuide(path, 256 * 1024);
  const title = escapeDisplayText(path) + (truncated ? " (first 256 KiB)" : "");
  const safe = text.replace(/\r\n?/g, "\n").replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "");
  const preview = new Markdown(safe || "(Empty guide)", 0, 0, getMarkdownTheme());
  return { title, preview };
}

export async function showBrowser(ctx: ExtensionContext, result: DiscoveryResult) {
  const { guides } = result;
  const lines = describeRoots(result);
  const options = guides.map((guide, i) => `${i + 1}. ${guideLabel(guide)}  [${guide.rootNumber}]`);
  if (!guides.length) options.push("No guides found — Close");
  await ctx.ui.custom<void>((tui, theme, keys, done) => {
    const list = new SelectList(options.map((label, i) => ({ label, value: String(i) })), 10, getSelectListTheme());
    const border = new DynamicBorder(text => theme.fg("border", text));
    const panel = new Box(1, 1);
    panel.addChild(new Text(theme.fg("accent", theme.bold(lines[0])), 0, 0));
    panel.addChild(new Text(lines.slice(1).map(line =>
      theme.fg(line.startsWith("[") ? "text" : "muted", line)).join("\n"), 0, 0));
    panel.addChild(new Spacer(1));
    panel.addChild(list);
    panel.addChild(new Spacer(1));
    panel.addChild(new Text(theme.fg("dim", guides.length
      ? "↑↓ Navigate   Enter Preview   Esc Close" : "Esc Close"), 0, 0));
    let preview: Markdown | undefined;
    let title = "";
    let offset = 0;
    let page = 1;
    let pending: Guide | undefined;
    const close = () => done();
    ctx.signal?.addEventListener("abort", close, { once: true });
    list.onCancel = close;
    list.onSelect = async item => {
      const guide = guides[Number(item.value)];
      if (!guide) return close();
      pending = guide;
      try {
        const loaded = await loadPreview(guide.path);
        if (pending !== guide) return;
        title = loaded.title;
        preview = loaded.preview;
        offset = 0;
      } catch (error) {
        if (pending === guide) ctx.ui.notify(`Cannot preview ${escapeDisplayText(guide.path)}: ${escapeDisplayText(String(error))}`, "warning");
      } finally {
        pending = undefined;
        tui.requestRender();
      }
    };
    return {
      capturesViewportInput: true,
      dispose() {
        pending = undefined;
        ctx.signal?.removeEventListener("abort", close);
      },
      invalidate() { panel.invalidate(); preview?.invalidate(); },
      handleInput(data) {
        if (!preview) {
          if (!pending) list.handleInput(data);
          else if (keys.matches(data, "tui.select.cancel")) close();
        } else if (keys.matches(data, "tui.select.cancel")) preview = undefined;
        else if (keys.matches(data, "tui.select.up")) offset--;
        else if (keys.matches(data, "tui.select.down")) offset++;
        else if (keys.matches(data, "tui.select.pageUp")) offset -= page;
        else if (keys.matches(data, "tui.select.pageDown")) offset += page;
        tui.requestRender();
      },
      render(width) {
        const frame = border.render(width);
        if (!preview) return [...frame, ...panel.render(width), ...frame];
        const hint = (text: string) => theme.fg("dim", truncateToWidth(text, width));
        const body = preview.render(width);
        page = Math.max(1, tui.terminal.rows - 8);
        offset = Math.max(0, Math.min(offset, body.length - page));
        return [...frame, theme.fg("accent", truncateToWidth(title, width)), ...body.slice(offset, offset + page),
          hint(`↑↓ Scroll   PgUp/PgDn Page   Esc Back   ${offset + 1}/${body.length}`), ...frame];
      },
    };
  }, { blocked: { kind: "question", message: "Browse guides" } });
}
