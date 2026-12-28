import type {
  AgentThought,
  CandidateJudgment,
  CreateCandidate,
  CreateProposal,
  Critique,
  Plan,
  PlanCandidate,
  PlanReady,
  Pool,
  PositionSnapshot,
  RebalanceProposal,
  RiskNote,
  RiskProfile,
} from "@zuno/core";
import { newPlanId } from "@zuno/core";
import { ZERO_ADDRESS } from "@zuno/chain/uniswap";
import { BUFFER_FLOOR_HOURS } from "./lib/constants.js";

// Turns an accepted critique into the final plan. Shared by the AXL critic
// process and the in-process orchestrator so both produce the same plan.

/** The first accepted candidate that exists. An LLM critic can return an index that does not. */
function acceptedJudgment(
  critique: Critique,
  candidateCount: number,
): CandidateJudgment | undefined {
  return critique.judgments.find(
    (j) => j.verdict === "accept" && j.index >= 0 && j.index < candidateCount,
  );
}

export function hasValidAccept(critique: Critique, candidateCount: number): boolean {
  return acceptedJudgment(critique, candidateCount) !== undefined;
}

function criticAcceptedSummary(buffer: number, riskProfile: RiskProfile): string {
  const floor = BUFFER_FLOOR_HOURS[riskProfile];
  const buf = buffer.toFixed(0);
  return buffer >= floor
    ? `Cleared the ${riskProfile} stress floor with a ${buf}h volatility buffer (Critic accepted).`
    : `Accepted under ${riskProfile} profile with a ${buf}h volatility buffer (below the ${floor}h ideal - Critic accepted).`;
}

function rateBuffer(hours: number): Pick<RiskNote, "verdict" | "confidence"> {
  return {
    verdict: hours >= 36 ? "approve" : "approve_with_caution",
    confidence: hours >= 48 ? 0.9 : hours >= 24 ? 0.78 : 0.62,
  };
}

interface AcceptedInput<P> {
  proposal: P;
  critique: Critique;
  transcript: AgentThought[];
  riskProfile: RiskProfile;
}

export function rebalanceReady({
  proposal,
  critique,
  transcript,
  riskProfile,
}: AcceptedInput<RebalanceProposal>): PlanReady {
  const { context } = proposal;
  const accepted = acceptedJudgment(critique, proposal.candidates.length)!;
  const recommended = proposal.candidates[accepted.index]!;
  const rejected = proposal.candidates.find((_, i) => i !== accepted.index);
  const losingJudgment = critique.judgments.find((j) => j.index !== accepted.index);
  const buffer = accepted.stressBufferHours ?? 0;
  const { verdict, confidence } = rateBuffer(buffer);

  const plan: Plan = {
    id: newPlanId(),
    kind: "rebalance",
    positionId: context.snapshot.position.id,
    createdAt: Date.now(),
    snapshot: context.snapshot,
    recommended,
    rejected,
    rejectReason: losingJudgment?.reason,
    risk: {
      verdict,
      confidence,
      reasons: [
        criticAcceptedSummary(buffer, riskProfile),
        accepted.reason,
        critique.rationale,
        `regime ${context.regime} · vol ${context.realizedVolBps}bps · gas ${context.gasGwei.toFixed(2)}gwei`,
      ],
    },
  };
  return { plan, decidedBy: "critic", transcript: [...transcript] };
}

export function createReady({
  proposal,
  critique,
  transcript,
  riskProfile,
}: AcceptedInput<CreateProposal>): PlanReady {
  const accepted = acceptedJudgment(critique, proposal.candidates.length)!;
  const recommended = proposal.candidates[accepted.index]!;
  const losingJudgment = critique.judgments.find((j) => j.index !== accepted.index);
  const surveyed = proposal.context.surveyedPools[recommended.poolIndex]!;
  const pool = surveyed.pool;
  const buffer = accepted.stressBufferHours ?? 0;
  const { verdict, confidence } = rateBuffer(buffer);

  const planCandidate: PlanCandidate = {
    kind: "hold",
    tickLower: recommended.tickLower,
    tickUpper: recommended.tickUpper,
    priceLower: recommended.priceLower,
    priceUpper: recommended.priceUpper,
    deploy0: recommended.amount0,
    deploy1: recommended.amount1,
    residual0: "0",
    residual1: "0",
    required0: recommended.amount0,
    required1: recommended.amount1,
    shortfall0: "0",
    shortfall1: "0",
    slippageBps: 50,
    prepAction: recommended.prepAction,
    rationale: recommended.rationale,
  };
  const rejected = proposal.candidates
    .filter((_, i) => i !== accepted.index)
    .map(
      (c) =>
        ({
          kind: "hold" as const,
          tickLower: c.tickLower,
          tickUpper: c.tickUpper,
          priceLower: c.priceLower,
          priceUpper: c.priceUpper,
          deploy0: c.amount0,
          deploy1: c.amount1,
          residual0: "0",
          residual1: "0",
          rationale: c.rationale,
        }) as PlanCandidate,
    )[0];

  const plan: Plan = {
    id: newPlanId(),
    kind: "create",
    positionId: `create:${pool.token0.symbol}/${pool.token1.symbol}@${pool.feeTier}`,
    createdAt: Date.now(),
    snapshot: createSnapshot(pool, recommended),
    recommended: planCandidate,
    rejected,
    rejectReason: losingJudgment?.reason,
    risk: {
      verdict,
      confidence,
      reasons: [
        criticAcceptedSummary(buffer, riskProfile),
        accepted.reason,
        critique.rationale,
        `regime ${surveyed.regime} · vol ${surveyed.realizedVolBps}bps · gas ${proposal.context.gasGwei.toFixed(2)}gwei`,
      ],
    },
  };
  return { plan, decidedBy: "critic", transcript: [...transcript] };
}

function createSnapshot(pool: Pool, candidate: CreateCandidate): PositionSnapshot {
  return {
    takenAt: Date.now(),
    range: {
      inRange: true,
      distanceFromBoundary: pool.tickSpacing * 4,
      utilization: 0.5,
      priceLower: candidate.priceLower,
      priceUpper: candidate.priceUpper,
      priceCurrent: pool.price,
    },
    position: {
      id: "create",
      owner: ZERO_ADDRESS,
      tickLower: candidate.tickLower,
      tickUpper: candidate.tickUpper,
      liquidity: "0",
      amount0: candidate.amount0,
      amount1: candidate.amount1,
      feesOwed0: "0",
      feesOwed1: "0",
      pool,
    },
  };
}
