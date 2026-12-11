import { spawnProcess } from "@getpaseo/plugin/server";
import { hostname } from "node:os";
import { dirname, extname } from "node:path";
import { pathToFileURL } from "node:url";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { FileAction, FileActionsOutput, FileActionOutput } from "../shared/file-actions-rpc";
import { resolveInside, workspaceRoot } from "./paths";

export type ActionPlatform = "win32" | "darwin" | "linux";
const currentPlatform = () => process.platform as ActionPlatform;
export interface ActionCommand {
  command: string;
  args: string[];
  env?: { PASEO_TARGET_PATH: string };
  input?: string;
}

const RISKY_EXTENSIONS = new Set([".exe", ".cmd", ".bat", ".ps1", ".msi", ".app", ".desktop", ".lnk", ".url", ".webloc",
  ".docm", ".dotm", ".xlsm", ".xltm", ".xlsb", ".pptm", ".potm", ".ppam", ".xlam"]);

export function requiresConfirmation(path: string): boolean {
  return RISKY_EXTENSIONS.has(extname(path).toLowerCase());
}

export function assertSafeTarget(path: string, platform: ActionPlatform = process.platform as ActionPlatform): void {
  if (path.includes("\0")) throw new Error("invalid path");
  if (platform !== "win32") return;
  const normalized = path.replaceAll("/", "\\");
  if (normalized.startsWith("\\\\") || /^\\\\.\\?[\\]/.test(normalized) || /^\\\\\\.\\/.test(normalized)) throw new Error("unsafe Windows path");
  // The drive colon is the only colon allowed; ADS and alternate streams are rejected.
  if (normalized.includes(":") && !/^[A-Za-z]:\\/.test(normalized)) throw new Error("unsafe Windows path");
  if (normalized.indexOf(":", 2) >= 0) throw new Error("unsafe Windows path");
}

export function fileActionCapabilities(sameMachine: boolean, platform: ActionPlatform, downloadSupported: boolean): FileActionsOutput["actions"] {
  return {
    copyPath: true,
    copyFolderPath: true,
    copyFile: sameMachine,
    openDefault: sameMachine,
    openWith: sameMachine && platform !== "linux",
    reveal: sameMachine,
    download: !sameMachine && downloadSupported,
  };
}

const powershell = (script: string, path: string): ActionCommand => ({ command: "powershell.exe", args: ["-NoProfile", "-NonInteractive", "-Command", script], env: { PASEO_TARGET_PATH: path } });

export function buildFileAction(platform: ActionPlatform, action: FileAction, path: string): ActionCommand[] {
  const folder = dirname(path);
  if (action === "copy-path" || action === "copy-folder-path") return [];
  if (platform === "win32") {
    if (action === "copy-file") return [powershell("Set-Clipboard -Path -LiteralPath $env:PASEO_TARGET_PATH", path)];
    if (action === "open-default") return [powershell("Start-Process -LiteralPath $env:PASEO_TARGET_PATH", path)];
    if (action === "open-with") return [{ command: "rundll32.exe", args: ["shell32.dll,OpenAs_RunDLL", path], env: { PASEO_TARGET_PATH: path } }];
    return [{ command: "explorer.exe", args: [`/select,${path}`], env: { PASEO_TARGET_PATH: path } }];
  }
  if (platform === "darwin") {
    if (action === "copy-file") return [{ command: "osascript", args: ["-e", 'set the clipboard to POSIX file (system attribute "PASEO_TARGET_PATH")'], env: { PASEO_TARGET_PATH: path } }];
    if (action === "open-default") return [{ command: "/usr/bin/open", args: [path], env: { PASEO_TARGET_PATH: path } }];
    if (action === "open-with") return [{ command: "osascript", args: ["-e", 'POSIX path of (choose application with prompt "Choose an application")'], env: { PASEO_TARGET_PATH: path } }];
    return [{ command: "/usr/bin/open", args: ["-R", path], env: { PASEO_TARGET_PATH: path } }];
  }
  const uri = pathToFileURL(path).href;
  if (action === "copy-file") return [
    { command: "wl-copy", args: ["--type", "text/uri-list"], input: uri, env: { PASEO_TARGET_PATH: path } },
    { command: "xclip", args: ["-selection", "clipboard", "-t", "text/uri-list"], input: uri, env: { PASEO_TARGET_PATH: path } },
  ];
  if (action === "open-default") return [
    { command: "xdg-open", args: [path], env: { PASEO_TARGET_PATH: path } },
    { command: "gio", args: ["open", path], env: { PASEO_TARGET_PATH: path } },
  ];
  if (action === "open-with") return [];
  return [
    { command: "nautilus", args: [`--select=${path}`], env: { PASEO_TARGET_PATH: path } },
    { command: "dolphin", args: ["--select", path], env: { PASEO_TARGET_PATH: path } },
    { command: "xdg-open", args: [folder], env: { PASEO_TARGET_PATH: path } },
  ];
}

function run(command: ActionCommand, path: string): Promise<{ stdout: string }> {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawnProcess(command.command, command.args, {
        shell: false,
        windowsHide: true,
        env: { ...process.env, PASEO_TARGET_PATH: path },
        timeout: 15_000,
      });
    } catch (error) { reject(error); return; }
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
    child.on("error", reject);
    child.on("close", (code) => {
      // Explorer commonly returns 1 even after successfully selecting the file.
      if (code === 0 || (command.command === "explorer.exe" && code !== null)) resolve({ stdout });
      else reject(new Error(stderr.trim() || `${command.command} exited with ${code}`));
    });
    if (command.input !== undefined) {
      child.stdin?.on("error", () => {});
      child.stdin?.end(command.input);
    }
  });
}

export function buildChosenApplicationAction(application: string, path: string): ActionCommand {
  return { command: "/usr/bin/open", args: ["-a", application, path], env: { PASEO_TARGET_PATH: path } };
}

const toolName = (command: string) => command.split("/").pop()!.replace(/\.exe$/i, "");

export async function executeFileAction(platform: ActionPlatform, action: FileAction, path: string, confirmed = false): Promise<FileActionOutput> {
  assertSafeTarget(path, platform);
  if (platform === "linux" && action === "open-with") return { ok: false, reason: "not-allowed" };
  if (requiresConfirmation(path) && (action === "open-default" || action === "open-with") && !confirmed) return { ok: false, reason: "confirmation-required" };
  const candidates = buildFileAction(platform, action, path);
  let missing: string | null = null;
  for (const command of candidates) {
    try {
      const result = await run(command, path);
      if (platform === "darwin" && action === "open-with") {
        const application = result.stdout.trim();
        if (!application) return { ok: false, reason: "failed", message: "No application was selected" };
        await run(buildChosenApplicationAction(application, path), path);
      }
      return { ok: true };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") { missing ??= toolName(command.command); continue; }
      return { ok: false, reason: "failed", message: error instanceof Error ? error.message : String(error) };
    }
  }
  return { ok: false, reason: "tool-missing", tool: missing ?? "required tool" };
}

export async function fileActions(paseo: PluginHandlerContext["paseo"], input: { workspaceId: string; path: string; sameMachine: boolean; downloadSupported: boolean }): Promise<FileActionsOutput> {
  const root = await workspaceRoot(paseo, input.workspaceId);
  const path = await resolveInside(root, input.path);
  assertSafeTarget(path);
  return { sameMachine: input.sameMachine, platform: currentPlatform(), hostname: hostname(),
    actions: fileActionCapabilities(input.sameMachine, currentPlatform(), input.downloadSupported), confirmationRequired: requiresConfirmation(path) };
}

export function remoteFolderPath(path: string): string {
  return dirname(path.replaceAll("\\", "/"));
}

export async function fileAction(paseo: PluginHandlerContext["paseo"], input: { workspaceId: string; path: string; sameMachine: boolean; action: FileAction; confirmed?: boolean }): Promise<FileActionOutput> {
  const root = await workspaceRoot(paseo, input.workspaceId);
  const path = await resolveInside(root, input.path);
  assertSafeTarget(path);
  if (!input.sameMachine) {
    if (input.action === "copy-path") return { ok: true, text: input.path };
    if (input.action === "copy-folder-path") return { ok: true, text: remoteFolderPath(input.path) };
    return { ok: false, reason: "not-allowed" };
  }
  if (input.action === "copy-path") return { ok: true, text: path };
  if (input.action === "copy-folder-path") return { ok: true, text: dirname(path) };
  return executeFileAction(currentPlatform(), input.action, path, input.confirmed);
}
