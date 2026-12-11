import type { PaseoApi } from "@getpaseo/client";

interface HostDirectoryLike {
  self?: { serverId?: unknown };
}

// Electron proves this is the desktop client; the direct-daemon workspace lookup proves ownership.
// The UI must still disclose the target hostname because a desktop app can connect to a remote daemon.
export async function detectSameMachine(paseo: PaseoApi | null, workspaceId: string, platform: string, userAgent: string): Promise<boolean> {
  if (platform !== "web" || !/Electron/i.test(userAgent) || !paseo?.hosts || !workspaceId) return false;
  let direct: (PaseoApi & { dispose?(): Promise<void> }) | null = null;
  try {
    const directory = await paseo.hosts.list() as HostDirectoryLike;
    const serverId = directory.self?.serverId;
    if (typeof serverId !== "string" || serverId === "") return false;
    direct = await paseo.hosts.client(serverId) as PaseoApi & { dispose?(): Promise<void> };
    let cursor: string | undefined;
    for (let page = 0; page < 100; page++) {
      const workspaces = await direct.workspaces.list({ filter: { query: workspaceId }, page: { limit: 200, ...(cursor ? { cursor } : {}) } });
      if (workspaces.entries.some((entry) => entry.id === workspaceId)) return true;
      const next = workspaces.pageInfo?.nextCursor ?? undefined;
      if (!workspaces.pageInfo?.hasMore || !next || next === cursor) return false;
      cursor = next;
    }
    return false;
  } catch { return false; }
  finally { await direct?.dispose?.().catch(() => {}); }
}
