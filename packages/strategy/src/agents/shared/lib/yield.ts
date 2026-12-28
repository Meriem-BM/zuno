import { liquidityForAmounts } from "@zuno/chain/uniswap";
import type { PlanCandidate, Pool } from "@zuno/core";
import { token1PriceUsd } from "../../../planner/risk/prices.js";

export interface PositionFeesInput {
  pool: Pool;
  tickLower: number;
  tickUpper: number;
  // The position's own tokens, in atomic units.
  amount0: string;
  amount1: string;
  // High-to-low price travel over the last 24h, in ticks.
  tickTravel24h: number;
}

export interface FeeEstimate {
  feeYield24hUsd: number;
  source: string;
}

// Fees this position would earn in a day:
//   fee rate × volume traded against its own liquidity
// Moving the price by d(sqrtP) trades L × d(sqrtP) of token1 against
// liquidity L, so no pool-wide volume or liquidity figure is needed.
//
// Conservative: it counts one pass over the day's high-to-low travel. Price
// that moves back and forth earns more. Returns 0 when the range is inactive
// or the tokens cannot be priced, which makes the gas check fail safe.
export function estimatePositionFees({
  pool,
  tickLower,
  tickUpper,
  amount0,
  amount1,
  tickTravel24h,
}: PositionFeesInput): FeeEstimate {
  const source = "estimate:fee_rate*own_liquidity*price_travel";
  const token1Usd = token1PriceUsd(pool);
  const active = pool.currentTick >= tickLower && pool.currentTick < tickUpper;
  if (token1Usd === null || !active) return { feeYield24hUsd: 0, source };

  const liquidity = Number(
    liquidityForAmounts(
      amount0,
      amount1,
      pool.currentTick,
      tickLower,
      tickUpper,
      pool.token0.decimals,
      pool.token1.decimals,
    ),
  );
  const travel = Math.max(tickTravel24h, 0);
  // Travel beyond the edges of the range earns nothing.
  const inRangeShare = travel === 0 ? 1 : Math.min(1, (tickUpper - tickLower) / (travel * 2));
  const sqrtPrice = Math.pow(1.0001, pool.currentTick / 2);
  const sqrtPriceMove = (sqrtPrice * travel * Math.log(1.0001)) / 2;
  const volume1 = (liquidity * sqrtPriceMove * inRangeShare) / 10 ** pool.token1.decimals;

  return { feeYield24hUsd: volume1 * (pool.feeTier / 1_000_000) * token1Usd, source };
}

/** Fees for a rebalance candidate once its target amounts are in place. */
export function estimateCandidateFees(
  candidate: PlanCandidate,
  pool: Pool,
  tickTravel24h: number,
): FeeEstimate {
  return estimatePositionFees({
    pool,
    tickLower: candidate.tickLower,
    tickUpper: candidate.tickUpper,
    // `required` includes tokens still to be swapped for; `deploy` may not.
    amount0: candidate.required0 ?? candidate.deploy0,
    amount1: candidate.required1 ?? candidate.deploy1,
    tickTravel24h,
  });
}

/** Days of this position's fees needed to pay for the gas. */
export function gasYieldRatio(gasCostUsd: number, feeYield24hUsd: number): number {
  if (feeYield24hUsd <= 0) return Infinity;
  return gasCostUsd / feeYield24hUsd;
}

export function describeGasCost(ratio: number, ceiling: number): string {
  if (!Number.isFinite(ratio)) return "no estimated fees to cover the gas";
  const days = ratio < 10 ? ratio.toFixed(1) : ratio.toFixed(0);
  return `gas costs about ${days} days of this position's fees (limit ${ceiling})`;
}

export const GAS_SUGGESTION = "add capital or wait for lower gas";
