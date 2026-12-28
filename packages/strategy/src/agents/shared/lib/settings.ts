import type { RiskProfile } from "@zuno/core";

const DEFAULT_MAX_ROUNDS = 2;
const RISK_PROFILES: readonly RiskProfile[] = ["conservative", "balanced", "aggressive"];

/** Strategist/critic rounds before the arbiter decides. */
export function maxDebateRounds(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.ZUNO_MAX_DEBATE_ROUNDS?.trim();
  if (!raw) return DEFAULT_MAX_ROUNDS;
  const rounds = Number(raw);
  if (!Number.isInteger(rounds) || rounds < 1) {
    throw new Error(`ZUNO_MAX_DEBATE_ROUNDS must be a whole number of 1 or more, got "${raw}".`);
  }
  return rounds;
}

export function configuredRiskProfile(env: NodeJS.ProcessEnv = process.env): RiskProfile {
  const raw = env.ZUNO_RISK_PROFILE?.trim().toLowerCase();
  if (!raw) return "balanced";
  const profile = RISK_PROFILES.find((candidate) => candidate === raw);
  if (!profile) {
    throw new Error(`ZUNO_RISK_PROFILE must be one of ${RISK_PROFILES.join(", ")}, got "${raw}".`);
  }
  return profile;
}
