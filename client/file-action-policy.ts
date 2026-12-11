interface HostDirectoryLike {
  self?: { serverId?: unknown };
}

interface WorkspacePageLike {
  entries: { id: string }[];
  pageInfo?: { hasMore?: boolean; nextCursor?: string | null };
}

interface DirectDaemonLike {
  workspaces: {
    list(input: { filter: { query: string }; page: { limit: number; cursor?: string } }): Promise<WorkspacePageLike>;
  };
  dispose?(): Promise<void>;
}

// Declared locally because `@getpaseo/client` is only a transitive dev dependency, which a
// production install (`npm ci --omit=dev`) cannot resolve when the daemon bundles the client.
export interface PaseoHostsLike {
  hosts?: {
    list(): Promise<unknown>;
    client(serverId: string): Promise<DirectDaemonLike>;
  };
}

// Electron proves this is the desktop client; the direct-daemon workspace lookup proves ownership.
// The UI must still disclose the target hostname because a desktop app can connect to a remote daemon.
export async function detectSameMachine(paseo: PaseoHostsLike | null, workspaceId: string, platform: string, userAgent: string): Promise<boolean> {
  if (platform !== "web" || !/Electron/i.test(userAgent) || !paseo?.hosts || !workspaceId) return false;
  let direct: DirectDaemonLike | null = null;
  try {
    const directory = await paseo.hosts.list() as HostDirectoryLike;
    const serverId = directory.self?.serverId;
    if (typeof serverId !== "string" || serverId === "") return false;
    direct = await paseo.hosts.client(serverId);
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
