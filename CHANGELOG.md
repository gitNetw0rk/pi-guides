# Changelog

## [0.1.0]

Initial release of Operation Guides for Pi. Find local Markdown guides on demand without adding a guide list to Pi’s system prompt.

### Added

- Browse guides with `/guides`. See which folders Pi searched or skipped, press Enter to preview up to 256 KiB of Markdown, and press Esc to return to the selected guide.
- Search by name with `@guide:`. Suggestions show short descriptions and distinguish guides with the same name by folder.
- Search configured folders by path with `@guides:`. Both completion commands insert only the selected file or folder’s absolute path, not its contents.
- Browse skill bundles in configured guide folders. Each bundle appears once under its folder name with a `[skill]` label. Selecting it inserts the path to `SKILL.md` without activating the skill.
- Configure personal folders in `~/.pi/agent/guides.json`. Trusted projects can extend or replace them in `.pi/guides.json`. Project-defined folders must stay inside Pi’s working directory.
- Override folder settings for one session with `PI_GUIDES_PATH`.
