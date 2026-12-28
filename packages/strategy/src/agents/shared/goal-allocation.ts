import type { CreateGoal, Pool } from "@zuno/core";
import {
  allocateForCreate,
  allocateForCreateTwoSided,
  type CreateAllocation,
} from "../../planner/planning/inventory.js";

/** Splits the user's capital into the two token amounts a range needs. */
export function allocateGoal(
  pool: Pool,
  tickLower: number,
  tickUpper: number,
  goal: CreateGoal,
): CreateAllocation {
  if (goal.capital2) return buildTwoSidedAllocation(pool, tickLower, tickUpper, goal);
  const capitalToken = capitalSide(pool, goal.capital?.tokenSymbol);
  const capitalAmount = parseAtomic(
    goal.capital?.amount ?? "0",
    capitalToken === "token0" ? pool.token0.decimals : pool.token1.decimals,
  );
  return allocateForCreate({ pool, tickLower, tickUpper, capitalAmount, capitalToken });
}

function buildTwoSidedAllocation(
  pool: Pool,
  tickLower: number,
  tickUpper: number,
  goal: CreateGoal,
): CreateAllocation {
  const c1 = goal.capital;
  const c2 = goal.capital2;
  const resolve = (
    capital: { tokenSymbol: string; amount: string } | undefined,
  ): { side: "token0" | "token1"; amount: bigint } | null => {
    if (!capital?.tokenSymbol || !capital.amount) return null;
    if (symbolMatches(pool, capital.tokenSymbol, "token0")) {
      return { side: "token0", amount: parseAtomic(capital.amount, pool.token0.decimals) };
    }
    if (symbolMatches(pool, capital.tokenSymbol, "token1")) {
      return { side: "token1", amount: parseAtomic(capital.amount, pool.token1.decimals) };
    }
    return null;
  };
  const r1 = resolve(c1);
  const r2 = resolve(c2);
  let amount0Provided = 0n;
  let amount1Provided = 0n;
  for (const r of [r1, r2]) {
    if (!r) continue;
    if (r.side === "token0") amount0Provided += r.amount;
    else amount1Provided += r.amount;
  }
  return allocateForCreateTwoSided({
    pool,
    tickLower,
    tickUpper,
    amount0Provided,
    amount1Provided,
  });
}

function capitalSide(pool: Pool, capitalSymbol: string | undefined): "token0" | "token1" {
  if (!capitalSymbol) return "token0";
  if (symbolMatches(pool, capitalSymbol, "token0")) return "token0";
  if (symbolMatches(pool, capitalSymbol, "token1")) return "token1";
  return "token0";
}

export function symbolMatches(pool: Pool, symbol: string, side: "token0" | "token1"): boolean {
  const s = symbol.toLowerCase();
  const target = (side === "token0" ? pool.token0.symbol : pool.token1.symbol).toLowerCase();
  if (s === target) return true;
  if ((s === "eth" && target === "weth") || (s === "weth" && target === "eth")) return true;
  return false;
}

function parseAtomic(amount: string, decimals: number): bigint {
  const cleaned = amount.trim();
  if (!cleaned || !/^\d+(?:\.\d+)?$/u.test(cleaned)) return 0n;
  const [whole = "0", frac = ""] = cleaned.split(".");
  const padded = frac.padEnd(decimals, "0").slice(0, decimals);
  try {
    return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(padded || "0");
  } catch {
    return 0n;
  }
}
