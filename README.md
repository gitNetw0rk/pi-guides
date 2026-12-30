# Operation Guides for Pi

## What is a guide?

`on-demand` `general-purpose` `human-controlled` `context-efficient`

A guide is a Markdown document you can preview locally or reference by path in a [Pi](https://pi.dev/) prompt. It needs no special folder structure or frontmatter. The extension keeps guide listings out of Pi’s system prompt.

| At a glance | Guide | Skill    |
| --- | --- | --- |
| Purpose | Reference material you choose | Instructions for a specific task |
| Format | Markdown file; frontmatter optional | `SKILL.md` in a skill folder |
| Who selects it? | You, with `@guide:name`             | The model by default, or you with `/skill:name` |
| System prompt | Guides adds nothing | Pi lists the skill’s name, description and path by default |
| When explicitly invoked | `@guide:name` inserts **only the file path** into the prompt | `/skill:name` adds **the instructions from `SKILL.md`** to the prompt, excluding frontmatter |


## Why guides?

Guides give you a **personal knowledge base for the work you supervise**. Point Pi at your runbooks, checklists and notes once, then use them across projects. When it’s time to decide the next step, search by name, compare descriptions and choose what the agent should read. You don’t have to rely on the agent to notice the right skill or spend context listing every procedure in the system prompt. You can even use an existing `SKILL.md` as a guide without turning the rest of your knowledge base into skills.
## Find a guide

Type `@guide:clean` in a prompt to search by name:

![Pi suggests two git/cleanup guides from different roots and docker/cleanup for @guide:clean](docs/autocomplete.png)

Select a guide and Pi replaces `@guide:clean` with its absolute path. **Only the path goes into your prompt.** The extension doesn't attach the file, send a message or run the instructions.

## Install

With Pi and Git installed, choose one of the following options.

### Try it for one session

```sh
pi -e git:github.com/gitNetw0rk/pi-guides
```

Run `/guides` in the session that opens. Pi caches the package locally but doesn't add it to your settings. Start Pi without `-e` next time to leave it unloaded.

### Install for one project

From the project directory, run:

```sh
pi install --local git:github.com/gitNetw0rk/pi-guides
```

Pi saves the dependency in `.pi/settings.json` and loads it only after you trust the project.

### Install for all projects

```sh
pi install git:github.com/gitNetw0rk/pi-guides
```

After either installation, start Pi or run `/reload` in an existing session.

## How to start with guides

Save this as `~/.agents/guides/git/cleanup.md`, creating the directories if needed:

```markdown
---
description: Review merged branches before cleanup
---

# Git cleanup

List branches already merged into the default branch.
Explain which ones look safe to remove. Do not delete anything.
```

1. Type `/guides` in Pi and press **Enter**. Highlight `git/cleanup` and press **Enter** to preview it. Press **Esc** twice to return to the editor.
2. Type `Please read @guide:clean`, highlight `git/cleanup` and press **Tab**.
3. Finish the prompt and send it when ready. For example:

   ```text
   Please read /home/alex/.agents/guides/git/cleanup.md and summarize the steps.
   ```

The `description` is optional. A plain Markdown file works too.

## Features at a glance

| Feature | Usage | Description |
| --- | --- | --- |
| Browse and preview guides | `/guides` | See all guides and their folders. Press **Enter** to preview a guide.                                    |
| Insert a guide path | `@guide:` | Select a guide to add its path to your prompt. |
| Search guides | `@guide:clean` | Find guides by name as you type. Short descriptions help you choose. |
| Insert a folder path | `@guides:` | Select a configured folder to add its path to your prompt. |
| Search folders | `@guides:docs` | Filter folders by path as you type. |
| Configure folders | `guides.json` | Set personal and project-specific guide folders.                                                         |

For example, type `Review all guides in @guides:` or `Create a backup guide in @guides:`, then select a folder. The numbers match `/guides`. Valid empty folders appear with zero guides. Missing, inaccessible or skipped folders are excluded. Subfolders appear only if they are separate active search roots.

> [!CAUTION]
> Without the colon, `@guide` and `@guides` use Pi's ordinary file search.

## Configure guide folders

By default, the extension searches `~/.agents/guides` and the trusted project's `./.agents/guides`. It scans subfolders for `.md` files, case-insensitively, skipping `README.md`, hidden entries and symlinks. Names are relative to the search folder, without the extension. If folders overlap, each guide appears under the first folder that finds it.

### Personal settings

Create `guides.json` in Pi's active agent directory (normally `~/.pi/agent/guides.json`). This list **replaces** the defaults. For example, to keep both defaults and add a personal runbook folder:

```json
{
  "paths": ["~/.agents/guides", "./.agents/guides", "~/Documents/runbooks"]
}
```

`~/` refers to your home directory. Relative paths in either configuration file start at **Pi's working directory**, not the directory containing the JSON file.

### Project settings

Create `.pi/guides.json` in the project to **add** folders to the personal list or defaults:

```json
{ "paths": ["./docs/guides"] }
```

To use **only** the project's folders, skip the personal configuration with:

```json
{ "inherit": false, "paths": ["./docs/guides"] }
```

Set `"paths": []` with `"inherit": false` to disable discovery for that project unless an environment override is active.

Project settings can only add folders inside Pi's working directory. Paths that escape it, including through a symlink, are skipped. Put external shared folders in your personal settings instead. When Pi reports a project as untrusted, the extension ignores its configuration and skips project guides. On Pi 1.12.0, `.pi/guides.json` alone did not trigger a trust prompt.

## Pro tip: Turn skills into guides

Add your skills folder alongside your guide folders in `~/.pi/agent/guides.json`:

```json
{ "paths": ["~/.agents/guides", "./.agents/guides", "~/.agents/skills", "./.agents/skills"] }
```

A folder containing a regular `SKILL.md` file (case-insensitive) counts as **one guide**. For example, `docker-cleanup/SKILL.md` appears as `docker-cleanup [skill]` in `/guides` and `@guide:`. Only skills under configured guide roots are searchable. The folder name is searchable, regardless of the frontmatter `name`. Autocomplete uses the usual `description` fallback. Other files and subfolders inside the bundle are skipped, so reference documents don't clutter the picker.

Type `Read @guide:docker-cleanup` and select the skill to insert its absolute `SKILL.md` path. Ask Pi to resolve bundled references relative to that file. Guides doesn't register skills, add instructions to the system prompt or execute scripts.

For on-demand selection without Pi's native skill discovery, start `pi --no-skills`. Explicit `--skill` arguments still load. Starting Pi normally keeps native skills available independently of Guides.

## Troubleshooting

- **No `/guides` command?** Check `pi list`, confirm project trust for a local install, then run `/reload`.
- **A guide is missing?** Run `/guides`. Check the active configuration, folder counts and skip reasons. Invalid settings produce a warning rather than falling back to other folders.
- **Settings didn't take effect?** Start a fresh lookup after editing a file. Restart Pi after changing `PI_GUIDES_PATH`; a nonempty value takes precedence over JSON.

## Uninstall

```sh
pi remove git:github.com/gitNetw0rk/pi-guides
```

For a project-only install, run `pi remove --local git:github.com/gitNetw0rk/pi-guides` in that project. Your guide files and `guides.json` settings are separate from the package.

---

[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE) · [Report an issue](https://github.com/gitNetw0rk/pi-guides/issues)
