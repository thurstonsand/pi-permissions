import { describe, expect, it, vi } from "vitest";
import type { PermissionsRuntimeState } from "../extensions/runtime.js";
import { DEFAULT_TOGGLE_SHORTCUT } from "../extensions/shared/settings.js";
import { applyGlobalEnablement, commitEnablement } from "../extensions/shared/toggle.js";
import { assignPermissionHookIds, setAllPermissionHooks } from "../src/enablement.js";
import type { FooterStatusVisibility } from "../src/ui/status.js";

describe("permission enablement commits", () => {
  it("persists one complete snapshot only for an effective state change", () => {
    const [hook] = assignPermissionHookIds([
      {
        name: "Git mutations",
        description: "Protect reviewed git state",
        source: "user",
        permissionRoot: "/permissions",
        modulePath: "/permissions/git.ts",
        handler: () => undefined,
      },
    ]);
    if (!hook) throw new Error("expected runtime hook");

    const appendEntry = vi.fn();
    const pi = { appendEntry } as never;
    const ctx = { hasUI: false } as never;
    const state: PermissionsRuntimeState = {
      hooks: [hook],
      enablement: {},
      settings: { footerStatus: "always", toggleShortcut: DEFAULT_TOGGLE_SHORTCUT },
    };

    const changed = commitEnablement(pi, ctx, state, { [hook.id]: false });
    const unchanged = commitEnablement(pi, ctx, state, { [hook.id]: false });

    expect(changed).toEqual({ active: 0, total: 1 });
    expect(unchanged).toBeUndefined();
    expect(appendEntry).toHaveBeenCalledTimes(1);
    expect(appendEntry).toHaveBeenCalledWith("permissions", {
      hooks: [
        {
          id: hook.id,
          name: "Git mutations",
          source: "user",
          enabled: false,
          changed: true,
        },
      ],
    });
  });

  it("uses the transcript in TUI mode and notifications in RPC mode", () => {
    const [hook] = assignPermissionHookIds([
      {
        name: "Git mutations",
        description: "Protect reviewed git state",
        source: "user",
        permissionRoot: "/permissions",
        modulePath: "/permissions/git.ts",
        handler: () => undefined,
      },
    ]);
    if (!hook) throw new Error("expected runtime hook");

    const tui = createRuntime("tui", hook);
    applyGlobalEnablement(tui.pi, tui.ctx, tui.state, disableAll);
    expect(tui.notify).not.toHaveBeenCalled();

    const rpc = createRuntime("rpc", hook);
    applyGlobalEnablement(rpc.pi, rpc.ctx, rpc.state, disableAll);
    expect(rpc.notify).toHaveBeenCalledWith(
      "Authorization no longer required for 1 permission checks... be careful",
      "warning",
    );
  });

  it("notifies when a global command makes no effective change", () => {
    const [hook] = assignPermissionHookIds([
      {
        name: "Git mutations",
        description: "Protect reviewed git state",
        source: "user",
        permissionRoot: "/permissions",
        modulePath: "/permissions/git.ts",
        handler: () => undefined,
      },
    ]);
    if (!hook) throw new Error("expected runtime hook");

    const runtime = createRuntime("tui", hook, { [hook.id]: false });
    applyGlobalEnablement(runtime.pi, runtime.ctx, runtime.state, disableAll);

    expect(runtime.notify).toHaveBeenCalledWith("Permissions unchanged", "info");
    expect(runtime.appendEntry).not.toHaveBeenCalled();
  });

  it.each<[FooterStatusVisibility, (string | undefined)[]]>([
    ["always", ["permissions:1/2", "permissions:2/2"]],
    ["auto", ["permissions:1/2", undefined]],
    ["hidden", [undefined, undefined]],
  ])(
    "with footerStatus %s, syncs the footer as a hook is disabled and re-enabled",
    (footerStatus, statuses) => {
      const [git, env] = assignPermissionHookIds(
        ["Git mutations", "read env file"].map((name) => ({
          name,
          description: name,
          source: "user" as const,
          permissionRoot: "/permissions",
          modulePath: `/permissions/${name}.ts`,
          handler: () => undefined,
        })),
      );
      if (!git || !env) throw new Error("expected runtime hooks");

      const runtime = createRuntime("tui", git, {}, footerStatus);
      runtime.state.hooks.push(env);
      commitEnablement(runtime.pi, runtime.ctx, runtime.state, { [git.id]: false });
      commitEnablement(runtime.pi, runtime.ctx, runtime.state, { [git.id]: true });

      expect(runtime.statuses).toEqual(statuses);
    },
  );
});

function disableAll(
  enablement: Record<string, boolean>,
  hooks: Parameters<typeof setAllPermissionHooks>[1],
) {
  return setAllPermissionHooks(enablement, hooks, false);
}

function createRuntime(
  mode: "tui" | "rpc",
  hook: ReturnType<typeof assignPermissionHookIds>[number],
  enablement: Record<string, boolean> = {},
  footerStatus: FooterStatusVisibility = "always",
) {
  const appendEntry = vi.fn();
  const statuses: (string | undefined)[] = [];
  const notify = vi.fn();
  return {
    pi: { appendEntry } as never,
    ctx: {
      mode,
      hasUI: true,
      ui: {
        notify,
        setStatus: (_key: string, text: string | undefined) => statuses.push(text),
        theme: { fg: (_color: string, text: string) => text },
      },
    } as never,
    state: {
      hooks: [hook],
      enablement,
      settings: { footerStatus, toggleShortcut: DEFAULT_TOGGLE_SHORTCUT },
    },
    appendEntry,
    notify,
    statuses,
  };
}
