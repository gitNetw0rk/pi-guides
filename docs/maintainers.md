# Maintaining Operation Guides for Pi

Use this guide to review a change, diagnose missing guides, or prepare a release. For installation and settings, see the [README](../README.md). For setup, fixture commands and the module map, see [Contributing](../CONTRIBUTING.md). Record user-visible changes in the [changelog](../CHANGELOG.md).

**Release status:** `@jsnetw0rk/guides` targets `0.1.0`. A passing checkout does not verify the GitHub download, an npm release or a Pi gallery listing. The [release checklist](#release-checklist) tracks those separately.

## What the extension promises

- Guide lookup is local and on demand. Startup registers the command and editor integration, not a catalogue. There is no background index, network service or persistent content cache.
- `/guides` is a read-only browser. Autocomplete inserts a path, not Markdown, a command or a skill invocation. Neither action sends a prompt. A later model request can include the inserted path; use synthetic guides in demos and reports.
- Pi decides whether a project is trusted. The extension never grants trust. A trust check that fails or returns anything other than `true` must not enable project sources.
- Ordinary editor behavior belongs to Pi and other extensions. Only `@guide:` and `@guides:` tokens belong to this extension. The colon matters.

## Follow a lookup

### 1. Select the configuration

[`guides/index.ts`](../guides/index.ts) obtains the session's trust decision and asks for fresh discovery. [`guides/config.ts`](../guides/config.ts) selects layers in this order:

| Condition | Effective roots |
| --- | --- |
| Nonempty `PI_GUIDES_PATH` | Only the override. Split on the platform path delimiter and discard empty entries. Neither JSON file is read. |
| Trusted project with `inherit: false` in `.pi/guides.json` | Only the project's `paths`. Even a broken personal file is irrelevant in this mode. |
| Otherwise | Use `guides.json` in Pi's agent directory if present, or `~/.agents/guides` and `.agents/guides` by default. Append the trusted project's configured paths, if any. |

A present configuration needs a `paths` array of nonblank strings. An empty array contributes no roots; it does not mean “use defaults.” In extend mode, an empty project array still leaves personal roots active. Invalid or unreadable active settings should produce a diagnostic, not silently broaden the search. Retry the lookup after editing JSON. Restart Pi to change its process environment.

### 2. Enforce boundaries before showing candidates

[`guides/discovery.ts`](../guides/discovery.ts) expands `~/`, resolves relative paths against Pi's working directory and checks for overlapping roots. The working directory, not the nearest Git root or the JSON file's directory, defines the project boundary.

- A project mapping cannot escape the project, even through a symlinked parent. Check both the resolved path and the filesystem's canonical path. Trust does not relax this restriction.
- Personal settings and environment overrides may name external roots. They do not authorize scanning an untrusted project, even when a configured root is its ancestor.
- Skip symlink roots, symlink entries, hidden entries and `README.md`. Match regular Markdown files case-insensitively. Do not visit the same canonical directory twice. Keep distinct files with the same relative guide ID; root labels disambiguate them.
- A directory containing `SKILL.md` contributes one guide named after the directory. Prefer the exact spelling over case variants. Do not list the bundle's supporting Markdown separately. This rule applies inside configured roots only; Pi's skill registry is not a discovery source.

When a guide is missing, open `/guides` first. Check the active layer, root count and skip reason. A missing directory, an earlier overlapping root, a trust rejection and a filesystem error require different fixes. Do not work around a rejected project path by widening the project boundary.

### 3. Present the result

| Surface | Behavior to preserve |
| --- | --- |
| `@guide:<query>` | Fuzzy-match guide IDs. Read at most 4 KiB per matching file for a description. Prefer a frontmatter description, then a heading, then paragraph text. Keep a path usable if its summary cannot be read. |
| `@guides:<query>` | Match available configured root paths, not arbitrary subdirectories. Show root identity and guide counts. Insert the directory path. |
| `/guides` | Show the unfiltered inventory and root diagnostics. Enter opens a Markdown preview of at most 256 KiB. Mark truncated previews. Escape returns to the selected row; Escape again closes the browser. |

[`guides/autocomplete.ts`](../guides/autocomplete.ts) wraps the current provider. Delegate unrelated suggestions and completions, respect cancellation, and replace only the matched token before the cursor. Quote paths when needed without changing surrounding text. [`guides/matching.ts`](../guides/matching.ts) keeps display labels separate from inserted values.

[`guides/content.ts`](../guides/content.ts) caches summaries by file metadata, not the directory inventory. [`guides/browser.ts`](../guides/browser.ts) reads the preview only on selection. Keep viewport input capture enabled: in Pi's alternate screen, Page Up and Page Down can otherwise scroll the surrounding session instead of the preview.

## Verify a change

Run from the checkout root. The tasks live in [`mise.toml`](../mise.toml). Setup runs `npm ci`, which replaces local `node_modules`. Use a disposable checkout for a clean verification.

```sh
mise run setup
mise run check
mise run test
mise run dev
```

The first three commands install the lockfile, type-check the extension and tests, then run the test suites. The last starts an interactive Pi session with this checkout explicitly loaded. It requires `pi` on `PATH`. No fnox setup, credentials or model request are needed for the fixture checks.

### Automated coverage

- [Configuration](../tests/config.test.ts) and [discovery](../tests/discovery.test.ts): precedence, trust, traversal, duplicates and skill bundles.
- [Content](../tests/content.test.ts), [autocomplete](../tests/autocomplete.test.ts) and [browser](../tests/browser.test.ts): bounded reads, matching, insertion and preview navigation.
- [Packaging](../tests/package.test.ts): inspect the npm payload and load the extracted package in an offline Pi process. This catches missing runtime files that a checkout-only test would miss. It requires `tar`.

The development reference is Linux, Node.js 24.24.0 and Pi 1.12.0, not a minimum-version claim. Record the actual versions and OS for each candidate. Automated checks cannot establish compatibility with every terminal or installed extension.

### Interactive acceptance checks

Use a reviewed, trusted checkout with `PI_GUIDES_PATH` unset and the [fixture mappings](../.pi/guides.json) active. Do not submit the prompts.

| Action | Expected result |
| --- | --- |
| Open `/guides` | Five ordinary fixture guides plus the mapped `guide-review` skill. Both `git/cleanup` entries remain distinguishable. |
| Preview a long guide in a short terminal | Page Up and Page Down move the preview. Escape preserves selection. Closing leaves the prompt unchanged. |
| Complete `@guide:clean` mid-sentence | Descriptions and root labels help identify the target. Tab inserts only its path, preserving the suffix and spacing. Also try `with spaces.md`. |
| Complete `@guides:` and then `@guide:review` | The first inserts a configured directory. The second offers the mapped skill entry, not its supporting checklist. |
| Use the [temporary override](../CONTRIBUTING.md#temporary-override) | Five ordinary guides remain. The checkout's skill mapping disappears. |
| Try ordinary `@` completion and `/reload` | Normal suggestions still work. Exactly one guide provider remains after reload. |

Also test a normal `pi --no-session` launch with the extension registered once and other extensions enabled. Do not add `-e .` to an already registered copy. For a project-only install, verify an unrelated directory does not load it. For trust tests, use a disposable project and confirm Pi actually reports it as untrusted; the presence of `.pi/guides.json` alone is not proof.

## Release checklist

Treat GitHub distribution, npm publication and gallery discovery as separate outcomes. Record the commit SHA, OS, Node and Pi versions, test results, artifact path and integrity, and any skipped checks with reasons. Obtain explicit approval before committing, pushing, tagging, creating a release, publishing or deprecating a version.

### Automated npm workflow

After `mise run setup`, use `mise run publish:dry` for a standalone preview or `mise run publish` for a complete interactive release. Both run the type check and tests, pack a fresh candidate outside the checkout, and preview it with npm. A separate preview is optional: `publish` always previews its own tarball. Review the files, version, registry and access, then type `yes` only with approval. The task rechecks the SHA-512 integrity before uploading the same file. Any other answer cancels.

To reuse a previously reviewed artifact instead of packing a fresh one, follow the explicit-path workflow below.

### Prepare the candidate

- [ ] Complete the interactive checks, including normal startup with other extensions. Review dependency warnings and document unresolved issues.
- [ ] Compare [`package.json`](../package.json), the lockfile, changelog, MIT license and README. Verify the name, version, GitHub links, `pi-package` keyword, host peers and `./guides/index.ts` entry. Check that screenshots contain only fixtures. `pi.image` is optional; omit it until a direct public URL works.
- [ ] From a clean checkout of the approved commit, repeat setup, check and test. Run `mise run pack` once. Record the absolute `.tgz` path printed by the task as `TARBALL` and the full `sha512-...` value as `INTEGRITY`. Keep the temporary file outside the checkout until verification is complete. Inspect the file list and extract into a fresh directory. From outside the checkout, run `pi --no-extensions --no-session -e /absolute/path/to/package` with synthetic guide roots. Repeat the interactive checks relevant to the artifact.

### Verify GitHub distribution

- [ ] After an approved push, test what Pi actually downloads. Use an isolated agent directory, not the development checkout or an existing registration. Compare the downloaded SHA with the candidate. Confirm the startup label and five fixture guides. The historical GitHub check at `f22f432` used the old `src` entry and does not verify this candidate.

```sh
(
  set -e
  sandbox=$(mktemp -d)
  cd "$sandbox"
  export PI_CODING_AGENT_DIR="$sandbox/agent"
  pi install git:github.com/gitNetw0rk/pi-guides
  pkg="$PI_CODING_AGENT_DIR/git/github.com/gitNetw0rk/pi-guides"
  git -C "$pkg" rev-parse HEAD
  PI_GUIDES_PATH="$pkg/tests/fixtures/guides:$pkg/tests/fixtures/other" pi --no-session
)
```

- [ ] With approval, tag the tested commit `v0.1.0`, push the tag and create the GitHub release. In a fresh directory verify `pi -e git:github.com/gitNetw0rk/pi-guides@v0.1.0`. Stop here unless npm publication is separately approved.

### Optional npm publication and Pi gallery

- [ ] Confirm `npm whoami --registry=https://registry.npmjs.org/`, scope permissions, 2FA and that `@jsnetw0rk/guides@0.1.0` is unused. If blocked, retain the GitHub instructions and stop.
- [ ] Dry-run the exact reviewed tarball with `mise run publish:dry "$TARBALL"`. Verify name, version, files, registry and public access. Compare integrity with the recorded artifact before proceeding.
- [ ] Only with explicit npm approval, run `mise run publish "$TARBALL" "$INTEGRITY"` and confirm. The task checks the package name, version and full integrity before uploading the existing file. With an explicit path neither task repacks. A published name/version pair cannot be reused.
- [ ] Compare `npm view @jsnetw0rk/guides@0.1.0 version dist.integrity --registry=https://registry.npmjs.org/` with the recorded version and integrity. Test `pi --no-extensions --no-session -e npm:@jsnetw0rk/guides@0.1.0` outside the checkout. Then try `pi install --local npm:@jsnetw0rk/guides@0.1.0` in a disposable trusted project and launch normally.
- [ ] Only after verification, add npm installation instructions to the README and link the package from the GitHub release. Search [Pi packages](https://pi.dev/packages) for `@jsnetw0rk/guides`. Record the listing URL or note that indexing is pending. Do not republish to force indexing.

### Upgrades and recovery

For each later release, update the package version and matching changelog heading. Launch the previous version once in a disposable project, update through the channel under test, then restart Pi. Confirm **Extension Updates** displays the new entry, project settings survive, and `/reload` leaves one provider. Record both versions and the channel.

If a release breaks, document the last known good version. For a broken first release, advise users to disable or [remove the extension](../README.md#uninstall). Fix forward with a new commit, version and tag. Do not move published tags or deprecate an npm version without approval.
