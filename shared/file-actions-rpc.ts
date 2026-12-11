import { defineRpc, type RpcOutput } from "@getpaseo/plugin";
import { z } from "zod";

export const FILE_ACTIONS = ["copy-path", "copy-folder-path", "copy-file", "open-default", "open-with", "reveal"] as const;
export type FileAction = (typeof FILE_ACTIONS)[number];

const ref = { workspaceId: z.string().min(1), path: z.string().min(1) };
const actionCapabilities = z.object({
  copyPath: z.boolean(),
  copyFolderPath: z.boolean(),
  copyFile: z.boolean(),
  openDefault: z.boolean(),
  openWith: z.boolean(),
  reveal: z.boolean(),
  download: z.boolean(),
});

export const fileActionsRpc = defineRpc({
  name: "file.actions",
  input: z.object({ ...ref, sameMachine: z.boolean(), downloadSupported: z.boolean() }),
  output: z.object({
    sameMachine: z.boolean(),
    platform: z.enum(["win32", "darwin", "linux"]),
    hostname: z.string(),
    actions: actionCapabilities,
    confirmationRequired: z.boolean(),
  }),
});

export const fileActionRpc = defineRpc({
  name: "file.action",
  input: z.object({ ...ref, sameMachine: z.boolean(), action: z.enum(FILE_ACTIONS), confirmed: z.boolean().optional() }),
  output: z.discriminatedUnion("ok", [
    z.object({ ok: z.literal(true), text: z.string().optional() }),
    z.object({ ok: z.literal(false), reason: z.literal("tool-missing"), tool: z.string() }),
    z.object({ ok: z.literal(false), reason: z.literal("not-allowed") }),
    z.object({ ok: z.literal(false), reason: z.literal("confirmation-required") }),
    z.object({ ok: z.literal(false), reason: z.literal("failed"), message: z.string() }),
  ]),
});

export type FileActionsOutput = RpcOutput<typeof fileActionsRpc>;
export type FileActionOutput = RpcOutput<typeof fileActionRpc>;
