import type { Address, Plan, PreparedActionRecord } from "@zuno/core";
import type {
  ApproveTokenSummary,
  CreatePositionPreparedActionSummary,
  ErrorCode,
  ExecutionContext,
  SwapPreparedActionSummary,
} from "../../contracts/types.js";
import { planStore, preparedActionStore } from "../shared.js";

export type LoadedPreparedAction =
  | { kind: "swap"; record: PreparedActionRecord<SwapPreparedActionSummary> }
  | { kind: "create"; record: PreparedActionRecord<CreatePositionPreparedActionSummary> }
  | { kind: "approve"; record: PreparedActionRecord<ApproveTokenSummary> };

export type LoadedAction = { kind: "plan"; record: Plan } | LoadedPreparedAction;

export async function loadAction(id: string, ctx: ExecutionContext): Promise<LoadedAction | null> {
  const plan = await planStore(ctx).get(id);
  if (plan) return { kind: "plan", record: plan };

  const record = await preparedActionStore(ctx).get(id);
  switch (record?.kind) {
    case "swap":
      return { kind: "swap", record: record as PreparedActionRecord<SwapPreparedActionSummary> };
    case "lp_create":
      return {
        kind: "create",
        record: record as PreparedActionRecord<CreatePositionPreparedActionSummary>,
      };
    case "approve":
      return { kind: "approve", record: record as PreparedActionRecord<ApproveTokenSummary> };
    default:
      return null;
  }
}

/** Runs before approval and again before signing, because either check can go stale in between. */
export function checkPreparedAction(
  record: PreparedActionRecord,
  wallet: Address,
): { code: ErrorCode; message: string } | null {
  if (record.state === "submitted" || record.state === "confirmed") {
    const hash = record.transactionHash ? ` (${record.transactionHash})` : "";
    return {
      code: "ACTION_ALREADY_SUBMITTED",
      message: `${record.id} was already submitted${hash}.`,
    };
  }
  if (record.ownerAddress.toLowerCase() !== wallet.toLowerCase()) {
    return {
      code: "WALLET_MISMATCH",
      message: `${record.id} was prepared for a different wallet (${record.ownerAddress}).`,
    };
  }
  if (record.expiresAt <= Date.now()) {
    return {
      code: "ACTION_EXPIRED",
      message: `${record.id} has expired. Ask for it again to get current prices.`,
    };
  }
  return null;
}
