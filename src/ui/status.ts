import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
  getPermissionEnablementStatus,
  type PermissionEnablement,
  type RuntimePermissionHook,
} from "../enablement.js";

export const FOOTER_STATUS_VISIBILITIES = ["always", "auto", "hidden"] as const;
export type FooterStatusVisibility = (typeof FOOTER_STATUS_VISIBILITIES)[number];

export function syncPermissionsStatus(
  ctx: ExtensionContext,
  hooks: readonly RuntimePermissionHook[],
  enablement: PermissionEnablement,
  visibility: FooterStatusVisibility,
): void {
  // RPC hosts have no way to hide a status key, so the count would sit in their
  // banner on every session; it stays a TUI footer item.
  if (ctx.mode !== "tui") return;

  const status = getPermissionEnablementStatus(hooks, enablement);
  const visible =
    visibility === "always" || (visibility === "auto" && status.active < status.total);
  if (!visible) {
    ctx.ui.setStatus("permissions", undefined);
    return;
  }

  const color =
    status.total === 0 ? "muted" : status.active === status.total ? "accent" : "warning";
  ctx.ui.setStatus(
    "permissions",
    ctx.ui.theme.fg(color, `permissions:${status.active}/${status.total}`),
  );
}
