import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  CONFIG_DIR_NAME,
  DefaultPackageManager,
  getAgentDir,
  hasTrustRequiringProjectResources,
  type PackageSource,
  ProjectTrustStore,
  SettingsManager,
} from "@earendil-works/pi-coding-agent";
import type { RegisteredPermissionHook } from "./api.js";
import {
  assignPermissionHookIds,
  getEnabledPermissionHooks,
  type PermissionEnablement,
  type RuntimePermissionHook,
} from "./enablement.js";
import { evaluatePermissionHooks, type PermissionEvaluationInput } from "./evaluator.js";
import {
  discoverPermissionModules,
  loadPermissionHooksFromDir,
  type PermissionLoadError,
} from "./loader.js";
import { loadPermissionHooksFromPackages, type PackagePermissionSource } from "./package-loader.js";
import {
  formatAgentFacingBlockReason,
  formatHumanFacingPermissionPrompt,
  type PermissionPromptInput,
} from "./presentation.js";

export interface LoadedPermissionsRuntime {
  hooks: RuntimePermissionHook[];
  errors: PermissionLoadError[];
  skippedUntrustedProject: boolean;
}

export async function checkPermission(
  hooks: readonly RuntimePermissionHook[],
  enabled: PermissionEnablement,
  input: PermissionEvaluationInput,
) {
  const { evaluation, failures } = await evaluatePermissionHooks(
    getEnabledPermissionHooks(hooks, enabled),
    input,
  );
  if (!evaluation) return { failures };
  const { hook, decision } = evaluation;
  if (decision.decision === "block")
    return { failures, block: formatAgentFacingBlockReason(hook.name, decision.reason) };
  const prompt: PermissionPromptInput = {
    hookName: hook.name,
    description: hook.description,
    toolName: input.tool.toolName,
    toolDetail: input.tool.detail,
    ...(decision.prompt && { prompt: decision.prompt }),
  };
  const { name, header, approveLabel, rejectLabel } = formatHumanFacingPermissionPrompt(prompt);
  const view = {
    name,
    header,
    toolName: prompt.toolName,
    detail: prompt.toolDetail,
    ...(decision.prompt?.highlight !== undefined && { highlight: decision.prompt.highlight }),
    labels: { approveLabel, rejectLabel },
  };
  return { failures, request: { hook, view } };
}

export async function loadRuntimeHooks(
  cwd: string,
  projectTrusted: boolean,
): Promise<LoadedPermissionsRuntime> {
  const projectDir = join(cwd, CONFIG_DIR_NAME, "permissions");
  const trustUndecided = projectTrusted && !isProjectTrustDecided(cwd);
  const projectLoads = projectTrusted && !trustUndecided;
  const [projectHooks, userHooks, packageHooks] = await Promise.all([
    projectLoads ? loadPermissionHooksFromDir(projectDir, "project") : { hooks: [], errors: [] },
    loadUserPermissionHooks(),
    loadPackagePermissionHooks(cwd, projectTrusted),
  ]);

  return {
    ...combineLoadedPermissionHooks([projectHooks, userHooks, packageHooks]),
    skippedUntrustedProject:
      trustUndecided &&
      existsSync(projectDir) &&
      discoverPermissionModules(projectDir, "project").length > 0,
  };
}

// Pi trusts a project on its own when its .pi holds nothing Pi gates, and
// permissions/ is not on that list, so isProjectTrusted() alone would run a
// freshly cloned repo's permission modules without anyone agreeing to it.
// Require that Pi gated the project itself, or that /trust saved a yes.
function isProjectTrustDecided(cwd: string): boolean {
  return (
    hasTrustRequiringProjectResources(cwd) || new ProjectTrustStore(getAgentDir()).get(cwd) === true
  );
}

async function loadUserPermissionHooks(): Promise<{
  hooks: RegisteredPermissionHook[];
  errors: PermissionLoadError[];
}> {
  return loadPermissionHooksFromDir(getUserPermissionsDir(), "user");
}

async function loadPackagePermissionHooks(
  cwd: string,
  projectTrusted: boolean,
): Promise<{ hooks: RegisteredPermissionHook[]; errors: PermissionLoadError[] }> {
  const settingsManager = SettingsManager.create(cwd, getAgentDir(), { projectTrusted });
  const packageManager = new DefaultPackageManager({
    cwd,
    agentDir: getAgentDir(),
    settingsManager,
  });

  return loadPermissionHooksFromPackages(
    getConfiguredPackagePermissionSources(cwd, settingsManager, packageManager),
  );
}

function combineLoadedPermissionHooks(
  results: Array<{ hooks: RegisteredPermissionHook[]; errors: PermissionLoadError[] }>,
): { hooks: RuntimePermissionHook[]; errors: PermissionLoadError[] } {
  return {
    hooks: assignPermissionHookIds(results.flatMap((result) => result.hooks)),
    errors: results.flatMap((result) => result.errors),
  };
}

function getConfiguredPackagePermissionSources(
  cwd: string,
  settingsManager: SettingsManager,
  packageManager: DefaultPackageManager,
): PackagePermissionSource[] {
  const packages: Array<{ pkg: PackageSource; scope: "project" | "user" }> = [];

  for (const pkg of settingsManager.getProjectSettings().packages ?? []) {
    packages.push({ pkg, scope: "project" });
  }
  for (const pkg of settingsManager.getGlobalSettings().packages ?? []) {
    packages.push({ pkg, scope: "user" });
  }

  const seen = new Set<string>();
  const result: PackagePermissionSource[] = [];

  for (const { pkg, scope } of packages) {
    const source = getPackageSourceString(pkg);
    const key = getPackageDedupeKey(source, scope, cwd);
    if (seen.has(key)) continue;
    seen.add(key);

    const packageRoot = packageManager.getInstalledPath(source, scope);
    if (!packageRoot) continue;

    const filter = getPackagePermissionsFilter(pkg);
    result.push({
      packageRoot,
      source: `package:${source}`,
      ...(filter !== undefined ? { filter } : {}),
    });
  }

  return result;
}

function getPackageSourceString(pkg: PackageSource): string {
  return typeof pkg === "string" ? pkg : pkg.source;
}

function getPackagePermissionsFilter(pkg: PackageSource): string[] | undefined {
  if (typeof pkg === "string") return undefined;
  const maybeFilter = (pkg as { permissions?: unknown }).permissions;
  return Array.isArray(maybeFilter)
    ? maybeFilter.filter((entry): entry is string => typeof entry === "string")
    : undefined;
}

function getPackageDedupeKey(source: string, scope: "project" | "user", cwd: string): string {
  if (source.startsWith("npm:")) return `npm:${getNpmPackageName(source)}`;
  if (isGitPackageSource(source)) return `git:${getGitPackageIdentity(source)}`;
  const baseDir = scope === "project" ? join(cwd, CONFIG_DIR_NAME) : getAgentDir();
  return `local:${resolve(baseDir, source)}`;
}

function getNpmPackageName(source: string): string {
  const spec = source.slice("npm:".length);
  if (spec.startsWith("@")) {
    const slashIndex = spec.indexOf("/");
    if (slashIndex === -1) return spec;
    const versionIndex = spec.indexOf("@", slashIndex);
    return versionIndex === -1 ? spec : spec.slice(0, versionIndex);
  }

  const versionIndex = spec.indexOf("@");
  return versionIndex === -1 ? spec : spec.slice(0, versionIndex);
}

function isGitPackageSource(source: string): boolean {
  return (
    source.startsWith("git:") ||
    source.startsWith("https://") ||
    source.startsWith("http://") ||
    source.startsWith("ssh://") ||
    source.startsWith("git://")
  );
}

function getGitPackageIdentity(source: string): string {
  const withoutPrefix = source.startsWith("git:") ? source.slice("git:".length) : source;
  const lastSlashIndex = Math.max(withoutPrefix.lastIndexOf("/"), withoutPrefix.lastIndexOf(":"));
  const refIndex = withoutPrefix.indexOf("@", lastSlashIndex + 1);
  const withoutRef = refIndex === -1 ? withoutPrefix : withoutPrefix.slice(0, refIndex);
  return withoutRef
    .replace(/^https?:\/\//, "")
    .replace(/^ssh:\/\//, "")
    .replace(/\.git$/, "");
}

export function getUserPermissionsDir(): string {
  return process.env.PI_PERMISSIONS_USER_DIR ?? join(getAgentDir(), "permissions");
}
