import { CONFIG_DIR_NAME, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { PermissionEnablement, RuntimePermissionHook } from "../src/enablement.js";
import type { LoadedPermissionsRuntime } from "../src/runtime.js";
import type { PermissionsSettings } from "./shared/settings.js";

export interface PermissionsRuntimeState {
  enablement: PermissionEnablement;
  hooks: RuntimePermissionHook[];
  settings: PermissionsSettings;
}

export function notifyLoadProblems(ctx: ExtensionContext, loaded: LoadedPermissionsRuntime): void {
  if (!ctx.hasUI) return;
  if (loaded.skippedUntrustedProject) {
    ctx.ui.notify(
      `Project permissions in ${CONFIG_DIR_NAME}/permissions were not loaded because this project has no trust decision. Run /trust and restart pi to load them.`,
      "warning",
    );
  }
  for (const error of loaded.errors) {
    ctx.ui.notify(`Failed to load permission module ${error.path}: ${error.error}`, "warning");
  }
}
