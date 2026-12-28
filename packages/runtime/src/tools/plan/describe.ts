import type { TurnkeySignResult } from "@zuno/chain/wallet";
import type { Address } from "@zuno/core";
import type { ApplyPlanData, ApprovePlanData } from "../../contracts/types.js";
import { describeMintAmounts } from "../wallet/index.js";
import type { LoadedPreparedAction } from "./actions.js";

const NO_RANGE = { priceLower: 0, priceUpper: 0 };

export function describeApproval(
  action: LoadedPreparedAction,
  wallet: Address,
): { message: string; data: ApprovePlanData } {
  const { id } = action.record;
  const base = {
    planId: id,
    actionId: id,
    positionId: id,
    agentWalletAddress: wallet,
    approvalState: "approved",
    executionState: "approved",
    warnings: [] as string[],
    verdict: "approve",
    confidence: 1,
    signer: "turnkey",
  } as const;

  switch (action.kind) {
    case "create": {
      const { summary } = action.record;
      return {
        message: `Approved create-position ${id}. Turnkey signing is now allowed.`,
        data: {
          ...base,
          kind: "plan",
          summary: `mint ${describeMintAmounts(summary)}`,
          warnings: summary.notes,
          reasons: ["create-position prepared from agent debate"],
        },
      };
    }
    case "approve": {
      const { summary } = action.record;
      return {
        message: `Approved ${summary.tokenSymbol} approval ${id}. Turnkey signing is now allowed.`,
        data: {
          ...base,
          kind: "approve",
          summary: `approve ${summary.amount} ${summary.tokenSymbol} for ${summary.spenderLabel}`,
          reasons: ["approval prepared"],
          tokenSymbol: summary.tokenSymbol,
          tokenAmount: summary.amount,
          spenderLabel: summary.spenderLabel,
          spenderAddress: summary.spenderAddress,
        },
      };
    }
    case "swap": {
      const { summary } = action.record;
      return {
        message: `Approved swap ${id}. Turnkey signing is now allowed.`,
        data: {
          ...base,
          kind: "swap",
          summary: summary.route,
          tokenIn: summary.tokenIn,
          tokenOut: summary.tokenOut,
          amountIn: summary.amountIn,
          amountOut: summary.amountOut,
          minimumOut: summary.minimumOut,
          route: summary.route,
          estimatedGas: summary.estimatedGas,
          estimatedGasUsd: summary.estimatedGasUsd,
          reasons: ["swap prepared by the Uniswap Trading API"],
        },
      };
    }
  }
}

export function describeSubmission(
  action: LoadedPreparedAction,
  wallet: Address,
  signed: TurnkeySignResult,
): { message: string; data: ApplyPlanData } {
  const { id } = action.record;
  const base = {
    planId: id,
    actionId: id,
    positionId: id,
    agentWalletAddress: wallet,
    approvalState: "approved",
    executionState: "submitted",
    status: "submitted",
    oldRange: NO_RANGE,
    newRange: NO_RANGE,
    residual: { token0: "0", token1: "0" },
    estimatedGas: "unavailable",
    estimatedGasUsd: 0,
    verdict: "approve",
    confidence: 1,
    signer: "turnkey",
    transactionHash: signed.transactionHash,
    turnkeyActivityId: signed.turnkeyActivityId,
  } as const;

  switch (action.kind) {
    case "create": {
      const { summary } = action.record;
      const pair = `${summary.pool.token0.symbol}/${summary.pool.token1.symbol}`;
      return {
        message: `Submitted create-position ${id} through Turnkey.`,
        data: {
          ...base,
          kind: "create_position",
          summary: `mint ${describeMintAmounts(summary)} on ${pair} ${(summary.pool.feeTier / 10_000).toFixed(2)}%`,
          pair,
          feeTier: summary.pool.feeTier,
          newRange: { priceLower: summary.priceLower, priceUpper: summary.priceUpper },
          estimatedSlippage: summary.slippageBps / 10_000,
          reasons: ["create-position submitted; tokenId visible after confirmation"],
          warnings: summary.notes,
        },
      };
    }
    case "approve": {
      const { summary } = action.record;
      return {
        message: `Submitted ${summary.tokenSymbol} approval through the Turnkey-backed Zuno wallet.`,
        data: {
          ...base,
          kind: "approve",
          summary: `approve ${summary.amount} ${summary.tokenSymbol} for ${summary.spenderLabel}`,
          pair: summary.tokenSymbol,
          feeTier: 0,
          estimatedSlippage: 0,
          reasons: ["approval submitted"],
          warnings: [],
          tokenSymbol: summary.tokenSymbol,
          tokenAmount: summary.amount,
          spenderLabel: summary.spenderLabel,
          spenderAddress: summary.spenderAddress,
        },
      };
    }
    case "swap": {
      const { summary } = action.record;
      return {
        message: `Submitted ${id} through the Turnkey-backed Zuno wallet.`,
        data: {
          ...base,
          kind: "swap",
          summary: `${summary.amountIn} ${summary.tokenIn.symbol} → ${summary.amountOut} ${summary.tokenOut.symbol}`,
          pair: `${summary.tokenIn.symbol}/${summary.tokenOut.symbol}`,
          feeTier: summary.feeTier ?? 0,
          estimatedGas: summary.estimatedGas ?? "unavailable",
          estimatedGasUsd: summary.estimatedGasUsd ?? 0,
          estimatedSlippage: 0.005,
          reasons: ["swap submitted through the Uniswap Trading API"],
          warnings: summary.notes,
          tokenIn: summary.tokenIn,
          tokenOut: summary.tokenOut,
          amountIn: summary.amountIn,
          amountOut: summary.amountOut,
          minimumOut: summary.minimumOut,
          route: summary.route,
        },
      };
    }
  }
}
