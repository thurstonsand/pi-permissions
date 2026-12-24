# @thurstonsand/pi-permissions

`pi-permissions` adds a permissions gate for Pi tool calls. You can write small TypeScript modules that inspect a pending tool call and either let it pass, ask the approver, or block it before it runs.

## Install

Requires Pi 1.8.0 or later.

```bash
pi install npm:@thurstonsand/pi-permissions
```

Restart Pi after installing.

The package includes a user-only skill that helps you author and test permissions:

```text
/skill:create-permission Ask before the agent pushes Git commits
```

For local development from a clone:

```bash
pi -e ./extensions/index.ts
```

### Pi Roam

Roam doesn't load Pi CLI extensions. Install the plugin once on the machine running Roam. With Roam running:

```bash
pi-roam plugin install npm:@thurstonsand/pi-permissions
```

Use 0.14.1 or later. Roam checks npm for updates daily and offers them on its Plugins page, or run `pi-roam plugin update`. To install it without the command, list `npm:@thurstonsand/pi-permissions` in `plugins.sources` in the server's `pi.json`.

If you installed Roam with the pi.dev installer, both ways fail with "npm isn't available to this Pi", because those builds include no npm. Install the package with your own npm, then give Roam its folder:

```bash
npm install --prefix ~/.pi/roam-plugins @thurstonsand/pi-permissions
pi-roam plugin install ~/.pi/roam-plugins/node_modules/@thurstonsand/pi-permissions
```

Keep the folder in place. To update, run `npm install --prefix ~/.pi/roam-plugins @thurstonsand/pi-permissions@latest`, then restart Roam with `pi-roam restart`.

For local development, run `npm ci` in a checkout and install the folder with `pi-roam plugin install "$PWD"`. Keep the folder in place, and run `pi-roam apply` after editing it.

The worker reads the server user's existing Pi permissions and installed Pi packages. On **This device**, it also loads project permissions and project packages for the session's working folder if Pi has a saved trust decision allowing it. Use `/trust` in the Pi CLI in that folder if needed. Start a new session after changing permissions or trust.

For remote machines, only the server's user hooks and global packages apply. Hooks run on the server, so filesystem reads inside a hook still read the server's files. Roam passes its own tool names and arguments and doesn't supply CLI tool annotations. A missing working folder, module load error or thrown hook blocks the call.

## Where you can write permissions

| Scope   | Location                                           | Loads when                                    |
| ------- | -------------------------------------------------- | --------------------------------------------- |
| User    | `~/.pi/agent/permissions/*.ts`                     | Every session                                 |
| Project | `.pi/permissions/*.ts`                             | You trusted the project                       |
| Package | `pi.permissions` or `permissions/` in a Pi package | The package is installed and not filtered out |

Permission modules are TypeScript modules, using the same basic trust model as Pi extensions. Project permissions only load once you trust the project, through Pi's trust prompt or by saving "Trust" with `/trust`. When Pi trusts a project on its own because its `.pi` holds nothing Pi gates, such as only `.pi/permissions`, those permissions stay unloaded and a notice points to `/trust`.

Hooks run in this order:

1. project-level permissions
2. user-level permissions
3. package-level permissions

and stops on the first hook that requests or blocks.

## Writing a permission module

A permission module default-exports a function. Register checks with `api.onToolUse()`. This module is also available as [`examples/git-commit.ts`](examples/git-commit.ts):

```ts
import {
  gitValueFlags,
  matchCommand,
  matchTool,
  request,
  type PermissionsAPI,
} from "@thurstonsand/pi-permissions";

const gitCommit = matchCommand({
  program: "git",
  subcommands: ["commit"],
  valueFlags: gitValueFlags,
  onMatch: () => request({ guidance: "Review the commit message before approving." }),
});

export default function permissions(api: PermissionsAPI) {
  api.onToolUse({
    name: "git commit",
    description: "Ask before the agent creates a commit.",
    handler(input) {
      return matchTool(input.tool, { bash: gitCommit });
    },
  });
}
```

![Git commit approval prompt](images/example-git-commit.png)

Each hook has:

- `name`: short label shown in prompts and logs
- `description`: explanation shown to the approver if a request is made
- `handler`: code that returns a decision, or returns nothing to keep evaluating other hooks

Handlers receive a `PermissionInput`:

```ts
input.cwd; // current Pi working directory
input.permissionRoot; // directory containing the permission module
input.tool; // normalized tool input
```

For built-in tools, `input.tool` includes typed convenience fields:

```ts
bash.command;
read.projectPath;
edit.absolutePath;
write.path;
```

For custom tools, use `isCustomToolInput()` or the `custom` branch of `matchTool()` to narrow by exact tool name.

Any tool may carry `tool.annotations`, the unverified hints its author declares (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`). Pi's built-in MCP support names tools `mcp__<server>__<tool>` and passes along the hints each server declares.

Hooks also see calls that tools make on the model's behalf, such as the tool calls inside a `codemode` script. Approval notes on those calls are relayed to the agent on the calling tool's result.

Decisions are one of:

```ts
return request(); // default request behavior
return request({
  guidance: "Check the target environment.",
  highlight: /production|prod-db/i,
  approveLabel: "Approve",
  rejectLabel: "Reject",
});
return block("Do not edit generated files directly.");
```

`guidance` adds request-specific text to the prompt. `highlight` emphasizes offending fragments of the tool detail with a string, RegExp, array of either, precomputed spans, or a callback that returns spans. If no highlight is provided, it uses the matched command by default. `approveLabel` and `rejectLabel` change the button labels for that request.

A highlight callback receives the rendered tool detail and returns half-open `{ start, end }` offsets. Use `highlightSpans(detail, pattern)` inside a callback when you need pattern matching plus a little extra filtering.

Useful exports:

| Export                          | Use                                                 |
| ------------------------------- | --------------------------------------------------- |
| `PermissionsAPI`                | Type for the module factory argument                |
| `request()`                     | Ask the approver before the tool runs               |
| `block()`                       | Block the tool with an agent-facing reason          |
| `matchTool()`                   | Branch on built-in and custom tool inputs           |
| `highlightSpans()`              | Resolve highlight strings, RegExps, and spans       |
| `parseShellCommand()`           | Parse bash into span-carrying simple commands       |
| `matchCommand()`                | Match bash by program, subcommand, or predicate     |
| `gitValueFlags`                 | Git value-taking flags for subcommand resolution    |
| `isBashToolInput()`             | Narrow a normalized tool input to Pi's `bash` tool  |
| `isReadToolInput()`             | Narrow to Pi's `read` tool                          |
| `isEditToolInput()`             | Narrow to Pi's `edit` tool                          |
| `isWriteToolInput()`            | Narrow to Pi's `write` tool                         |
| `isGrepToolInput()`             | Narrow to Pi's `grep` tool                          |
| `isFindToolInput()`             | Narrow to Pi's `find` tool                          |
| `isLsToolInput()`               | Narrow to Pi's `ls` tool                            |
| `isCustomToolInput(tool, name)` | Narrow to an extension/custom Pi tool by exact name |

## Examples

Every example below is also available as a runnable module in [`examples/`](examples/). Copy one into your user- or project-level permissions directory and adapt it to your workflow.

### [Ask before recursive forced removal](examples/destructive-removal.ts)

```ts
import {
  matchCommand,
  matchTool,
  request,
  type SimpleCommand,
  type PermissionsAPI,
} from "@thurstonsand/pi-permissions";

function isDestructiveRemoval(cmd: SimpleCommand): boolean {
  return cmd.programName === "rm"
    ? cmd.hasFlag("-r", "-R", "--recursive") && cmd.hasFlag("-f", "--force")
    : cmd.hasFlag("-delete");
}

const destructiveRemoval = matchCommand({
  program: ["rm", "find"],
  where: isDestructiveRemoval,
  onMatch: ({ commands }) => request({ highlight: commands.map((cmd) => cmd.span) }),
});

export default function permissions(api: PermissionsAPI) {
  api.onToolUse({
    name: "destructive removal",
    description: "Ask before recursive forced removal or find deletion.",
    handler(input) {
      return matchTool(input.tool, { bash: destructiveRemoval });
    },
  });
}
```

![Destructive removal approval prompt](images/example-destructive-removal.png)

`where` narrows matches by an arbitrary predicate the same way `subcommands` narrows by name; `onMatch` only fires when at least one command passes all filters.

### [Block reading `.env`](examples/block-env-read.ts)

```ts
import { block, matchTool, type PermissionsAPI } from "@thurstonsand/pi-permissions";

export default function permissions(api: PermissionsAPI) {
  api.onToolUse({
    name: "read env file",
    description: "Do not expose local secrets to the LLM.",
    handler(input) {
      return matchTool(input.tool, {
        read(tool) {
          if (tool.projectPath === ".env") {
            return block("Reading .env could expose local secrets to the LLM.");
          }
        },
      });
    },
  });
}
```

![Blocked .env read](images/example-block-env-read.png)

### [Ask before MCP tools that change something](examples/mcp-writes.ts)

```ts
import { type PermissionsAPI, request } from "@thurstonsand/pi-permissions";

export default function permissions(api: PermissionsAPI) {
  api.onToolUse({
    name: "MCP writes",
    description: "Ask before an MCP tool that is not read-only.",
    handler(input) {
      const { toolName, annotations } = input.tool;
      if (!toolName.startsWith("mcp__") || annotations?.readOnlyHint) return undefined;
      return request();
    },
  });
}
```

MCP servers that omit `readOnlyHint` are treated as able to change things, matching the MCP default.

### [Ask before a specific MCP tool](examples/github-release.ts)

Pi names MCP tools `mcp__<server>__<tool>`, after the server key in `mcp.json`, with any character other than letters, digits, and `_` replaced by `_`. If a server named `github` exposes `create_release`, you can match it like any other Pi tool. This works for direct tools and for calls made from `codemode` alike.

```ts
import { matchTool, request, type PermissionsAPI } from "@thurstonsand/pi-permissions";

export default function permissions(api: PermissionsAPI) {
  api.onToolUse({
    name: "GitHub release",
    description: "Ask before creating a GitHub release over MCP.",
    handler(input) {
      return matchTool(input.tool, {
        custom: {
          mcp__github__create_release() {
            return request({
              guidance: "Check the tag, target repository, and release notes.",
              approveLabel: "Create release",
              rejectLabel: "Cancel release",
            });
          },
        },
      });
    },
  });
}
```

![GitHub release approval prompt](images/example-github-release.png)

## Package-bundled permissions

A Pi package can ship permissions alongside the pi-native extensions, skills, prompts, or themes.

```json
{
  "name": "my-pi-package",
  "pi": {
    "extensions": ["./extensions/index.ts"],
    "permissions": ["./permissions/index.ts"]
  }
}
```

If `pi.permissions` is omitted, `pi-permissions` also checks for a top-level `permissions/` directory.

And you can choose exactly which permissions to use in your pi settings where you declare that package:

```json
{
  "packages": [
    {
      "source": "npm:my-pi-package",
      "permissions": ["permissions/*.ts", "!permissions/legacy.ts"]
    }
  ]
}
```

An empty `permissions` array disables permissions from that package.

## Responding to permission requests

When a hook returns `request()`, Pi pauses before running the tool.

Approving runs the tool. If the approver adds a note, that note is passed back into the session as context.

In the TUI, rejecting blocks the tool. A rejection with a note tells the agent how to proceed; a rejection without a note aborts the current turn. Hitting `esc` also aborts the turn.

`ctrl+s` approves and disables the deciding permission check for the rest of the session branch, exactly as if you had approved and then run `/permissions disable <name>`. Any note drafted on the approve choice still travels with the approval.

### In Pi Roam

Answer directly in the transcript or Inbox. Clicking a label sends that choice immediately. Use the speech bubble to add a note first. Both approval choices share a draft. Rejection has its own.

On desktop, focus the prompt and use `↑` and `↓` to select, `Enter` to send, and `f` and `b` to page through a long call. `1` through `3` send immediately until you open a note with `Tab`, then they only select. `Shift+Tab` or `Esc` closes the note without losing the draft. On a phone, `Enter` adds a line. Tap the arrow to send the note.

Reject with a note to block the call and let the agent continue with your feedback. Reject without a note, press `Esc` outside the note in the focused prompt, or decline from the Inbox to end the turn. Other calls in the same round can still finish. A hook that blocks a call automatically sends its reason back to the agent and lets it continue.

Anyone with the Participant role or higher can answer. **Don’t ask again this session** approves the call and disables the deciding hook for future calls in that Roam session, including its subagents. Other open requests still need an answer. Roam doesn't have the TUI's `/permissions` command.

### In RPC hosts

When Pi runs in RPC mode, for example inside T3 Code, the request arrives as a select dialog the host renders. Its title is the same header and description, followed by the tool call in a Markdown code block, and it offers three choices: approve, approve and don't ask again this session, and reject. Rejecting aborts the turn. If the host lets you type your own answer, any text other than one of the choices rejects the call and tells the agent why, without aborting the turn. RPC doesn't support notes on approvals or highlights.

The host can't be told to withdraw a dialog, so "don't ask again" leaves that check's other open requests on screen and answerable.

## Managing permissions

Use `/permissions` to review loaded hooks and choose which permission checks are enabled in the current session branch.

![Permissions summary](images/permissions-summary.png)

Inside the permissions modal:

- `j`/`k` or arrow keys navigate
- `space` toggles the selected permission
- `g` toggles all currently loaded permissions
- `enter` saves and closes
- `esc` closes without saving

Commands:

```text
/permissions
/permissions enable
/permissions disable
/permissions enable Git mutations
/permissions disable Git mutations
```

`/permissions enable` and `/permissions disable` apply to all permissions.

You can also toggle all currently loaded permissions via `Alt+P`.

### Settings

Settings live under `permissions` in `~/.pi/agent/settings.json`. These are the defaults:

```json
{
  "permissions": {
    "footerStatus": "always",
    "toggleShortcut": "alt+p"
  }
}
```

`toggleShortcut` is the key that toggles all loaded permissions.

By default, the TUI footer always shows how many permissions are active, as `permissions:<active>/<total>`. Set `footerStatus` to change that:

- `"always"` (default) shows the count in every session.
- `"auto"` shows it only while at least one permission is disabled.
- `"hidden"` never shows it. `/permissions` still lists what is enabled.

Run `/reload` after changing settings.

## Development

This repo uses mise for local commands.

```bash
mise run check
mise run test
```

Run Pi against the local extension entrypoint:

```bash
pi -e ./extensions/index.ts
```
