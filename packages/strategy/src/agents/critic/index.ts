import type {
  AxlEnvelope,
  Critique,
  Deadlock,
  FlowFailed,
  FlowStart,
  PlanReady,
  Proposal,
} from "@zuno/core";
import { AxlClient } from "../../axl/index.js";
import { makeLogger } from "../shared/log.js";
import { maxDebateRounds } from "../shared/lib/settings.js";
import { createReady, hasValidAccept, rebalanceReady } from "../shared/ready.js";
import { axlThoughtChannel } from "../shared/transcript.js";
import { runCritic, runCriticCreate } from "./handler.js";

const log = makeLogger("critic");
const client = new AxlClient({ role: "critic" });

const MAX_ROUNDS = maxDebateRounds();

const flows = new Map<
  string,
  {
    history: Array<{ proposal: Proposal; critique: Critique }>;
    riskProfile: FlowStart["riskProfile"];
  }
>();

log(`online  peer=${client.peerId.slice(0, 12)}…  axl=${client.apiUrl}  maxRounds=${MAX_ROUNDS}`);

await client.listen(async (env) => {
  if (env.kind !== "proposal" && env.kind !== "revision") return;
  const { proposal, riskProfile } = env.payload as {
    proposal: Proposal;
    riskProfile?: FlowStart["riskProfile"];
  };
  log(
    `${env.kind}  kind=${proposal.kind}  round=${proposal.round}  candidates=${proposal.candidates.length}`,
  );

  try {
    const channel = axlThoughtChannel(client, env.requestId, "critic");
    const critique =
      proposal.kind === "rebalance"
        ? await runCritic({
            proposal,
            channel,
            riskProfile: riskProfile ?? "balanced",
          })
        : await runCriticCreate({
            proposal,
            channel,
            riskProfile: riskProfile ?? "balanced",
          });

    const slot = flows.get(env.requestId) ?? { history: [], riskProfile };
    slot.history.push({ proposal, critique });
    flows.set(env.requestId, slot);

    if (critique.decision === "accept") {
      if (!hasValidAccept(critique, proposal.candidates.length)) {
        critique.decision = "revise";
      } else {
        const outcome = { critique, transcript: [], riskProfile: riskProfile ?? "balanced" };
        const ready =
          proposal.kind === "rebalance"
            ? rebalanceReady({ ...outcome, proposal })
            : createReady({ ...outcome, proposal });
        flows.delete(env.requestId);
        const planEnv: AxlEnvelope<PlanReady> = {
          requestId: env.requestId,
          from: "critic",
          to: "cli",
          kind: "plan_ready",
          payload: ready,
          ts: Date.now(),
        };
        await client.send(planEnv);
        log(`accept → cli  plan=${ready.plan.id}`);
        return;
      }
    }

    if (slot.history.length >= MAX_ROUNDS) {
      flows.delete(env.requestId);
      const deadlock: Deadlock = {
        history: slot.history,
        reason: critique.rationale,
      };
      const arbEnv: AxlEnvelope<{ deadlock: Deadlock; riskProfile?: FlowStart["riskProfile"] }> = {
        requestId: env.requestId,
        from: "critic",
        to: "arbiter",
        kind: "deadlock",
        payload: { deadlock, riskProfile: slot.riskProfile },
        ts: Date.now(),
      };
      await client.send(arbEnv);
      log(`deadlock → arbiter  rounds=${slot.history.length}`);
      return;
    }

    const revEnv: AxlEnvelope<{ critique: Critique; riskProfile?: FlowStart["riskProfile"] }> = {
      requestId: env.requestId,
      from: "critic",
      to: "strategist",
      kind: "critique",
      payload: { critique, riskProfile: slot.riskProfile },
      ts: Date.now(),
    };
    await client.send(revEnv);
    log(`critique → strategist  round=${proposal.round}  decision=${critique.decision}`);
  } catch (err) {
    flows.delete(env.requestId);
    const failure: FlowFailed = {
      stage: "critic",
      message: err instanceof Error ? err.message : String(err),
    };
    log(`flow_failed  ${failure.message}`);
    await client.send({
      requestId: env.requestId,
      from: "critic",
      to: "cli",
      kind: "flow_failed",
      payload: failure,
      ts: Date.now(),
    });
  }
});
