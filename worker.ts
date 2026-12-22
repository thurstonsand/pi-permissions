import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pluginFile } from "@earendil-works/chord/plugins";
import {
  checkValue,
  contribute,
  defineFacet,
  type RequestId,
  type Static,
  ToolResultEntry,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
  type AfterToolsDecision,
  defineExtension,
  defineTask,
  GenerationTask,
  hook,
  hookTask,
  RequestSettled,
  raiseAsAgents,
  type ToolHookCall,
  ToolTask,
  WorkerRuntime,
  withRequestInvocation,
} from "@earendil-works/pi-roam/v1/worker";
import {
  HarnessPlugins,
  HeldThings,
  SessionHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { createJiti } from "jiti";
import { permissions } from "./plugin.ts";
import { approval } from "./roam/contract.ts";
import { PendingApprovalNotes } from "./src/pending-approvals.ts";
import {
  formatAgentFacingRejectionReason,
  formatAgentFacingToolResultNote,
  type PendingToolResultNote,
} from "./src/presentation.ts";
import type * as runtime from "./src/roam.ts";

const askedKey = permissions.id("asked");
const noteKey = permissions.id("note");
const rejected = permissions.id("rejected");
// Tool-level termination needs unanimous results. A single rejection ends the whole round.
const endTurn = defineTask<null, { phase: "done" }, AfterToolsDecision>({
  name: permissions.id("end-turn"),
  version: 1,
  initial: () => ({ phase: "done" }),
  phases: {
    done: (_task, runtime, context) =>
      runtime.commit(
        () => ({
          status: "terminal",
          outcome: { status: "completed", result: { terminate: true } },
        }),
        context,
      ),
  },
  abort: (_task, runtime, context) =>
    runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
});

function isRejection(note: PendingToolResultNote): boolean {
  return note.kind === "nested" ? isRejection(note.note) : note.kind === "rejection";
}
type Asked = { request: RequestId; call: string; input: Static<typeof approval.input>; id: string };

export default defineFacet((host) => {
  contribute(host, permissions.id("gate"), (self) => {
    const harness = self.registry(SessionHarness);
    const held = self.registry(HeldThings);
    const state = join(self.registry(WorkerRuntime).value.dir, "thurstonsand.permissions.json");
    const enabled: Record<string, boolean> = existsSync(state)
      ? JSON.parse(readFileSync(state, "utf8"))
      : {};
    const nested = new PendingApprovalNotes();
    const gates = new Map<string, ReturnType<typeof runtime.loadGate>>();
    // Keep Jiti, the CLI packages and the grammar on disk, outside the facet bundle.
    const jiti = createJiti(pluginFile("worker.ts"));
    async function evaluate(call: ToolHookCall, cwd: string, local: boolean) {
      const key = JSON.stringify([cwd, local]);
      let loading = gates.get(key);
      if (!loading) {
        loading = jiti.import<typeof runtime>("./src/roam.ts").then((m) => m.loadGate(cwd, local));
        gates.set(key, loading);
      }
      try {
        return await (await loading)(call, enabled);
      } catch (error) {
        return { block: `Pi Permissions: ${error}` };
      }
    }

    const gate = hook(ToolTask, {
      async beforeTool(call, api, context) {
        const location = await harness.value?.location(
          conversationKey(api.conversationId),
          context,
        );
        const local = [...(held.value?.things.values() ?? [])].some((things) =>
          things.some(
            (item) =>
              item.thing === location?.machine &&
              item.kind === ThisDevice.name &&
              item.granted.has("work"),
          ),
        );
        if (!location) return { block: "Pi Permissions needs a working folder." };
        const cwd = location.folder;
        const key = JSON.stringify([location.machine, cwd, local, call.name, call.arguments]);
        const asked = await api.memo<Asked>(askedKey, context);
        if (asked) {
          if (asked.call !== key)
            return { block: "Tool or location changed after requesting approval." };
          const signal = await api.readSignal(RequestSettled, asked.request, context);
          if (signal?.kind === "value") {
            const { status } = signal.value;
            const result =
              status === "declined" ? { choice: "reject", note: "" } : signal.value.result;
            if ((status !== "resolved" && status !== "declined") || !isAnswer(result))
              return { block: `Approval ${status}.` };
            const { hookName } = asked.input;
            if (result.choice === "reject") {
              const note = result.note.trim();
              const reason = formatAgentFacingRejectionReason(hookName, note);
              if (!note) await api.memo(noteKey, { kind: "rejection", reason }, context);
              return { block: reason };
            }
            if (result.choice === "session") {
              enabled[asked.id] = false;
              writeFileSync(state, JSON.stringify(enabled));
            }
            if (result.note)
              await api.memo(noteKey, { kind: "approval", hookName, note: result.note }, context);
            return;
          }
        }
        // A restart can wake the task before the answer. Re-raise the same request without rerunning author code.
        const decision = asked ?? (await evaluate(call, cwd, local));
        if (!decision || "block" in decision) return decision;
        const invocation = {
          conversationId: api.conversationId,
          callId: call.id,
          taskId: api.taskId,
        };
        const receipt = await raiseAsAgents(
          approval,
          { input: decision.input, why: decision.input.header || decision.input.hookName },
          withRequestInvocation(invocation, context),
        );
        if (receipt.status !== "open" && receipt.status !== "resolved")
          return { block: `Approval ${receipt.status}.` };
        if (!asked)
          await api.memo<Asked>(
            askedKey,
            { request: receipt.request, call: key, input: decision.input, id: decision.id },
            context,
          );
        return { sleep: { signals: [RequestSettled.key(receipt.request)] } };
      },
      async afterTool(call, result, api, context) {
        const note = await api.memo<PendingToolResultNote>(noteKey, context);
        const local = note ? [note] : [];
        if (call.parent && !note) {
          for (const diagnostic of result.diagnostics ?? [])
            if (diagnostic.code === "blocked")
              local.push({ kind: "block", reason: diagnostic.message });
        }
        const notes = nested.route(
          String(api.taskId),
          call.name,
          call.parent && String(call.parent.taskId),
          ...local,
        );
        if (!notes.length) return;
        const prefix = notes
          .filter((n) => n.kind !== "rejection")
          .map((n) => ({ type: "text" as const, text: `${formatAgentFacingToolResultNote(n)}\n` }));
        return {
          ...result,
          ...(prefix.length && { output: [...prefix, ...(result.output ?? [])] }),
          ...(notes.some(isRejection) && {
            diagnostics: [
              ...(result.diagnostics ?? []),
              {
                severity: "info" as const,
                code: rejected,
                message: "User rejected the call. Ending this turn.",
              },
            ],
          }),
        };
      },
    });
    const stop = hook(GenerationTask, {
      async afterTools(_assistant, results, api, context) {
        for (const id of results) {
          const entry = await api.entry(ToolResultEntry, id, context);
          if (entry?.data.diagnostics?.some((d) => d.code === rejected))
            return { tasks: [hookTask(endTurn, null)] };
        }
      },
    });
    self.contribute(HarnessPlugins, [
      defineExtension({ name: permissions.id("checks"), tasks: [endTurn], hooks: [gate, stop] }),
    ]);
  });
});

function isAnswer(value: unknown): value is Static<typeof approval.answer> {
  return checkValue(approval.answer, value) === undefined;
}
