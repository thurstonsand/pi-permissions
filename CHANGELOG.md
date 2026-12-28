# Release notes

## [Unreleased]

### Changed

- Advertise the permissions plugin to Pi Roam's npm plugin discovery
- Update `minimatch` to `11.0.23` for permission package matching

## [0.15.0] - 2026-12-24

### Added

- `permissions.footerStatus` in `settings.json` controls the `permissions:<active>/<total>` count in the TUI footer. `"always"`, the default, keeps it as it was, `"auto"` shows it only while a permission is disabled, and `"hidden"` never shows it.

## [0.14.1] - 2026-12-22

### Fixed

- Pi Roam can install the plugin from npm with `pi-roam plugin install npm:@thurstonsand/pi-permissions`. In 0.14.0 that install loaded, then blocked every tool call because Pi's own packages were missing. `pi install npm:@thurstonsand/pi-permissions` still doesn't download them.

## [0.14.0] - 2026-12-22

### Added

- Pi Roam can run existing permission hooks. Install the plugin separately in Roam to review highlighted tool calls and reply with a note from the transcript or Inbox.

### Changed

- Updated the runtime lockfile to `minimatch` 11.0.19 for permission package matching and `web-tree-sitter` 0.27.3 for Bash parsing.

## [0.13.0] - 2026-12-03

Verified against Pi 1.8.0. Permission requests now work in RPC hosts such as T3 Code. Breaking: the prompt's Edit choice and the `editLabel` request option are gone, and Pi 1.8.0 is now the minimum.

### Added

- Permission requests work in RPC mode (`pi --mode rpc`), such as Pi inside T3 Code, instead of always being blocked. The host shows a select dialog with the request's header, description, and the tool call in a code block, offering approve, approve and don't ask again this session, and reject. Rejecting aborts the turn; an answer you type yourself instead rejects the call, tells the agent why, and lets the turn continue. Notes on approvals and highlights stay TUI-only, and the `permissions:<active>/<total>` status appears only in the TUI footer, since RPC hosts cannot hide it.

### Changed

- Requires Pi 1.8.0 or later, for the terminal key decoder approver notes now use. The peer dependency range stays `*`, so npm does not enforce this; update Pi first.
- The permission prompt's header reads "Authorization required: <name>", without the leading `!`.

### Fixed

- Approver notes accept printable keystrokes sent with the Kitty keyboard protocol or xterm `modifyOtherKeys`.

### Removed

- **Breaking:** the prompt's Edit choice for bash commands, along with its external-editor support and the `editLabel` request option. The prompt now offers only approve and reject.

## [0.12.6] - 2026-11-22

### Changed

- Pi's packages are peer dependencies at any version (`*`) instead of `>=1.5.0`, as Pi's package guidance asks. Pi supplies them to every extension it loads, so the range was a floor nothing enforced.

### Fixed

- The permission prompt's edit pane shows your configured external-editor shortcuts instead of always showing `ctrl+g`. The label is still clickable if you remove the shortcut.

## [0.12.5] - 2026-11-02

### Changed

- Requires Node 22.19.0 or later, the same as Pi, with no upper bound. `engines` used to admit Node 20, which Pi itself refuses to run on, and to stop at Node 25, so installing on Node 26 warned about an unsupported engine.

## [0.12.4] - 2026-11-02

Verified against Pi 1.5.0.

### Added

- While a permission request waits for an answer, terminals that support program status (OSC 7501), such as Rex and iTerm2, show Pi as waiting on a permission instead of working.

### Changed

- Requires Pi 1.5.0 or later. Older Pi trusts a project whose `.pi` holds only permission modules even after you save "Do not trust" for it or a parent directory.
- Project permissions load only once you trust the project, through Pi's trust prompt or by saving "Trust" with `/trust`. Pi trusts a project on its own when its `.pi` holds nothing Pi gates, such as only `.pi/permissions`, so a freshly cloned repository's permission modules ran without anyone agreeing to it. They now stay unloaded, with a notice pointing to `/trust`.

### Fixed

- PageUp and PageDown in `/permissions` follow your `tui.select.pageUp` and `tui.select.pageDown` keybindings.
- Updated `minimatch` to 11.0.3, which fixes GHSA-g3hv-75wg-m249. Package filter patterns never reached the affected code path, but installs no longer carry the flagged version.

## [0.12.3] - 2026-10-23

Verified against Pi 1.4.0.

### Changed

- Requires Pi 1.4.0 or later.
- Permission modules can import `@earendil-works/pi-ai/models` without package machinery, alongside the other bundled Pi subpaths.

### Fixed

- Concurrent requests from nested tool calls, such as a script that runs several commands at once, now all get a prompt, stacked newest first. On older Pi one of the prompts was lost and the turn never finished.
- "Don't ask again" now also dismisses the other prompts that hook was still showing, so their calls go ahead instead of asking about a check you just turned off.
- The working line keeps announcing a pending request until the last stacked prompt is answered, instead of reverting to "Working" after the first.

## [0.12.2] - 2026-10-16

Verified against Pi 1.3.0.

### Fixed

- Permission requests in RPC mode (`pi --mode rpc`) are now blocked with a clear reason instead of failing with a `TypeError`. The prompt only exists in the TUI, so the agent is told that confirmation was required but no UI is available.
- The edit prompt shows a single cursor again on Pi 1.2 and later. Pi's editor changed how it paints its cursor, so the command field kept its own cursor while the note field had focus.

## [0.12.1] - 2026-10-06

Verified against Pi 1.0.4.

### Changed

- Developed and tested against Pi 1.0.4. The extension's code is unchanged; Pi 1.0.3 and 1.0.4 introduce no breaking changes for permission hooks, prompts, or nested codemode and MCP calls.

## [0.12.0] - 2026-10-04

Supports Pi 1.0, its built-in MCP, and codemode.

### Added

- Permission hooks receive `input.tool.annotations`, the hints a tool declares (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`). Pi's built-in MCP passes along the hints each server declares, so a hook can skip read-only MCP tools and ask before the rest. See the new "Ask before MCP tools that change something" example.

### Changed

- Requires Pi 0.99 or later for nested tool calls.
- The GitHub release example matches Pi's built-in MCP tool names (`mcp__<server>__<tool>`) instead of `pi-mcp-adapter`.

### Fixed

- Approval notes no longer strip a tool's structured result. A noted `bash` call inside a script now still returns bash's structured output.

## [0.11.0] - 2026-08-22

Prompts now wait their turn.

### Added

- Prompts default to highlighting the matched piece; still overridable with a custom highlight if desired.

### Fixed

- A bug where a prompt and a different overlay (such as `/permissions`) popping at the same time presents a confusing UX. Now, the prompt just waits for other overlays to close before popping.

## [0.10.1] - 2026-08-12

Keeps long tool calls reviewable.

### Fixed

- The tool detail now renders in its own box, labeled with the tool name, and windows its content when the command is taller than the terminal. `f` and `b` page through the window, and a tag on the box's bottom border counts the lines off-screen in each direction. Previously an oversized command pushed the choices off the viewport and the approver had to decide blind.

## [0.10.0] - 2026-08-04

Adds a don't-ask-again prompt outcome.

### Added

- Added a "Don't ask again" outcome to permission prompts: `ctrl+s` approves the tool call and disables the deciding permission check for the rest of the session branch, exactly as if you had approved and then run `/permissions disable <name>`. Any note drafted on the approve choice travels with the approval.

### Changed

- Mirror-environment dependency pins now live only on the `downgrade` branch; the published package no longer carries `overrides`.

## [0.9.0] - 2026-07-17

Adds guided permission authoring.

### Added

- Added the user-invoked `/skill:create-permission` skill for turning plain-language tool-call policies into user-, project-, or package-level permission modules and testing them through Pi.

## [0.8.0] - 2026-07-13

Adds editable bash approval prompts.

### Breaking

- Permission enablement now uses a strict hook-snapshot session format. Existing branch-local permission state entries are ignored, so affected hooks return to enabled by default until changed again.

### Added

- Added an Edit outcome for bash permission prompts, including multiline command editing, optional notes, `$EDITOR` support, and agent-facing context showing the command that actually ran.
- Added durable, branch-local transcript cards for permission enablement transitions, with compact summaries and expanded per-hook state.
- Added `editLabel` to permission request prompt customization.
- Added runnable example permission modules for common git, removal, environment-file, and GitHub release workflows.

### Changed

- Raised the minimum supported `@earendil-works/pi-*` versions to `0.80.4`.

## [0.7.3] - 2026-07-08

### Fixed

- Multi-line highlight spans now keep their emphasis color on every wrapped line instead of only the first.

## [0.7.2] - 2026-07-08

### Changed

- Pinned `node-addon-api` to `8.8.0`.

## [0.7.1] - 2026-07-08

### Changed

- Pinned `web-tree-sitter` to `0.26.8`.

## [0.7.0] - 2026-07-08

Adds predicate-based command matching for bash permission rules.

### Added

- Added `where` to `matchCommand()`'s `CommandSpec` — an arbitrary `(command) => boolean` predicate that narrows matches alongside `subcommands`.

## [0.6.0] - 2026-07-08

Adds structural shell command parsing for bash permission rules.

### Added

- Added `parseShellCommand()`, `matchCommand()`, and `gitValueFlags` for bash command parsing and program/subcommand matching.
- Added precomputed highlight span arrays as a `request({ highlight })` option.

### Changed

- Permission hook evaluation now skips a throwing hook, continues evaluating later hooks, and reports the failure as a warning notification.
- Added `tree-sitter-bash` and `web-tree-sitter` as dependencies for shell command parsing.

## [0.5.0] - 2026-07-07

Simplifies permission hook authoring and adds request prompt highlights.

### Breaking

- Removed the `matcher` field from permission hooks. Handlers should return `undefined` when a tool call is not relevant.

### Added

- Added request prompt highlights through `highlight` on `request()` prompts.
- Added `highlightSpans()` for resolving literal, RegExp, and callback-based highlight spans.

### Changed

- Updated README examples to use handler-based filtering and highlight offending command fragments.

## [0.4.0] - 2026-07-07

Tracks permission enablement per hook instead of a single global switch.

### Added

- Added per-hook enablement: enable or disable individual permission hooks for the current session branch.
- Added an interactive `/permissions` modal with keyboard navigation, scrolling, draft edits, and save/cancel.
- Added targeted `/permissions enable <name>` and `/permissions disable <name>` for a single hook by exact, case-insensitive name.

### Changed

- `/permissions enable`, `/permissions disable`, and the `Alt+P` shortcut now apply to all currently loaded hooks, and the footer shows the active/loaded count (for example `permissions:3/5`).
- Agent-facing approval, block, and rejection messages now name the permission hook consistently.

## [0.3.0] - 2026-06-29

Adds package-level permission hooks.

### Added

- Added package-bundled permissions through Pi package `pi.permissions` metadata and top-level `permissions/` convention directories.
- Added package permission filtering with Pi-style include, exclude, force-include, force-exclude, and empty-array disable semantics.
- Added `PermissionSource` metadata on registered hooks and load errors.

### Changed

- Added `minimatch` as a runtime dependency for package permission filter matching.

## [0.2.0] - 2026-06-28

Simplifies the permission decision model and adds small authoring helpers.

### Breaking

- Authors returning `{ decision: "pass" }` should return `undefined` instead.

### Added

- Added `request()` and `block()` helpers for terminal permission decisions.
- Added `isCustomToolInput()` for narrowing custom tools by name.

### Changed

- Removed the explicit `pass` decision. Permission hooks now return `undefined` when they do not make a terminal decision.
- Custom tool inputs now expose record-shaped input data.

## [0.1.4] - 2026-06-28

Initial release of `@thurstonsand/pi-permissions`.

### Added

- Added permission hook loading for user-level modules and trusted project-level modules.
- Added the public permission hook API, matcher helpers, and typed tool input helpers.
- Added interactive request prompts, pending approval state, and a permissions summary UI.
- Added `/permissions` for viewing loaded hooks and toggling checks per session branch.
- Added configurable toggle shortcut support via `permissions.toggleShortcut` (`alt+p` by default).
