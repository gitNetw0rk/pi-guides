import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { initTheme, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { CombinedAutocompleteProvider, getKeybindings, stripTerminalSequences, type AutocompleteProvider } from "@earendil-works/pi-tui";
import guides from "../guides/index.ts";

const signal = new AbortController().signal;

test("the extension registers a provider only for interactive sessions", () => {
  let registrations = 0;
  const ui = { addAutocompleteProvider() { registrations++; } };
  guides({
    registerCommand(name: string) { assert.equal(name, "guides"); },
    on(event: string, start: (event: unknown, ctx: { hasUI: boolean; ui: typeof ui }) => void) {
      // No input or message hooks: submitting text stays with Pi.
      assert.equal(event, "session_start");
      start({}, { hasUI: false, ui });
      assert.equal(registrations, 0);
      start({}, { hasUI: true, ui });
    },
  } as unknown as ExtensionAPI);
  assert.equal(registrations, 1);
});

test("/guides renders a scrollable preview on Enter and Escape restores the list", async t => {
  initTheme("dark", false);
  const cwd = await realpath(await mkdtemp(join(tmpdir(), "pi-browser-")));
  for (const dir of ["one", "two"]) {
    await mkdir(join(cwd, dir));
    await writeFile(join(cwd, dir, "cleanup.md"), "# Local preview\n\n" + "More text\n\n".repeat(30) + "End of guide");
  }
  await writeFile(join(cwd, "one", "other.md"), "");
  const previous = process.env;
  process.env = { ...previous, PI_CODING_AGENT_DIR: cwd, PI_GUIDES_PATH: "" };
  t.after(() => { process.env = previous; });
  const file = join(cwd, "guides.json");
  await writeFile(file, JSON.stringify({ paths: ["one"] }));
  await mkdir(join(cwd, ".pi"));
  const local = join(cwd, ".pi", "guides.json");
  await writeFile(local, JSON.stringify({ paths: ["./one", "two", "missing"] }));
  const screens: string[] = [];
  let provider!: AutocompleteProvider;
  const ctx = {
    cwd, hasUI: true, isProjectTrusted: () => true,
    ui: {
      addAutocompleteProvider(wrap: (current: AutocompleteProvider) => AutocompleteProvider) {
        provider = wrap(new CombinedAutocompleteProvider([], cwd));
      },
      async custom(factory: Parameters<ExtensionContext["ui"]["custom"]>[0]) {
        let closed = false;
        const loaded = Promise.withResolvers<void>();
        let waiting = false;
        const ui = await factory(
          { terminal: { rows: 15 }, requestRender() { if (waiting) loaded.resolve(); } } as Parameters<typeof factory>[0],
          { fg: (_color: string, text: string) => text, bold: (text: string) => text } as Parameters<typeof factory>[1],
          getKeybindings() as Parameters<typeof factory>[2], () => { closed = true; },
        );
        const screen = () => stripTerminalSequences(ui.render(100).join("\n"));
        const rows = screen().split("\n");
        assert.equal(rows[0], "─".repeat(100));
        assert.equal(rows.at(-1), rows[0]);
        assert.match(rows[2], /^ Guides:/);
        screens.push(rows.map(row => row.trim()).join("\n"));
        if (screens.length === 1) {
          const narrow = stripTerminalSequences(ui.render(38).join("")).replace(/\s/g, "");
          assert.ok(narrow.includes(file.replace(/\s/g, "")));
          ui.handleInput!("\x1b[B");
          const selected = screen();
          assert.match(selected, /→ 2\. cleanup/);
          ui.handleInput!("\r");
          waiting = true;
          await loaded.promise;
          assert.match(screen(), /two[/\\]cleanup\.md/);
          assert.match(screen(), /Local preview/);
          assert.doesNotMatch(screen(), /End of guide/);
          assert.equal(ui.capturesViewportInput, true);
          const firstPage = screen();
          ui.handleInput!("\x1b[6~");
          assert.match(screen(), /Esc Back\s+8\//);
          ui.handleInput!("\x1b[5~");
          assert.equal(screen(), firstPage);
          for (let i = 0; i < 10; i++) ui.handleInput!("\x1b[6~");
          assert.match(screen(), /End of guide/);
          ui.handleInput!("\x1b");
          assert.equal(screen(), selected);
        }
        ui.handleInput!("\x1b");
        assert.ok(closed);
        ui.dispose?.();
      },
    },
  };
  let browse!: (args: string, context: typeof ctx) => Promise<void>;
  guides({
    registerCommand(name: string, command: { handler: typeof browse }) {
      assert.equal(name, "guides");
      browse = command.handler;
    },
    on(_event: string, start: (event: unknown, context: typeof ctx) => void) { start({}, ctx); },
  } as unknown as ExtensionAPI);
  await browse("cln", ctx);
  assert.match(screens[0], /3\. other/);
  const suggestions = await provider.getSuggestions(["@guide:cln"], 0, 10, { signal });
  assert.equal(suggestions?.items.length, 2);
  assert.ok(suggestions);
  assert.ok(screens[0].includes(`Guides: 3\n${file}\n[1] ${join(cwd, "one")}`));
  assert.ok(screens[0].includes(`.pi/guides.json (extend)\n[2] ${join(cwd, "two")}`));
  assert.match(screens[0], /missing — Not found/);
  assert.match(screens[0], /Enter Preview/);
  assert.doesNotMatch(screens[0], /Local preview/);
  suggestions.items.forEach((item, i) => assert.ok(screens[0].includes(`${i + 1}. ${item.label}  [${i + 1}]`)));
  await writeFile(local, '{"inherit":false,"paths":[]}');
  await browse("", ctx);
  assert.match(screens[1], /guides\.json \(replace\)/);
  assert.match(screens[1], /No search roots configured/);
  assert.equal(await provider.getSuggestions(["@guide:cln"], 0, 10, { signal }), null);
  assert.match(screens[1], /No guides found/);

  const skill = join(cwd, ".agents", "skills", "guide-review");
  await mkdir(skill, { recursive: true });
  await writeFile(join(skill, "SKILL.md"), "# Review a guide");
  await writeFile(local, JSON.stringify({ paths: ["./.agents/skills"] }));
  await browse("", ctx);
  assert.match(screens[2], /guide-review \[skill\]/);

  await writeFile(local, JSON.stringify({ paths: ["two"] }));
  await browse("", ctx);
  assert.match(screens[3], /cleanup/);
  assert.doesNotMatch(screens[3], /guide-review/);
});
