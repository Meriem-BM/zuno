import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { configuredRiskProfile, maxDebateRounds } from "../../src/agents/shared/lib/settings.js";

describe("agent settings", () => {
  it("treats blank values as unset", () => {
    assert.equal(maxDebateRounds({ ZUNO_MAX_DEBATE_ROUNDS: "" }), 2);
    assert.equal(configuredRiskProfile({ ZUNO_RISK_PROFILE: "" }), "balanced");
  });

  it("reads configured values", () => {
    assert.equal(maxDebateRounds({ ZUNO_MAX_DEBATE_ROUNDS: "4" }), 4);
    assert.equal(configuredRiskProfile({ ZUNO_RISK_PROFILE: "Conservative" }), "conservative");
  });

  it("rejects values that would disable the safety checks", () => {
    assert.throws(() => maxDebateRounds({ ZUNO_MAX_DEBATE_ROUNDS: "0" }), /whole number/u);
    assert.throws(() => configuredRiskProfile({ ZUNO_RISK_PROFILE: "yolo" }), /must be one of/u);
  });
});
