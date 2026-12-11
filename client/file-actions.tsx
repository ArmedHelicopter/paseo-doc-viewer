import type { PaseoApi } from "@getpaseo/client";
import { usePaseo, useRpc } from "@getpaseo/plugin/client";
import { copyText, useToast } from "@getpaseo/plugin/client/react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Platform, Text, View } from "react-native";
declare const navigator: { userAgent: string; clipboard?: { writeText(text: string): Promise<void> } };
import { fileActionRpc, fileActionsRpc, type FileAction } from "../shared/file-actions-rpc";
import { canDownloadOriginal } from "./web";
import { ToolbarButton, type Styles } from "./ui";

import { detectSameMachine } from "./file-action-policy";

export function useFileActions(workspaceId: string, path: string, platform: string) {
  const paseo = usePaseo() as PaseoApi | null;
  const [sameMachine, setSameMachine] = useState(false);
  useEffect(() => {
    let active = true;
    setSameMachine(false);
    void detectSameMachine(paseo, workspaceId, platform, typeof navigator === "undefined" ? "" : navigator.userAgent).then((value) => { if (active) setSameMachine(value); });
    return () => { active = false; };
  }, [paseo, workspaceId, platform]);
  const capabilities = useRpc(fileActionsRpc);
  const execute = useRpc(fileActionRpc);
  const toast = useToast();
  const [manualPath, setManualPath] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["file.actions", workspaceId, path, sameMachine, canDownloadOriginal],
    queryFn: () => capabilities({ workspaceId, path, sameMachine, downloadSupported: canDownloadOriginal }),
    enabled: workspaceId !== "" && path !== "",
    staleTime: 30_000,
    retry: false,
  });
  const run = async (action: FileAction, confirmed = false) => {
    const result = await execute({ workspaceId, path, sameMachine, action, confirmed });
    if (!result.ok) {
      if (result.reason === "tool-missing") toast.error(`This system has no ${result.tool}, so the action cannot run`);
      else if (result.reason === "confirmation-required") return false;
      else if (result.reason !== "not-allowed") toast.error(result.message);
      return false;
    }
    if (action === "copy-path" || action === "copy-folder-path") {
      const text = result.text ?? "";
      try {
        if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) await navigator.clipboard.writeText(text);
        else await copyText(text);
      } catch { setManualPath(text); return true; }
    }
    return true;
  };
  return { capability: query.data, run, manualPath };
}

const LABELS: Record<FileAction, string> = {
  "copy-path": "Copy file path",
  "copy-folder-path": "Copy containing folder path",
  "copy-file": "Copy file",
  "open-default": "Open with default application",
  "open-with": "Open with chosen application",
  reveal: "Show in file manager",
};

export function FileActions({ workspaceId, path, platform, theme, styles, labeled = true, inline = false, download, accessibilityLabel = "More file actions" }: {
  workspaceId: string; path: string; platform: string; theme: PluginTheme; styles: Styles; labeled?: boolean; inline?: boolean; download?: ReactNode; accessibilityLabel?: string;
}) {
  const { capability, run, manualPath } = useFileActions(workspaceId, path, platform);
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<FileAction | null>(null);
  const actions = useMemo(() => capability ? (Object.entries(LABELS) as [FileAction, string][]).filter(([action]) => {
    const key = { "copy-path": "copyPath", "copy-folder-path": "copyFolderPath", "copy-file": "copyFile", "open-default": "openDefault", "open-with": "openWith", reveal: "reveal" } as const;
    return capability.actions[key[action]];
  }) : [], [capability]);
  const choose = async (action: FileAction) => {
    if (capability?.confirmationRequired && (action === "open-default" || action === "open-with")) { setConfirmation(action); return; }
    if (await run(action)) setOpen(false);
  };
  const confirm = async () => {
    if (confirmation && await run(confirmation, true)) { setConfirmation(null); setOpen(false); }
  };
  const items = <>
    {capability?.sameMachine ? <Text style={[styles.muted, { paddingHorizontal: 8, paddingVertical: 4 }]}>Runs on {capability.hostname}</Text> : null}
    {actions.map(([action, label]) => <ToolbarButton key={action} theme={theme} styles={styles} label={labeled ? label : undefined} accessibilityLabel={label}
      icon={action === "copy-path" ? "Copy" : action === "copy-folder-path" ? "Folder" : action === "copy-file" ? "Files" : action === "reveal" ? "FolderSearch" : "ExternalLink"}
      onPress={() => void choose(action)} />)}
    {capability?.actions.download ? download : null}
    {manualPath ? <Text selectable style={[styles.muted, { paddingHorizontal: 8, paddingVertical: 4 }]}>Copy manually: {manualPath}</Text> : null}
    {confirmation ? <View style={{ padding: 8, gap: 8, maxWidth: 260 }}>
      <Text style={styles.muted}>This file can run code or launch an application. It will run on {capability?.hostname}. Open it anyway?</Text>
      <View style={styles.toolbarGroup}>
        <ToolbarButton theme={theme} styles={styles} label="Cancel" onPress={() => setConfirmation(null)} />
        <ToolbarButton theme={theme} styles={styles} label="Open anyway" onPress={() => void confirm()} />
      </View>
    </View> : null}
  </>;
  if (inline) return items;
  return <View>
    <ToolbarButton theme={theme} styles={styles} icon="Ellipsis" accessibilityLabel={accessibilityLabel} expanded={open}
      disabled={!capability} onPress={() => setOpen(!open)} />
    {open ? <View style={[styles.card, { position: "absolute", top: styles.controlSize + 4, right: styles.controlSize, zIndex: 20, padding: 4, gap: 4, width: 240, maxWidth: "100%" }]}>{items}</View> : null}
  </View>;
}
