import { getAgentDir, ProjectTrustStore } from "@earendil-works/pi-coding-agent";
import type { PermissionEnablement } from "./enablement.js";
import { highlightSpans } from "./highlight.js";
import { checkPermission, loadRuntimeHooks } from "./runtime.js";
import { permissionToolInputFromToolCall } from "./tool-input.js";

export async function loadGate(cwd: string, local: boolean) {
  const trusted = local && new ProjectTrustStore(getAgentDir()).get(cwd) === true;
  const { hooks, errors } = await loadRuntimeHooks(cwd, trusted);
  if (errors.length) throw new Error(errors.map((e) => `${e.path}: ${e.error}`).join("\n"));

  return async (
    call: { id: string; name: string; arguments: Record<string, unknown> },
    enabled: PermissionEnablement,
  ) => {
    const tool = permissionToolInputFromToolCall(
      {
        type: "tool_call",
        toolCallId: call.id,
        toolName: call.name,
        input: call.arguments,
      },
      cwd,
      undefined,
    );
    const { request, block, failures } = await checkPermission(hooks, enabled, { cwd, tool });
    if (failures.length)
      throw new Error(failures.map((f) => `${f.hook.name}: ${f.error}`).join("\n"));
    if (block) return { block };
    if (!request) return;
    const { hook, view } = request;
    return {
      id: hook.id,
      input: {
        hookName: hook.name,
        header: view.header,
        ...view.labels,
        tool: view.toolName,
        detail: view.detail,
        spans: view.highlight
          ? highlightSpans(view.detail, view.highlight).map(({ start, end }) => ({ start, end }))
          : [],
      },
    };
  };
}
