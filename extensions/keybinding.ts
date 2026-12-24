import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { PermissionsRuntimeState } from "./runtime.js";
import { togglePermissions } from "./shared/toggle.js";

export function registerPermissionsKeybinding(
  pi: ExtensionAPI,
  state: PermissionsRuntimeState,
): void {
  pi.registerShortcut(state.settings.toggleShortcut, {
    description: "Toggle permission checks",
    handler(ctx) {
      togglePermissions(pi, ctx, state);
    },
  });
}
