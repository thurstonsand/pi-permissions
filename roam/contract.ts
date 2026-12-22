import { arr, int, obj, oneOf, participant, str } from "@earendil-works/pi-roam/v1";
import { permissions } from "../plugin.ts";

export const messages = permissions.messages({ en: { title: "Tool approval" } });

export const approval = permissions.request("approval", {
  version: 1,
  input: obj({
    hookName: str(),
    header: str(),
    tool: str(),
    detail: str(),
    spans: arr(obj({ start: int(), end: int() })),
    approveLabel: str(),
    rejectLabel: str(),
  }),
  answer: obj({ choice: oneOf("allow", "session", "reject"), note: str() }),
  answeredBy: { atLeast: participant },
  raisedBy: "agents",
  workerRaise: true,
  notice: false,
  title: messages.message("title"),
  describe: ({ hookName, tool }) => `${hookName} · ${tool}`,
  waiting: "Waiting for tool approval",
});
