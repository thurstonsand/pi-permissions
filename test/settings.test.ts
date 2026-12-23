import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadSettings } from "../extensions/shared/settings.js";

const originalAgentDir = process.env.PI_CODING_AGENT_DIR;
const tempDirs: string[] = [];

afterEach(() => {
  if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
  else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function useGlobalSettings(settings: unknown): void {
  const dir = mkdtempSync(join(tmpdir(), "pi-permissions-settings-"));
  tempDirs.push(dir);
  process.env.PI_CODING_AGENT_DIR = dir;
  writeFileSync(join(dir, "settings.json"), JSON.stringify(settings));
}

describe("permissions settings", () => {
  it("defaults the shortcut and keeps the footer status visible", () => {
    useGlobalSettings({});
    expect(loadSettings()).toEqual({ toggleShortcut: "alt+p", hideStatus: false });
  });

  it("reads hideStatus and the shortcut from global permissions settings", () => {
    useGlobalSettings({
      permissions: { toggleShortcut: "  ctrl+p  ", hideStatus: true },
    });
    expect(loadSettings()).toEqual({ toggleShortcut: "ctrl+p", hideStatus: true });
  });

  it("rejects a non-boolean hideStatus", () => {
    useGlobalSettings({ permissions: { hideStatus: "yes" } });
    expect(() => loadSettings()).toThrow(/Invalid settings/);
  });
});
