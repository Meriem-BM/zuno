import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import pkg from "../package.json" with { type: "json" };

const ENTRY = fileURLToPath(new URL("../src/index.tsx", import.meta.url));
const TSX = import.meta.resolve("tsx");

// No keys and an empty home folder: what a first-time user has.
function zuno(...args: string[]) {
  return spawnSync(process.execPath, ["--import", TSX, ENTRY, ...args], {
    encoding: "utf8",
    input: "",
    cwd: mkdtempSync(join(tmpdir(), "zuno-cli-")),
    env: { PATH: process.env.PATH, HOME: mkdtempSync(join(tmpdir(), "zuno-home-")) },
  });
}

describe("zuno command line", () => {
  it("prints help", () => {
    const run = zuno("--help");
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /zuno demo/u);
  });

  it("prints the package version", () => {
    const run = zuno("--version");
    assert.equal(run.stdout.trim(), pkg.version);
  });

  it("rejects unknown arguments", () => {
    const run = zuno("--nope");
    assert.equal(run.status, 2);
    assert.match(run.stderr, /Unknown argument: --nope/u);
  });

  it("explains itself when there is no interactive terminal", () => {
    const run = zuno();
    assert.equal(run.status, 1);
    assert.match(run.stderr, /needs an interactive terminal/u);
  });

  it("runs the demo with no keys, wallet, or config", () => {
    const run = zuno("demo");
    assert.equal(run.status, 0, run.stderr);
    for (const role of ["scout", "strategist", "critic"]) {
      assert.match(run.stdout, new RegExp(role, "u"));
    }
    assert.match(run.stdout, /recommendation/u);
    assert.match(run.stdout, /Nothing was signed or sent/u);
  });
});
