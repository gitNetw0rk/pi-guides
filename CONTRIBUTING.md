# Contributing to Operation Guides for Pi

Guides finds and previews local Markdown on demand. A completion inserts a path, not instructions. Keep ordinary Pi completions working. Don't activate skills, inject a catalogue into the prompt, or require a network service, background index or persistent content cache.

## Development

**Verified runtime:** Pi 1.12.0 with Node.js 24.24.0 on Linux. This is the tested combination, not a minimum version claim.

Use Node.js 24, npm and `tar`. CI runs on Linux with the development dependencies pinned by the lockfile. Pi supplies the host packages at runtime.

```sh
git clone https://github.com/gitNetw0rk/pi-guides.git
cd pi-guides
npm ci
npm run check
npm test
```

The tests use `tar` to unpack the npm package and verify that Pi can load it offline.

For an interactive demo from the checkout on Linux or macOS:

```sh
./node_modules/.bin/pi --offline --no-extensions --no-session -e .
```

Trust the checkout for this session only if you've reviewed it. Leave `PI_GUIDES_PATH` unset so `.pi/guides.json` supplies the two fixture roots and `./.agents/skills`. Try `@guide:clean`, `@guides:`, `/guides` and `@guide:review`. The last completion finds `guide-review [skill]` because its directory is mapped, not because Pi registered a skill. Check the inserted path, preview scrolling and Escape. No model request is needed.

With mise, use `mise run setup`, then `mise run check`, `mise run test` and `mise run dev` (the last command expects `pi` on PATH).

### Temporary override

A nonempty `PI_GUIDES_PATH` replaces both configuration files and the defaults for that process. For example, from a checkout of this repository on Linux or macOS:

```sh
PI_GUIDES_PATH="$PWD/tests/fixtures/guides:$PWD/tests/fixtures/other" \
  pi --no-extensions --no-session -e .
```

Use `:` between directories on Linux and macOS, or `;` on Windows. The example loads this checkout without registering it. Run `/guides` to see five sample guides, including two named `git/cleanup`. This override excludes the checkout’s skill mapping. To try `@guide:review`, run `mise run dev` in the trusted checkout with `PI_GUIDES_PATH` unset.

See the [maintainer guide](docs/maintainers.md) for lookup behavior, interactive acceptance checks and the release checklist.

## Where to make a change

| Under `guides/` | Responsibility |
| --- | --- |
| `index.ts` | Register with Pi, determine trust and request a fresh discovery result |
| `config.ts` | Validate settings and resolve configuration layers in precedence order |
| `discovery.ts` | Resolve roots, enforce trust, traverse directories and recognize skill bundles |
| `content.ts` | Bound reads, extract descriptions and cache summaries |
| `matching.ts` | Filter guide IDs and format safe display labels |
| `autocomplete.ts` | Recognize tokens, build suggestions and insert quoted paths |
| `browser.ts` | Show roots, list matches and handle preview navigation |

A **source** identifies the configuration layer that supplied a **root** (a search directory). A **guide** is one selectable document. A **skill** is a guide whose path points to a bundle's entry file. Both interfaces use the same discovery result. Only autocomplete filters it. Neither interface should call the other.

## Submit a pull request

- Keep the change focused. Explain the problem, user-visible behavior and how you tested it.
- Add a regression test under `tests/` for changed behavior. Use synthetic fixtures, never personal paths or content.
- Preserve trust checks, symlink handling, read limits and cancellation. Prefer Node and Pi APIs to new dependencies.
- Update the README and changelog for user-facing changes. For UI changes, include manual steps or a sanitized capture.
- If the shipped files change, review the allowlist in `tests/package.test.ts`. It checks both the dry run and actual tarball, then starts Pi offline with the extracted package. CI never publishes.
