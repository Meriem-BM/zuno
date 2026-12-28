import assert from "node:assert/strict";
import { after, before, describe, it, mock } from "node:test";
import { runDemoDebate } from "../../src/agents/index.js";

describe("demo debate", () => {
  const previous = process.env.ZUNO_DETERMINISTIC;
  before(() => {
    process.env.ZUNO_DETERMINISTIC = "true";
  });
  after(() => {
    mock.restoreAll();
    if (previous === undefined) delete process.env.ZUNO_DETERMINISTIC;
    else process.env.ZUNO_DETERMINISTIC = previous;
  });

  it("revises after a rejection and converges without touching the network", async () => {
    const fetchMock = mock.method(globalThis, "fetch", () => Promise.reject(new Error("offline")));
    const { plan, decidedBy, transcript } = await runDemoDebate();

    assert.equal(fetchMock.mock.callCount(), 0);
    assert.equal(decidedBy, "critic");
    assert.ok(transcript.some((t) => t.tag === "veto_all"));
    assert.ok(transcript.some((t) => t.tag === "revise"));
    assert.ok(plan.recommended.tickLower < plan.snapshot.position.pool.currentTick);
    assert.ok(plan.recommended.tickUpper > plan.snapshot.position.pool.currentTick);
  });

  it("states missing tokens in whole units, not wei", async () => {
    const { plan } = await runDemoDebate();
    assert.match(plan.recommended.prepAction ?? "", /acquire 0\.\d{1,6} WETH/u);
  });
});
