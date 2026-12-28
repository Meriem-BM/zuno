import type { Pool } from "@zuno/core";

const STABLECOINS = new Set(["usdc", "usdt", "dai", "frax", "lusd", "tusd", "usde"]);
const ETH_PRICE_USD_FALLBACK = 2400;

export function isStablecoin(symbol: string): boolean {
  return STABLECOINS.has(symbol.toLowerCase());
}

function isEth(symbol: string): boolean {
  return ["eth", "weth"].includes(symbol.toLowerCase());
}

/** ETH in USD, read from the pool when it pairs ETH with a stablecoin. */
export function ethPriceUsd(pool: Pool): number {
  if (pool.price > 0) {
    if (isEth(pool.token0.symbol) && isStablecoin(pool.token1.symbol)) return pool.price;
    if (isStablecoin(pool.token0.symbol) && isEth(pool.token1.symbol)) return 1 / pool.price;
  }
  return ETH_PRICE_USD_FALLBACK;
}

/** Token1 in USD, or null when the pool has neither a stablecoin nor ETH to price it from. */
export function token1PriceUsd(pool: Pool): number | null {
  if (isStablecoin(pool.token1.symbol)) return 1;
  if (isEth(pool.token1.symbol)) return ethPriceUsd(pool);
  if (pool.price <= 0) return null;
  if (isStablecoin(pool.token0.symbol)) return 1 / pool.price;
  if (isEth(pool.token0.symbol)) return ethPriceUsd(pool) / pool.price;
  return null;
}
