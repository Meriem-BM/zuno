import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TurnkeyTransactionRequest } from "@zuno/chain/wallet";
import {
  createSession,
  type Address,
  type Hex,
  type PreparedActionRecord,
  type SessionState,
} from "@zuno/core";
import {
  createMemoryAlertStore,
  createMemoryPlanStore,
  createMemoryPreparedActionStore,
} from "@zuno/storage";
import type { ExecutionContext, ToolDefinition } from "../src/contracts/types.js";
import { executeIntent } from "../src/executor/execute-intent.js";
import { TOOLS } from "../src/tools/index.js";

const WALLET = "0xabc1230000000000000000000000000000000def" as Address;
const OTHER_WALLET = "0x9990000000000000000000000000000000000999" as Address;

describe("approval safety", () => {
  it("signs the action the user approved", async () => {
    const h = await harness(tokenApproval("act_a"));
    await h.run("approve_plan", "act_a");
    const applied = await h.run("apply_plan");

    assert.equal(applied.status, "success");
    assert.deepEqual(h.signedData(), [dataFor("act_a")]);
  });

  it("does not carry an approval over to a different action", async () => {
    const h = await harness(tokenApproval("act_a"), tokenApproval("act_b"));
    await h.run("approve_plan", "act_a");
    const applied = await h.run("apply_plan", "act_b");

    assert.equal(applied.errorCode, "APPROVAL_REQUIRED");
    assert.deepEqual(h.signedData(), []);
  });

  it("drops the approval when a new action is prepared", async () => {
    const h = await harness(tokenApproval("act_a"), tokenApproval("act_b"));
    await h.run("approve_plan", "act_a");
    await h.prepare("act_b");
    const applied = await h.run("apply_plan");

    assert.equal(h.session().approvalState, "idle");
    assert.equal(applied.errorCode, "APPROVAL_REQUIRED");
    assert.deepEqual(h.signedData(), []);
  });

  it("submits an approved action only once", async () => {
    const h = await harness(tokenApproval("act_a"));
    await h.run("approve_plan", "act_a");
    await h.run("apply_plan");
    const again = await h.run("apply_plan");
    const reapproved = await h.run("approve_plan", "act_a");

    assert.equal(again.status, "error");
    assert.equal(reapproved.errorCode, "ACTION_ALREADY_SUBMITTED");
    assert.equal(h.signedData().length, 1);
  });

  it("does not resubmit after a signing error with an unknown outcome", async () => {
    const h = await harness(tokenApproval("act_a"));
    await h.run("approve_plan", "act_a");
    h.failNextSignature();
    const failed = await h.run("apply_plan");
    const retry = await h.run("apply_plan");

    assert.equal(failed.errorCode, "TURNKEY_SIGNING_FAILED");
    assert.equal(retry.errorCode, "APPROVAL_REQUIRED");
    assert.deepEqual(h.signedData(), []);
  });

  it("refuses to approve an expired action", async () => {
    const h = await harness({ ...tokenApproval("act_a"), expiresAt: Date.now() - 1 });
    const approved = await h.run("approve_plan", "act_a");

    assert.equal(approved.errorCode, "ACTION_EXPIRED");
  });

  it("refuses to sign an action that expired after approval", async () => {
    const h = await harness(tokenApproval("act_a"));
    await h.run("approve_plan", "act_a");
    await h.save({ ...tokenApproval("act_a"), expiresAt: Date.now() - 1 });
    const applied = await h.run("apply_plan");

    assert.equal(applied.errorCode, "ACTION_EXPIRED");
    assert.deepEqual(h.signedData(), []);
  });

  it("refuses an action prepared for a different wallet", async () => {
    const h = await harness({ ...tokenApproval("act_a"), ownerAddress: OTHER_WALLET });
    const approved = await h.run("approve_plan", "act_a");

    assert.equal(approved.errorCode, "WALLET_MISMATCH");
  });
});

function dataFor(id: string): Hex {
  return `0x${Buffer.from(id).toString("hex")}`;
}

function tokenApproval(id: string): PreparedActionRecord {
  return {
    id,
    kind: "approve",
    summary: {
      kind: "approve",
      tokenSymbol: "USDC",
      amount: "100",
      spenderLabel: "Permit2",
      spenderAddress: OTHER_WALLET,
    },
    transactions: [
      { chainId: 8453, to: OTHER_WALLET, data: dataFor(id), value: "0", description: id },
    ],
    state: "pending_review",
    createdAt: Date.now(),
    expiresAt: Date.now() + 60_000,
    ownerAddress: WALLET,
    chainId: 8453,
  };
}

async function harness(...records: PreparedActionRecord[]) {
  const store = createMemoryPreparedActionStore();
  for (const record of records) await store.save(record);
  const signed: TurnkeyTransactionRequest[] = [];
  let failNext = false;
  let state: SessionState = createSession({ agentWalletAddress: WALLET, chainId: 8453 }).get();

  const walletService: ExecutionContext["walletService"] = {
    create: () => Promise.reject(new Error("not used")),
    get: () => Promise.reject(new Error("not used")),
    balance: () => Promise.reject(new Error("not used")),
    async signAndSubmit(tx) {
      if (failNext) {
        failNext = false;
        throw new Error("network timeout");
      }
      signed.push(tx);
      return {
        status: "submitted",
        transactionHash: `0x${"12".repeat(32)}`,
        turnkeyActivityId: "act",
      };
    },
  };

  async function run(
    kind: "approve_plan" | "apply_plan" | "approve_token",
    planId?: string,
    tools: readonly ToolDefinition[] = TOOLS,
  ) {
    const outcome = await executeIntent(
      { intent: kind, rawInput: kind, confidence: 1, planId },
      {
        session: state,
        tools,
        walletService,
        planStore: createMemoryPlanStore(),
        alertStore: createMemoryAlertStore(),
        preparedActionStore: store,
      },
    );
    state = outcome.session;
    return outcome.result;
  }

  return {
    run,
    save: store.save,
    session: () => state,
    signedData: () => signed.map((tx) => tx.data),
    failNextSignature: () => {
      failNext = true;
    },
    prepare: (id: string) =>
      run("approve_token", undefined, [
        {
          name: "approveToken",
          intents: ["approve_token"],
          execute: () => ({
            tool: "approveToken",
            status: "needs_confirmation",
            message: "prepared",
            data: { preparedAction: { id, kind: "approve" } },
          }),
        },
      ]),
  };
}
