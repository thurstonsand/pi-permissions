// A folder install finds Pi's packages in the checkout's node_modules, so only an install made the way Pi Roam makes
// one from npm, outside the checkout, shows whether the package declares everything the gate loads.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import {
  type Ctx,
  BACKGROUND_CONTEXT as context,
  idOf,
  type PiRoamPrincipal,
  Request,
  RequestInbox,
  type SessionId,
  sessionOf,
  ThingsList,
  until,
  uuidv7,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
  AgentConversation,
  AgentKind,
  SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";
import {
  callAnswer,
  ids,
  owner as machineOwner,
  type PagePerson,
  TEST_MODEL_PROVIDER,
  type TestServer,
  testModelProvider,
  testServer,
  within,
} from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";

const HOOK = `
import { CONFIG_DIR_NAME } from "@earendil-works/pi-coding-agent";
import { block, request } from "@thurstonsand/pi-permissions";

export default function (permissions) {
  permissions.onToolUse({
    name: "touch",
    description: "Touching files",
    handler({ tool }) {
      const call = JSON.stringify(tool);
      if (call.includes("touch asked")) return request();
      if (call.includes("touch blocked")) return block("not in " + CONFIG_DIR_NAME);
    },
  });
}
`;

const root = mkdtempSync(join(tmpdir(), "pi-permissions-roam-"));
const work = ids.folder(join(root, "work"));
let server: TestServer;
let owner: PagePerson;

before(async () => {
  const agentDir = join(root, "agent");
  mkdirSync(join(agentDir, "permissions"), { recursive: true });
  writeFileSync(join(agentDir, "permissions", "touch.ts"), HOOK);
  process.env.PI_CODING_AGENT_DIR = agentDir;
  delete process.env.PI_PERMISSIONS_USER_DIR;
  mkdirSync(work);
  server = await testServer({ plugins: [installAsRoam(), TEST_MODEL_PROVIDER] }, context);
  owner = await machineOwner(server, context);
});

after(async () => {
  await server?.close(context);
  rmSync(root, { recursive: true, force: true });
});

it("parks a requested call until it is approved", async () => {
  const session = await sessionCalling("touch asked");
  const finished = send(session);
  const request = await openRequest();
  assert.equal(existsSync(join(work, "asked")), false);
  await as(owner, async (ctx) => {
    const held = await ctx.get(Request, { request });
    await held.answer?.({ answer: { choice: "allow", note: "" } }, ctx);
  });
  const result = await finished;
  assert.ok(existsSync(join(work, "asked")), result);
});

it("blocks a call with the hook's reason", async () => {
  const result = await send(await sessionCalling("touch blocked"));
  assert.equal(existsSync(join(work, "blocked")), false);
  assert.match(result, /not in \.pi/);
});

function installAsRoam(): string {
  const packed = join(root, "packed");
  const plugin = join(root, "plugin");
  mkdirSync(packed);
  mkdirSync(plugin);
  execFileSync("npm", ["pack", "--ignore-scripts", "--silent", "--pack-destination", packed]);
  execFileSync("sh", [
    "-c",
    `tar -xzf "$1"/*.tgz --strip-components=1 -C "$2"`,
    "sh",
    packed,
    plugin,
  ]);
  // The flags of Chord's installDependencies, which Pi Roam runs on every npm and git source.
  execFileSync(
    "npm",
    [
      "install",
      "--omit=dev",
      "--legacy-peer-deps",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--loglevel=error",
    ],
    { cwd: plugin },
  );
  return plugin;
}

async function as<T>(
  person: PagePerson,
  work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
): Promise<T> {
  return (await server.client(person, context)).root(work, context);
}

async function sessionCalling(command: string): Promise<SessionId> {
  const by = { kind: "person", person: owner.person } as const;
  const home = await server.host.root(async (ctx) => {
    const things = await ctx.get(Things, {});
    const pi = await things.pi({}, ctx);
    const input = { folder: work };
    return (await makeWorkspace(things, Project, { workspace: pi, name: command, input, by }, ctx))
      .workspace;
  }, context);
  const script = [callAnswer("bash", { command }), "Done."];
  const provider = await testModelProvider(server, { workspace: home, by: owner, script }, context);
  const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
  return server.host.root(async (ctx) => {
    const things = await ctx.get(Things, {});
    const made = { workspace: home, name: "Session", input: { model }, by };
    return sessionOf((await makeWorkspace(things, SessionWorkspace, made, ctx)).workspace);
  }, context);
}

/** Sends a message, waits for the agent to finish, and returns the text of its last tool result. */
function send(session: SessionId): Promise<string> {
  return as(owner, async (ctx) => {
    const things = await ctx.get(ThingsList, {
      workspace: session,
      kind: AgentKind.name,
      from: "",
    });
    const listed = await until(things.list, (l) => l.rows.length > 0, within("the agent", ctx));
    const [row] = listed.rows;
    const thing = row && idOf(AgentKind, row);
    assert.ok(thing);
    const agent = await ctx.get(AgentKind.contract, { workspace: session, thing });
    const conversation = await until(agent.main, (key) => key !== null, within("its key", ctx));
    assert.ok(conversation);
    const feed = await ctx.get(AgentConversation, { session, conversation });
    const sender = withTicks(feed, "send");
    const reader = withTicks(feed, "read");
    assert.ok(sender && reader);
    await sender.submit({ parts: ["Go."], whenBusy: "steer", requestId: uuidv7() }, ctx);
    const view = await until(
      reader.view,
      (now) => textOf(now as ConversationView | null, "pi.assistant") === "Done.",
      within("the answer", ctx),
    );
    return textOf(view as ConversationView, "pi.tool-result");
  });
}

function textOf(view: ConversationView | null, kind: string): string {
  const message = view?.entries.filter((entry) => entry.kind === kind).at(-1)?.model?.[0];
  if (!message || typeof message.content === "string") return "";
  return message.content.map((part) => (part.type === "text" ? part.text : "")).join("");
}

function openRequest() {
  return as(owner, async (ctx) => {
    const inbox = await ctx.get(RequestInbox, {});
    const watching = await inbox.revision.watch(ctx);
    try {
      for (;;) {
        const revision = inbox.revision.value;
        const [row] = (await inbox.actionablePage({ limit: 1 }, ctx)).rows;
        if (row) return row.request;
        await until(inbox.revision, (now) => now !== revision, within("the request", ctx));
      }
    } finally {
      await watching.stop();
    }
  });
}
