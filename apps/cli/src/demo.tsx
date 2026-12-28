import type { PlanReady } from "@zuno/core";
import { runDemoDebate } from "@zuno/strategy/agents";
import { Row, palette, symbols } from "@zuno/terminal";
import { Box, Text, render } from "ink";
import React from "react";
import { LiveTranscript } from "./ui/transcript.js";

export async function runDemo(): Promise<void> {
  // Same result every time, even on a machine that has an API key set.
  process.env.ZUNO_DETERMINISTIC = "true";
  const ready = await runDemoDebate();
  const app = render(<DemoReport ready={ready} />);
  const exited = app.waitUntilExit();
  app.unmount();
  await exited;
}

function DemoReport({ ready }: { ready: PlanReady }): React.ReactElement {
  const { plan, decidedBy, transcript } = ready;
  const { position, range } = plan.snapshot;
  const { token0, token1, feeTier } = position.pool;
  const { recommended } = plan;

  return (
    <Box flexDirection="column" marginY={1}>
      <Heading text="sample position" note="made-up data, real agent pipeline" />
      <Field
        name="pair"
        value={`${token0.symbol} / ${token1.symbol}  ${(feeTier / 10_000).toFixed(2)}%`}
      />
      <Field name="range" value={formatRange(range)} />
      <Field name="price" value={formatPrice(range.priceCurrent)} />
      <Field
        name="status"
        value={`${range.inRange ? "in range" : "out of range"}, ${Math.round(range.utilization * 100)}% of the way to the edge`}
      />

      <Heading text="the debate" />
      <LiveTranscript thoughts={transcript} />

      <Heading text="recommendation" />
      <Field name="new range" value={`${formatRange(recommended)}  (${recommended.kind})`} />
      <Field name="decided by" value={decidedBy} />
      <Field
        name="verdict"
        value={`${plan.risk.verdict.replaceAll("_", " ")}, confidence ${plan.risk.confidence}`}
      />
      <Field name="why" value={recommended.rationale} />
      {recommended.prepAction ? <Field name="first" value={recommended.prepAction} /> : null}
      {plan.rejected ? (
        <Field
          name="rejected"
          value={`${formatRange(plan.rejected)}  ${plan.rejectReason ?? ""}`}
        />
      ) : null}

      <Box marginTop={1}>
        <Text color={palette.muted}>
          Nothing was signed or sent. Run zuno to use your own positions.
        </Text>
      </Box>
    </Box>
  );
}

function Heading({ text, note }: { text: string; note?: string }): React.ReactElement {
  return (
    <Box marginTop={1}>
      <Text color={palette.accent}>{symbols.diamond} </Text>
      <Text color={palette.fg}>{text}</Text>
      {note ? <Text color={palette.muted}>{`  ${note}`}</Text> : null}
    </Box>
  );
}

function Field({ name, value }: { name: string; value: string }): React.ReactElement {
  return <Row field={{ key: name, value }} />;
}

function formatPrice(price: number): string {
  return price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatRange(range: { priceLower: number; priceUpper: number }): string {
  return `${formatPrice(range.priceLower)} ${symbols.arrow} ${formatPrice(range.priceUpper)}`;
}
