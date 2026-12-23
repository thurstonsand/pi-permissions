import { describe, expect, it, vi } from "vitest";
import { assignPermissionHookIds } from "../src/enablement.js";
import { syncPermissionsStatus } from "../src/ui/status.js";

function createContext(mode = "tui") {
  const setStatus = vi.fn();
  return {
    ctx: {
      mode,
      ui: { setStatus, theme: { fg: (_color: string, text: string) => text } },
    } as never,
    setStatus,
  };
}

function createHooks() {
  return assignPermissionHookIds([
    {
      name: "Git mutations",
      description: "Protect reviewed git state",
      source: "user",
      permissionRoot: "/permissions",
      modulePath: "/permissions/git.ts",
      handler: () => undefined,
    },
  ]);
}

describe("permissions footer status", () => {
  const hooks = createHooks();

  it("shows the active count in TUI mode", () => {
    const { ctx, setStatus } = createContext();
    syncPermissionsStatus(ctx, hooks, {});
    expect(setStatus).toHaveBeenCalledWith("permissions", "permissions:1/1");
  });

  it("clears the status when hideStatus is enabled", () => {
    const { ctx, setStatus } = createContext();
    syncPermissionsStatus(ctx, hooks, {}, true);
    expect(setStatus).toHaveBeenCalledWith("permissions", undefined);
  });

  it("leaves RPC hosts alone even when hideStatus is enabled", () => {
    const { ctx, setStatus } = createContext("rpc");
    syncPermissionsStatus(ctx, hooks, {}, true);
    expect(setStatus).not.toHaveBeenCalled();
  });
});
