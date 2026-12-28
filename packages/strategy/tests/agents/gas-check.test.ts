import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSnapshot, liquidityForAmounts, tickToPrice } from "@zuno/chain/uniswap";
import type { MarketContext, Position, RebalanceProposal } from "@zuno/core";
import { runCritic } from "../../src/agents/critic/handler.js";
import { enforceCriticFloor } from "../../src/agents/shared/lib/critic-floor.js";
import { estimatePositionFees, gasYieldRatio } from "../../src/agents/shared/lib/yield.js";
import { critiqueWithContext, proposeCandidates } from "../../src/planner/index.js";

const TICK = -198_320;
const LOWER = TICK - 1000;
const UPPER = TICK + 1000;

// WETH/USDC 0.05%, in range, scaled so that size 1 is roughly $5,000.
function position(size: number, poolLiquidity = "1000000000000000000"): Position {
  return {
    id: "1",
    owner: "0x1111111111111111111111111111111111111111",
    tickLower: LOWER,
    tickUpper: UPPER,
    liquidity: "1",
    amount0: BigInt(Math.round(1e18 * size)).toString(),
    amount1: BigInt(Math.round(2500e6 * size)).toString(),
    feesOwed0: "0",
    feesOwed1: "0",
    pool: {
      address: "0x2222222222222222222222222222222222222222",
      chainId: 1,
      token0: {
        address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
        symbol: "WETH",
        decimals: 18,
      },
      token1: {
        address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
        symbol: "USDC",
        decimals: 6,
      },
      feeTier: 500,
      tickSpacing: 10,
      currentTick: TICK,
      sqrtPriceX96: "0",
      liquidity: poolLiquidity,
      price: tickToPrice(TICK, 18, 6),
    },
  };
}

function fees(p: Position, tickTravel24h = 500): number {
  return estimatePositionFees({ ...p, tickTravel24h }).feeYield24hUsd;
}

function proposal(size: number, gasGwei: number): RebalanceProposal {
  const snapshot = buildSnapshot(position(size));
  const { amount0, amount1 } = snapshot.position;
  const context: MarketContext = {
    snapshot,
    regime: "ranging",
    realizedVolBps: 100,
    tickTravel24h: 500,
    gasGwei,
    feeYield24hUsd: 0,
    summary: "test",
    source: "test",
  };
  return {
    kind: "rebalance",
    context,
    round: 0,
    rationale: "test",
    candidates: [
      {
        kind: "hold",
        tickLower: LOWER,
        tickUpper: UPPER,
        priceLower: tickToPrice(LOWER, 18, 6),
        priceUpper: tickToPrice(UPPER, 18, 6),
        deploy0: amount0,
        deploy1: amount1,
        residual0: "0",
        residual1: "0",
        rationale: "test",
      },
    ],
  };
}

async function judge(size: number, gasGwei: number) {
  const previous = process.env.ZUNO_DETERMINISTIC;
  process.env.ZUNO_DETERMINISTIC = "true";
  try {
    const critique = await runCritic({
      proposal: proposal(size, gasGwei),
      riskProfile: "balanced",
      channel: { emit: async () => {}, history: () => [] },
    });
    return critique.judgments[0]!;
  } finally {
    if (previous === undefined) delete process.env.ZUNO_DETERMINISTIC;
    else process.env.ZUNO_DETERMINISTIC = previous;
  }
}

describe("position fee estimate", () => {
  it("equals fee rate x own liquidity x price movement", () => {
    const p = position(1);
    const liquidity = Number(liquidityForAmounts(p.amount0, p.amount1, TICK, LOWER, UPPER, 18, 6));
    const sqrt = (tick: number) => Math.sqrt(1.0001 ** tick);
    // USDC traded against this liquidity when the price moves 500 ticks around today's price.
    const volumeUsd = (liquidity * (sqrt(TICK + 250) - sqrt(TICK - 250))) / 1e6;
    assert.ok(Math.abs(fees(p) / (volumeUsd * 0.0005) - 1) < 0.001);
  });

  it("scales with the position, not the pool", () => {
    assert.ok(Math.abs(fees(position(1)) / fees(position(0.01)) - 100) < 0.01);
    assert.equal(fees(position(1, "1000000000000000000")), fees(position(1, "9".repeat(24))));
  });

  it("is zero when the range is inactive or the tokens cannot be priced", () => {
    assert.equal(fees({ ...position(1), tickLower: TICK + 10, tickUpper: TICK + 500 }), 0);
    const unknown = position(1);
    unknown.pool.token0 = { ...unknown.pool.token0, symbol: "AAA" };
    unknown.pool.token1 = { ...unknown.pool.token1, symbol: "BBB" };
    assert.equal(fees(unknown), 0);
    assert.equal(gasYieldRatio(1, 0), Infinity);
  });

  it("values the position the same when the stablecoin is token0", () => {
    const p = position(1);
    const flipped: Position = {
      ...p,
      tickLower: -UPPER,
      tickUpper: -LOWER,
      amount0: p.amount1,
      amount1: p.amount0,
      pool: {
        ...p.pool,
        token0: p.pool.token1,
        token1: p.pool.token0,
        currentTick: -TICK,
        price: 1 / p.pool.price,
      },
    };
    assert.ok(Math.abs(fees(flipped) / fees(p) - 1) < 0.001);
  });
});

describe("gas check", () => {
  it("passes a large position and flags a small one at the same gas price", async () => {
    const large = await judge(20, 5);
    const small = await judge(0.02, 5);
    assert.equal(large.verdict, "accept");
    assert.equal(small.verdict, "revise");
    assert.match(small.reason, /gas costs about \d+ days of this position's fees/u);
  });

  it("passes a small position when gas is cheap", async () => {
    assert.equal((await judge(0.02, 0.005)).verdict, "accept");
  });

  it("overrides an LLM critic that accepts past the ceiling", () => {
    const p = proposal(0.02, 5);
    const result = enforceCriticFloor(
      {
        proposal: p,
        decision: "accept",
        rationale: "looks fine",
        judgments: [{ index: 0, verdict: "accept", reason: "fine" }],
      },
      [{ index: 0, stress: { base: 48, double: 24, triple: 16 }, gasYield: 40 }],
      "balanced",
    );
    assert.equal(result.judgments[0]!.verdict, "revise");
    assert.equal(result.decision, "revise");
  });

  it("adds a caution in the rule-based planner", () => {
    const context = { realizedVolBps: 100, tickTravel24h: 200, gasGwei: 5, source: "test" };
    const review = (size: number) => {
      const snapshot = buildSnapshot(position(size));
      return critiqueWithContext(snapshot, proposeCandidates(snapshot), context).risk;
    };
    assert.equal(review(200).verdict, "approve");
    const small = review(0.02);
    assert.equal(small.verdict, "approve_with_caution");
    assert.ok(small.reasons.some((r) => /gas costs about/u.test(r)));
  });
});
