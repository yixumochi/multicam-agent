import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runAgentLoop } from "./node_modules/@earendil-works/pi-coding-agent/node_modules/@earendil-works/pi-agent-core/dist/agent-loop.js";
import {
  ACTION_PAIR_DATA_PATH,
  countActionNamePairs,
  loadActionPairRows,
} from "./action-pair-query.mjs";
import { createCountActionNamePairsTool } from "./action-pair-tool.mjs";

const rows = loadActionPairRows();

function count(drawingCase, minScore, pairScope) {
  return countActionNamePairs(rows, { drawingCase, minScore, pairScope }).count;
}

test("the site file has 420 action-name pair rows", () => {
  assert.equal(rows.length, 420);
});

test("counts match the Action Pair Summary filters", () => {
  assert.deepEqual(
    [count("V28", 0.7, "cross"), count("V28", 0.7, "same"), count("V28", 0.7, "all")],
    [5, 13, 18],
  );
  assert.deepEqual(
    [count("all", 0.7, "cross"), count("all", 0.7, "same"), count("all", 0.7, "all")],
    [20, 41, 61],
  );
  assert.deepEqual(
    [count("V28", 0.8, "cross"), count("V28", 0.8, "same"), count("V28", 0.8, "all")],
    [3, 5, 8],
  );
});

test("pair 9:109 is shared even though its drawings are V06 and V20", () => {
  const pair = rows.find((row) => row.id === "9:109");
  assert.ok(pair);
  assert.deepEqual(pair.cases, ["V06", "V20"]);
  assert.equal(pair.shared, true);
  assert.ok(Math.abs(pair.score - 0.7240911722183228) < 1e-12);
  const same = countActionNamePairs(rows, { drawingCase: "all", pairScope: "same", minScore: 0.7 });
  const cross = countActionNamePairs(rows, { drawingCase: "all", pairScope: "cross", minScore: 0.7 });
  assert.ok(same.ids.includes("9:109"));
  assert.equal(cross.ids.includes("9:109"), false);
  const oldCross = rows.filter((row) => row.score >= 0.7 && row.cases[0] !== row.cases[1]);
  assert.equal(oldCross.length, 21);
  assert.equal(cross.count, 20);
});

test("a score equal to the threshold is included", () => {
  const pair = rows.find((row) => row.id === "9:109");
  const nextScore = rows.map((row) => row.score).filter((score) => score > pair.score).sort((a, b) => a - b)[0];
  const atThreshold = countActionNamePairs(rows, {
    drawingCase: "all",
    pairScope: "all",
    minScore: pair.score,
  });
  const aboveThreshold = countActionNamePairs(rows, {
    drawingCase: "all",
    pairScope: "all",
    minScore: nextScore,
  });
  assert.ok(atThreshold.ids.includes(pair.id));
  assert.equal(aboveThreshold.ids.includes(pair.id), false);
  assert.ok(atThreshold.count > aboveThreshold.count);
});

test("a valid filter with no rows returns 0", () => {
  assert.equal(count("V28", 0.99, "cross"), 0);
});

test("the Pi tool execution layer marks a missing file as an error and a zero count as success", async () => {
  const missingPath = fileURLToPath(new URL("./tests/missing-action-pairs.json", import.meta.url));
  const missing = await executeThroughPi(missingPath, {
    drawingCase: "V28",
    pairScope: "cross",
    minScore: 0.7,
  });
  assert.equal(missing.isError, true);
  assert.match(missing.content.map((part) => part.text || "").join(""), /Could not read action pair data/);

  const zero = await executeThroughPi(ACTION_PAIR_DATA_PATH, {
    drawingCase: "V28",
    pairScope: "cross",
    minScore: 0.99,
  });
  assert.equal(zero.isError, false);
  assert.equal(zero.details.count, 0);
});

function assistantToolCall(args) {
  return {
    role: "assistant",
    content: [{ type: "toolCall", id: "call-count", name: "count_action_name_pairs", arguments: args }],
    api: "faux",
    provider: "faux",
    model: "faux-1",
    usage: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
    stopReason: "toolUse",
    timestamp: Date.now(),
  };
}

async function executeThroughPi(dataPath, args) {
  const tool = createCountActionNamePairsTool({ dataPath });
  const messages = await runAgentLoop(
    [{ role: "user", content: "count", timestamp: Date.now() }],
    { systemPrompt: "", messages: [], tools: [tool] },
    {
      model: { id: "faux-1", provider: "faux", api: "faux" },
      convertToLlm: (items) => items,
      shouldStopAfterTurn: async () => true,
    },
    async () => {},
    undefined,
    () => ({
      async *[Symbol.asyncIterator]() {
        const message = assistantToolCall(args);
        yield { type: "done", reason: "toolUse", message };
      },
      result: async () => assistantToolCall(args),
    }),
  );
  const receipt = messages.find((message) => message.role === "toolResult");
  assert.ok(receipt);
  return receipt;
}

test("the real data path is the site Action Pair Summary file", () => {
  assert.match(ACTION_PAIR_DATA_PATH, /action-pair-summary[\\/]data\.json$/);
});
