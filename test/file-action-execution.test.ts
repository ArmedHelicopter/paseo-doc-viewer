import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";

const spawn = vi.hoisted(() => vi.fn());
vi.mock("@getpaseo/plugin/server", () => ({ spawnProcess: spawn }));

import { executeFileAction } from "../server/file-actions";

function child(result: "missing" | "ok" | "failure" | "explorer") {
  const value = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough() });
  queueMicrotask(() => {
    if (result === "missing") value.emit("error", Object.assign(new Error("missing"), { code: "ENOENT" }));
    else {
      if (result === "failure") value.stderr.write("denied");
      value.emit("close", result === "ok" ? 0 : 1);
    }
  });
  return value;
}

describe("file action execution", () => {
  it("returns a structured tool-missing error instead of throwing", async () => {
    spawn.mockReturnValueOnce(child("missing"));
    expect(await executeFileAction("win32", "open-default", "C:\\work\\a.pdf")).toEqual({ ok: false, reason: "tool-missing", tool: "powershell" });
    expect(spawn).toHaveBeenCalledWith("powershell.exe", expect.any(Array), expect.objectContaining({ shell: false, windowsHide: true,
      env: expect.objectContaining({ PASEO_TARGET_PATH: "C:\\work\\a.pdf" }) }));
  });

  it("requires confirmation before spawning an executable", async () => {
    spawn.mockClear();
    expect(await executeFileAction("win32", "open-default", "C:\\work\\a.exe")).toEqual({ ok: false, reason: "confirmation-required" });
    expect(spawn).not.toHaveBeenCalled();
    spawn.mockReturnValueOnce(child("ok"));
    expect(await executeFileAction("win32", "open-default", "C:\\work\\a.exe", true)).toEqual({ ok: true });
  });

  it("accepts Explorer's normal nonzero exit after revealing a file", async () => {
    spawn.mockReturnValueOnce(child("explorer"));
    expect(await executeFileAction("win32", "reveal", "C:\\work\\a.pdf")).toEqual({ ok: true });
  });

  it("does not offer Linux open-with", async () => {
    spawn.mockClear();
    expect(await executeFileAction("linux", "open-with", "/work/a.pdf")).toEqual({ ok: false, reason: "not-allowed" });
    expect(spawn).not.toHaveBeenCalled();
  });

  it("turns a nonzero exit into a failed result", async () => {
    spawn.mockReturnValueOnce(child("failure"));
    expect(await executeFileAction("linux", "reveal", "/work/a.pdf")).toEqual({ ok: false, reason: "failed", message: "denied" });
  });
});
