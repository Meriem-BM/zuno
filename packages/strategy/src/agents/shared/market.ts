import { buildSnapshot, getPosition } from "@zuno/chain/uniswap";
import type { ChainId, FlowStart, PositionSnapshot } from "@zuno/core";
import type { RiskContext } from "../../planner/index.js";
import { loadRiskContext } from "../../planner/risk/oracle.js";
import { readGasGwei, type GasReading } from "./lib/gas.js";

/** Everything Scout reads from the outside world for a rebalance. */
export interface MarketReader {
  snapshot(start: FlowStart): Promise<PositionSnapshot>;
  risk(snapshot: PositionSnapshot): Promise<RiskContext>;
  gas(chainId: ChainId): Promise<GasReading>;
}

export const liveMarket: MarketReader = {
  snapshot: async ({ positionId, owner, chainId }) =>
    buildSnapshot(await getPosition(positionId, { owner, chainId })),
  risk: (snapshot) => loadRiskContext(snapshot),
  gas: (chainId) => readGasGwei(chainId),
};
