import { describe, expect, it } from "vitest";
import { buildFileAction, buildChosenApplicationAction, assertSafeTarget, fileActionCapabilities, requiresConfirmation, fileAction, fileActions, remoteFolderPath } from "../server/file-actions";
import { workspace } from "./helpers";
import { detectSameMachine } from "../client/file-action-policy";
import type { PaseoApi } from "@getpaseo/client";
import { pathToFileURL } from "node:url";

const path = "/work/a file.pdf";
const win = "C:\\work\\a file.pdf";

describe("file action commands", () => {
  it("keeps Windows paths in env or argv, never in the command string", () => {
    const commands = (["copy-file", "open-default", "open-with", "reveal"] as const).flatMap((action) => buildFileAction("win32", action, win));
    expect(commands).toHaveLength(4);
    for (const command of commands) {
      expect(command.command).not.toContain(win);
      for (const arg of command.args) expect(arg === win || arg === `/select,${win}` || arg === `shell32.dll,OpenAs_RunDLL ${win}` || !arg.includes(win)).toBe(true);
      expect(command.env).toEqual({ PASEO_TARGET_PATH: win });
    }
    expect(commands[0]).toMatchObject({ command: "powershell.exe", args: ["-NoProfile", "-NonInteractive", "-Command", "Set-Clipboard -Path -LiteralPath $env:PASEO_TARGET_PATH"] });
    expect(commands[1]!.args.at(-1)).toBe("Start-Process -LiteralPath $env:PASEO_TARGET_PATH");
    expect(commands[2]).toMatchObject({ command: "rundll32.exe", args: ["shell32.dll,OpenAs_RunDLL", win] });
    expect(commands[3]).toMatchObject({ command: "explorer.exe", args: [`/select,${win}`] });
  });

  it("builds macOS commands with literal paths only in argv/env", () => {
    const commands = (["copy-file", "open-default", "open-with", "reveal"] as const).flatMap((action) => buildFileAction("darwin", action, path));
    expect(commands.map((command) => command.command)).toEqual(["osascript", "/usr/bin/open", "osascript", "/usr/bin/open"]);
    for (const command of commands) expect(command.args.filter((arg) => arg !== path).join(" ")).not.toContain(path);
    expect(commands[0]!.args[1]).toContain('system attribute "PASEO_TARGET_PATH"');
    expect(commands[1]!.args).toEqual([path]);
    expect(commands[2]!.args[1]).toContain("choose application");
    expect(commands[3]!.args).toEqual(["-R", path]);
    expect(buildChosenApplicationAction("/Applications/Preview.app", path).args).toEqual(["-a", "/Applications/Preview.app", path]);
  });

  it("builds Linux URI clipboard and file-manager fallbacks", () => {
    const copy = buildFileAction("linux", "copy-file", path);
    expect(copy[0]).toMatchObject({ command: "wl-copy", args: ["--type", "text/uri-list"], input: pathToFileURL(path).href });
    expect(copy[1]).toMatchObject({ command: "xclip", args: ["-selection", "clipboard", "-t", "text/uri-list"] });
    expect(buildFileAction("linux", "open-default", path).map((command) => command.command)).toEqual(["xdg-open", "gio"]);
    expect(buildFileAction("linux", "open-with", path)).toEqual([]);
    expect(buildFileAction("linux", "reveal", path).map((command) => command.command)).toEqual(["nautilus", "dolphin", "xdg-open"]);
    expect(buildFileAction("linux", "reveal", path)[2]!.args).toEqual(["/work"]);
  });
});

describe("file action safety and capabilities", () => {
  it("rejects UNC, device paths and ADS on Windows", () => {
    for (const unsafe of ["\\\\server\\share\\a.pdf", "\\\\?\\C:\\a.pdf", "\\\\.\\C:\\a.pdf", "C:\\work\\a.pdf:stream"]) {
      expect(() => assertSafeTarget(unsafe, "win32")).toThrow();
    }
    expect(() => assertSafeTarget(win, "win32")).not.toThrow();
    expect(() => assertSafeTarget("/work/a:stream.pdf", "linux")).not.toThrow();
    expect(() => assertSafeTarget("/work/a\0.pdf", "linux")).toThrow();
  });

  it("requires confirmation for executable and macro-enabled types", () => {
    for (const name of ["a.exe", "a.cmd", "a.ps1", "a.app", "a.lnk", "a.docm", "a.xlsm", "a.pptm"]) expect(requiresConfirmation(name)).toBe(true);
    expect(requiresConfirmation("a.pdf")).toBe(false);
  });

  it("shows only remote path actions and download for remote files", () => {
    expect(fileActionCapabilities(false, "win32", true)).toEqual({ copyPath: true, copyFolderPath: true, copyFile: false,
      openDefault: false, openWith: false, reveal: false, download: true });
    expect(fileActionCapabilities(true, "darwin", true)).toEqual({ copyPath: true, copyFolderPath: true, copyFile: true,
      openDefault: true, openWith: true, reveal: true, download: false });
    expect(fileActionCapabilities(true, "linux", true).openWith).toBe(false);
    expect(fileActionCapabilities(false, "linux", false).download).toBe(false);
  });

  it("copies remote folder paths with either separator", () => {
    expect(remoteFolderPath("folder/a.pdf")).toBe("folder");
    expect(remoteFolderPath("folder\\a.pdf")).toBe("folder");
    expect(remoteFolderPath("a.pdf")).toBe(".");
  });

  it("resolves workspace paths and never accepts client absolute paths or traversal", async () => {
    const root = workspace({ "folder/a.pdf": "content" });
    const paseo = { workspaces: { list: async () => ({ entries: [{ id: "workspace", workspaceDirectory: root }], pageInfo: { hasMore: false } }) } } as any;
    expect(await fileAction(paseo, { workspaceId: "workspace", path: "folder/a.pdf", sameMachine: true, action: "copy-path" })).toMatchObject({ ok: true, text: expect.stringContaining("a.pdf") });
    expect(await fileAction(paseo, { workspaceId: "workspace", path: "folder/a.pdf", sameMachine: false, action: "copy-path" })).toEqual({ ok: true, text: "folder/a.pdf" });
    expect(await fileAction(paseo, { workspaceId: "workspace", path: "folder/a.pdf", sameMachine: false, action: "reveal" })).toEqual({ ok: false, reason: "not-allowed" });
    await expect(fileAction(paseo, { workspaceId: "workspace", path: "../outside.pdf", sameMachine: true, action: "copy-path" })).rejects.toThrow();
    await expect(fileActions(paseo, { workspaceId: "workspace", path: "folder/a.pdf", sameMachine: false, downloadSupported: true })).resolves.toMatchObject({ sameMachine: false, actions: { download: true, reveal: false } });
  });

  it("fails closed unless the workspace is found on the directly connected daemon", async () => {
    const direct = { workspaces: { list: async () => ({ entries: [{ id: "workspace" }], pageInfo: { hasMore: false } }) }, dispose: async () => {} };
    const paseo = { hosts: { list: async () => ({ self: { serverId: "self" } }), client: async () => direct } } as unknown as PaseoApi;
    const electron = "Mozilla/5.0 Electron/40.0.0";
    expect(await detectSameMachine(paseo, "workspace", "web", "Mozilla/5.0 Chrome/140")).toBe(false);
    expect(await detectSameMachine(paseo, "workspace", "web", electron)).toBe(true);
    expect(await detectSameMachine(paseo, "other", "web", electron)).toBe(false);
    expect(await detectSameMachine(paseo, "workspace", "ios", electron)).toBe(false);
    expect(await detectSameMachine({ hosts: { list: async () => { throw new Error("offline"); } } } as unknown as PaseoApi, "workspace", "web", electron)).toBe(false);
    expect(await detectSameMachine({ hosts: { list: async () => ({ self: {} }), client: async () => direct } } as unknown as PaseoApi, "workspace", "web", electron)).toBe(false);
  });
});
