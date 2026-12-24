import type {
  ExtensionAPI,
  ExtensionContext,
  ToolCallEvent,
} from "@earendil-works/pi-coding-agent";
import {
  isPermissionHookEnabled,
  type RuntimePermissionHook,
  setPermissionHookEnabled,
} from "../src/enablement.js";
import type { PermissionHookFailure } from "../src/evaluator.js";
import type { PendingApprovalNotes } from "../src/pending-approvals.js";
import {
  formatAgentFacingNoUiReason,
  formatAgentFacingRejectionReason,
  formatAgentFacingToolResultNote,
  formatHumanFacingApprovalNotification,
  formatHumanFacingPendingRequestMessage,
  formatHumanFacingRejectionNotification,
  formatHumanFacingSessionDisableNotification,
} from "../src/presentation.js";
import { checkPermission, loadRuntimeHooks } from "../src/runtime.js";
import { restorePermissionsState } from "../src/state.js";
import { permissionToolInputFromToolCall } from "../src/tool-input.js";
import { showDialogGate } from "../src/ui/dialog-prompt.js";
import { waitForOverlaysToClear } from "../src/ui/overlay-gate.js";
import { PendingRequests } from "../src/ui/pending-request.js";
import { type PermissionGateResult, showPermissionGate } from "../src/ui/permission-prompt.js";
import { syncPermissionsStatus } from "../src/ui/status.js";
import { notifyLoadProblems, type PermissionsRuntimeState } from "./runtime.js";
import { commitEnablement } from "./shared/toggle.js";

export function registerPermissionHooks(
  pi: ExtensionAPI,
  state: PermissionsRuntimeState,
  pendingApprovalNotes: PendingApprovalNotes,
): void {
  const notifiedHookFailures = new Set<string>();
  const pendingRequests = new PendingRequests();
  const openPrompts = new Set<{ hook: RuntimePermissionHook; retract: AbortController }>();

  async function restoreSession(ctx: ExtensionContext): Promise<void> {
    pendingApprovalNotes.discardOutstandingNotes();
    notifiedHookFailures.clear();
    const loaded = await loadRuntimeHooks(ctx.cwd, ctx.isProjectTrusted());
    state.hooks = loaded.hooks;
    state.enablement = restorePermissionsState(ctx);
    syncPermissionsStatus(ctx, state.hooks, state.enablement, state.settings.footerStatus);
    notifyLoadProblems(ctx, loaded);
  }

  pi.on("session_start", async (_event, ctx) => restoreSession(ctx));
  pi.on("session_tree", async (_event, ctx) => restoreSession(ctx));
  pi.on("session_before_fork", async (_event, ctx) => restoreSession(ctx));
  pi.on("turn_end", () => pendingApprovalNotes.discardOutstandingNotes());

  pi.on("tool_result", async (event) => {
    const notes = pendingApprovalNotes.route(
      event.toolCallId,
      event.toolName,
      event.parentToolCallId,
    );
    if (notes.length === 0) return undefined;

    return {
      content: [
        ...notes.map((note) => ({
          type: "text" as const,
          text: `${formatAgentFacingToolResultNote(note)}\n`,
        })),
        ...event.content,
      ],
      // Pi drops structuredContent when content is replaced without it; the
      // prepended note leaves the structured result accurate.
      ...(event.structuredContent !== undefined
        ? { structuredContent: event.structuredContent }
        : {}),
    };
  });

  pi.on("tool_call", async (event, ctx) => {
    const { failures, block, request } = await checkPermission(state.hooks, state.enablement, {
      cwd: ctx.cwd,
      tool: permissionToolInputFromToolCall(
        event,
        ctx.cwd,
        pi.getAllTools().find((tool) => tool.name === event.toolName)?.annotations,
      ),
    });
    notifyHookFailures(ctx, failures, notifiedHookFailures);
    if (block) return blockToolCall(event, block, pendingApprovalNotes);
    if (!request) return;
    const { hook, view } = request;

    if (!ctx.hasUI) {
      return blockToolCall(
        event,
        formatAgentFacingNoUiReason(view.toolName, hook.name),
        pendingApprovalNotes,
      );
    }

    // The pending window opens the moment the hook decides to ask and closes
    // when the approver answers, so the announcement and the attention ping
    // cover the wait for a clear screen as well as the prompt itself.
    const pending = pendingRequests.announce(
      ctx,
      formatHumanFacingPendingRequestMessage(hook.name),
    );
    pi.events.emit("glimpseui:attention:request", {
      attentionId: event.toolCallId,
      label: hook.name,
    });

    const openPrompt = { hook, retract: new AbortController() };
    let result: PermissionGateResult | undefined;
    try {
      if (ctx.mode === "tui") await waitForOverlaysToClear(ctx);

      // The approver can disable the deciding hook while this request waited,
      // from the pane they were in or by saying not to ask again on another
      // request, which retracts the question we were about to ask.
      if (!isPermissionHookEnabled(state.enablement, hook)) return undefined;

      if (ctx.mode === "tui") {
        openPrompts.add(openPrompt);
        result = await showPermissionGate(ctx, view, openPrompt.retract.signal);
      } else {
        // Not added to openPrompts: Pi's RPC protocol cannot tell the host to
        // withdraw a dialog, so a retracted one would stay on the host's screen
        // with an answer nobody reads. It stays answerable instead.
        result = await showDialogGate(ctx, view);
      }
    } finally {
      openPrompts.delete(openPrompt);
      pi.events.emit("glimpseui:attention:resolve", {
        attentionId: event.toolCallId,
      });
      pending.end();
    }

    if (!result) return undefined;

    const outcome = handlePromptResult(ctx, event, hook.name, result, pendingApprovalNotes);

    if (result.kind === "allow" && result.forSession) {
      commitEnablement(pi, ctx, state, setPermissionHookEnabled(state.enablement, hook, false));
      ctx.ui.notify(formatHumanFacingSessionDisableNotification(hook.name), "warning");

      // Concurrent requests stack their prompts, so the same hook may still be
      // asking about other calls. Its approver just said not to.
      for (const open of openPrompts) {
        if (!isPermissionHookEnabled(state.enablement, open.hook)) open.retract.abort();
      }
    }

    return outcome;
  });
}

function notifyHookFailures(
  ctx: ExtensionContext,
  failures: readonly PermissionHookFailure[],
  notifiedHookFailures: Set<string>,
): void {
  if (!ctx.hasUI) return;
  for (const failure of failures) {
    const key = `${failure.hook.modulePath}:${failure.hook.name}`;
    if (notifiedHookFailures.has(key)) continue;
    notifiedHookFailures.add(key);

    ctx.ui.notify(
      `Permission hook ${failure.hook.name} failed: ${String(failure.error)}`,
      "warning",
    );
  }
}

function handlePromptResult(
  ctx: ExtensionContext,
  event: ToolCallEvent,
  hookName: string,
  result: PermissionGateResult,
  pendingApprovalNotes: PendingApprovalNotes,
): { block: true; reason: string } | undefined {
  switch (result.kind) {
    case "allow":
      if (result.note) {
        ctx.ui.notify(
          formatHumanFacingApprovalNotification({
            hookName,
            note: result.note,
          }),
          "warning",
        );
        pendingApprovalNotes.rememberForToolResult(event.toolCallId, {
          kind: "approval",
          hookName,
          note: result.note,
        });
      }
      return undefined;
    case "reject": {
      ctx.ui.notify(formatHumanFacingRejectionNotification(hookName, result.note), "warning");
      if (result.abort) {
        setTimeout(() => ctx.abort(), 0);
      }
      return blockToolCall(
        event,
        formatAgentFacingRejectionReason(hookName, result.note),
        pendingApprovalNotes,
      );
    }
  }
}

function blockToolCall(
  event: ToolCallEvent,
  reason: string,
  pendingApprovalNotes: PendingApprovalNotes,
): { block: true; reason: string } {
  // A nested call's block reason only reaches the script that made it, which
  // may swallow it, so the model also hears about it on the calling tool's result.
  if (event.parentToolCallId) {
    pendingApprovalNotes.rememberForToolResult(event.parentToolCallId, {
      kind: "nested",
      toolName: event.toolName,
      note: { kind: "block", reason },
    });
  }
  return { block: true, reason };
}
