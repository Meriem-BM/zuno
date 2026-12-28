import type {
  AgentRole,
  AgentThought,
  ChainId,
  CreateProposal,
  CreateStart,
  Critique,
  FlowStart,
  PlanReady,
  RebalanceProposal,
} from "@zuno/core";
import { runScout, runScoutCreate } from "./scout/handler.js";
import { runStrategist, runStrategistCreate } from "./strategist/handler.js";
import { runCritic, runCriticCreate } from "./critic/handler.js";
import { runArbiter, runArbiterCreate } from "./arbiter/handler.js";
import type { MarketReader } from "./shared/market.js";
import { maxDebateRounds } from "./shared/lib/settings.js";
import { createReady, hasValidAccept, rebalanceReady } from "./shared/ready.js";
import type { ThoughtChannel, ThoughtSink } from "./shared/transcript.js";

export interface OrchestratorOptions {
  start: FlowStart;
  onThought?: ThoughtSink;
  maxRounds?: number;
  /** Where Scout reads the position and market from. Defaults to live chain data. */
  market?: MarketReader;
}

export async function runDebate({
  start,
  onThought,
  maxRounds = maxDebateRounds(),
  market,
}: OrchestratorOptions): Promise<PlanReady> {
  const riskProfile = start.riskProfile ?? "balanced";
  const transcript: AgentThought[] = [];
  const accumulator: ThoughtSink = async (thought) => {
    transcript.push(thought);
    if (onThought) await onThought(thought);
  };

  const context = await runScout({
    start,
    channel: roleChannel("scout", accumulator),
    market,
  });

  const history: Array<{ proposal: RebalanceProposal; critique: Critique }> = [];

  for (let round = 0; round < maxRounds; round++) {
    const proposal = await runStrategist({
      context,
      channel: roleChannel("strategist", accumulator),
      round,
      priorCritique: round === 0 ? undefined : history[round - 1]!.critique,
      priorProposal: round === 0 ? undefined : history[round - 1]!.proposal,
    });

    const critique = await runCritic({
      proposal,
      channel: roleChannel("critic", accumulator),
      riskProfile,
    });
    history.push({ proposal, critique });

    if (critique.decision === "accept" && hasValidAccept(critique, proposal.candidates.length)) {
      return rebalanceReady({ proposal, critique, transcript, riskProfile });
    }
  }

  const arbiterChannel = roleChannel("arbiter", accumulator);
  const decision = await runArbiter({
    history,
    channel: arbiterChannel,
    riskProfile,
    transcript: [...transcript],
  });
  return { ...decision.ready, transcript: [...transcript] };
}

function roleChannel(role: Exclude<AgentRole, "cli">, accumulator: ThoughtSink): ThoughtChannel {
  const local: AgentThought[] = [];
  return {
    async emit(thought) {
      const stamped: AgentThought = { ...thought, role: thought.role ?? role };
      local.push(stamped);
      await accumulator(stamped);
    },
    history: () => [...local],
  };
}

export interface CreateOrchestratorOptions {
  start: CreateStart;
  chainId: ChainId;
  onThought?: ThoughtSink;
  maxRounds?: number;
}

export async function runDebateCreate({
  start,
  chainId,
  onThought,
  maxRounds = maxDebateRounds(),
}: CreateOrchestratorOptions): Promise<PlanReady> {
  const riskProfile = start.goal.riskProfile ?? "balanced";
  const transcript: AgentThought[] = [];
  const accumulator: ThoughtSink = async (thought) => {
    transcript.push(thought);
    if (onThought) await onThought(thought);
  };

  const context = await runScoutCreate({
    start,
    chainId,
    channel: roleChannel("scout", accumulator),
  });

  const history: Array<{ proposal: CreateProposal; critique: Critique }> = [];

  for (let round = 0; round < maxRounds; round++) {
    const proposal = await runStrategistCreate({
      context,
      channel: roleChannel("strategist", accumulator),
      round,
      priorCritique: round === 0 ? undefined : history[round - 1]!.critique,
      priorProposal: round === 0 ? undefined : history[round - 1]!.proposal,
    });
    const critique = await runCriticCreate({
      proposal,
      channel: roleChannel("critic", accumulator),
      riskProfile,
    });
    history.push({ proposal, critique });

    if (critique.decision === "accept" && hasValidAccept(critique, proposal.candidates.length)) {
      return createReady({ proposal, critique, transcript, riskProfile });
    }
  }

  const arbiterChannel = roleChannel("arbiter", accumulator);
  const decision = await runArbiterCreate({
    history,
    channel: arbiterChannel,
    riskProfile,
    transcript: [...transcript],
  });
  return { ...decision.ready, transcript: [...transcript] };
}
