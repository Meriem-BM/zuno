import { AGENT_ROLES, AxlClient, peerIdFor, shortPeer } from "@zuno/strategy/axl";
import { refreshPoolsCache } from "@zuno/strategy/agents";
import { defaultChainId } from "@zuno/chain/config";
import type { ToolDefinition } from "../../contracts/types.js";
import { err, ok, resolveAgentWallet } from "../shared.js";

type MeshRole = (typeof AGENT_ROLES)[number];

interface Mesh {
  ourPublicKey: string;
  agents: { role: MeshRole; peerId: string }[];
}

/** The agents visible on the AXL mesh, or null when no mesh is set up or reachable. */
async function readMesh(): Promise<Mesh | null> {
  try {
    const topology = await new AxlClient({ role: "cli" }).topology();
    const visible = new Set(topology.peers);
    const agents = AGENT_ROLES.map((role) => ({ role, peerId: peerIdFor(role) })).filter((agent) =>
      visible.has(agent.peerId),
    );
    return { ourPublicKey: topology.ourPublicKey, agents };
  } catch {
    return null;
  }
}

const showAgentStatus: ToolDefinition = {
  name: "showAgentStatus",
  intents: ["agent_status"],
  execute: async () => {
    const mesh = await readMesh();
    const online = new Set(mesh?.agents.map((agent) => agent.role));
    const useMesh = online.size === AGENT_ROLES.length;
    const status = (role: MeshRole): string => {
      if (!mesh) return "ready (in-process)";
      return online.has(role) ? "online" : "offline";
    };
    return ok(
      "showAgentStatus",
      useMesh
        ? "Agents are running on the AXL mesh."
        : "Agents run inside this CLI. The AXL mesh is optional.",
      Object.fromEntries(AGENT_ROLES.map((role) => [role, { status: status(role) }])),
    );
  },
};

const showPeers: ToolDefinition = {
  name: "showPeers",
  intents: ["show_peers"],
  execute: async () => {
    const mesh = await readMesh();
    if (!mesh) {
      return ok("showPeers", "No AXL mesh connected. Agents run inside this CLI.", { peers: [] });
    }
    return ok("showPeers", `${mesh.agents.length} agent peers connected.`, {
      ourPublicKey: mesh.ourPublicKey,
      peers: mesh.agents.map(({ role, peerId }) => ({ role, peerId: shortPeer(peerId) })),
    });
  },
};

const showLogs: ToolDefinition = {
  name: "showLogs",
  intents: ["show_logs"],
  execute: () =>
    err(
      "showLogs",
      "EXECUTION_NOT_AVAILABLE",
      "Agent log streaming is not configured. Use your AXL node or process supervisor logs.",
    ),
};

const refreshPools: ToolDefinition = {
  name: "refreshPools",
  intents: ["refresh_pools"],
  execute: async (_, ctx) => {
    const target = resolveAgentWallet(ctx);
    const chainId = target?.chainId ?? defaultChainId();
    try {
      const entries = await refreshPoolsCache(chainId);
      return ok("refreshPools", `Discovered ${entries.length} pools on chain ${chainId}.`, {
        chainId,
        count: entries.length,
        pools: entries.map((e) => ({
          pair: `${e.pool.token0.symbol}/${e.pool.token1.symbol}`,
          feeTier: e.pool.feeTier,
          currentTick: e.pool.currentTick,
          liquidity: e.pool.liquidity,
          poolId: e.poolId,
        })),
      });
    } catch (error) {
      return err(
        "refreshPools",
        "CHAIN_READ_FAILED",
        error instanceof Error ? error.message : String(error),
      );
    }
  },
};

export const AGENT_TOOLS: readonly ToolDefinition[] = [
  showAgentStatus,
  showPeers,
  showLogs,
  refreshPools,
];
