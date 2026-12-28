import type { CreateCandidate, PlanCandidate } from "@zuno/core";

/** A new-position candidate in the shape plans are stored and executed in. */
export function toPlanCandidate(c: CreateCandidate): PlanCandidate {
  return {
    kind: "hold",
    tickLower: c.tickLower,
    tickUpper: c.tickUpper,
    priceLower: c.priceLower,
    priceUpper: c.priceUpper,
    deploy0: c.amount0,
    deploy1: c.amount1,
    residual0: "0",
    residual1: "0",
    required0: c.amount0,
    required1: c.amount1,
    shortfall0: "0",
    shortfall1: "0",
    slippageBps: 50,
    prepAction: c.prepAction,
    rationale: c.rationale,
    expectedYield24hUsd: c.expectedYield24hUsd,
  };
}
