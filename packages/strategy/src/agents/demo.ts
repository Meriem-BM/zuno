import { buildSnapshot, tickToPrice } from "@zuno/chain/uniswap";
import type { Address, PlanReady, Position } from "@zuno/core";
import { runDebate } from "./orchestrator.js";
import type { MarketReader } from "./shared/market.js";
import type { ThoughtSink } from "./shared/transcript.js";

// A made-up WETH/USDC position that has drifted to the top of its range.
// Everything after this fixture is the real pipeline: the same agents,
// stress math, and planner that run against live positions.

const OWNER: Address = "0x1111111111111111111111111111111111111111";
const CURRENT_TICK = -198_320;

const DEMO_POSITION: Position = {
  id: "demo",
  owner: OWNER,
  tickLower: -199_200,
  tickUpper: -198_200,
  liquidity: "2500000000000000",
  amount0: "303000000000000000",
  amount1: "5320000000",
  feesOwed0: "5000000000000000",
  feesOwed1: "18000000",
  pool: {
    address: "0x2222222222222222222222222222222222222222",
    chainId: 42161,
    token0: {
      address: "0x82af49447d8a07e3bd95bd0d56f35241523fbab1",
      symbol: "WETH",
      decimals: 18,
    },
    token1: {
      address: "0xaf88d065e77c8cc2239327c5edb3a432268e5831",
      symbol: "USDC",
      decimals: 6,
    },
    feeTier: 500,
    tickSpacing: 10,
    currentTick: CURRENT_TICK,
    sqrtPriceX96: "0",
    liquidity: "1000000000000000000",
    price: tickToPrice(CURRENT_TICK, 18, 6),
  },
};

const demoMarket: MarketReader = {
  snapshot: async () => buildSnapshot(DEMO_POSITION),
  risk: async () => ({
    realizedVolBps: 180,
    tickTravel24h: 750,
    gasGwei: 0.05,
    feeYield24hUsd: 0,
    source: "sample",
  }),
  gas: async (chainId) => ({ chainId, gwei: 0.05, source: "sample" }),
};

/** Runs the four-agent debate on sample data. Needs no wallet, network, or API key. */
export function runDemoDebate(onThought?: ThoughtSink): Promise<PlanReady> {
  return runDebate({
    start: { positionId: DEMO_POSITION.id, owner: OWNER, chainId: 42161, riskProfile: "balanced" },
    market: demoMarket,
    maxRounds: 2,
    onThought,
  });
}
