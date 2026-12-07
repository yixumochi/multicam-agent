import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { classifySpatialTurn, metricCompletedThisTurn } from "../spatial-turn.mjs";

const pair = (first, second) => ({ kind: "spatial", surface: "compare", first, second });
const fromFixture = (turn) => {
  const p = new URL(turn.page, "http://local");
  return pair(p.searchParams.get("first"), p.searchParams.get("second"));
};
const { tasks, field: metricFields } = JSON.parse(readFileSync(new URL("./spatial-turn-fixture.json", import.meta.url), "utf8"));

for (const task of tasks.filter((item) => item.id.startsWith("M"))) {
  test(task.id + " uses the current cases and previous metric only when continuation is enabled", () => {
    const [start, follow] = task.turns;
    const field = metricFields[task.id];
    const metric = field === "object_area_m2" ? "footprint" : field.replace("_area_m2", "");
    const first = classifySpatialTurn(fromFixture(start), start.question);
    assert.equal(first.metric, metric);
    assert.equal(first.callTool, true);
    const current = fromFixture(follow);
    const previous = first.pair;
    const second = classifySpatialTurn(current, follow.question, first.metric, previous);
    assert.equal(second.kind, "follow-up");
    assert.equal(second.metric, metric);
    assert.deepEqual(second.pair, { first: current.first, second: current.second, source: "page" });
    assert.equal(second.callTool, true);
    assert.equal(classifySpatialTurn(current, follow.question, null, previous).callTool, false);
  });
}

test("S04 describes part coverage and S05 asks about finished footprint alongside posture", () => {
  for (const [id, expected] of [["S04", "part"], ["S05", "footprint"]]) {
    const [input] = tasks.find((item) => item.id === id).turns;
    const turn = classifySpatialTurn(fromFixture(input), input.question);
    assert.equal(turn.metric, expected);
    assert.equal(turn.callTool, true);
  }
});

test("continuation generalizes to a different case and size phrasing", () => {
  const before = pair("V23", "V01");
  const current = pair("V20", "V01");
  for (const prompt of ["右边不动，当前哪一侧更小？", "两边分别有多少？", "再换一组，这一对怎么样？"]) {
    const result = classifySpatialTurn(current, prompt, "part", before);
    assert.equal(result.kind, "follow-up", prompt);
    assert.equal(result.metric, "part", prompt);
    assert.equal(result.pair.first, "V20", prompt);
  }
});

test("an explicit metric or explicitly named pair overrides the previous comparison", () => {
  const before = pair("V23", "V01");
  const current = pair("V20", "V01");
  const turn = classifySpatialTurn(current, "换成 V07 和 V06 的机械臂活动范围，哪边更大？", "part", before);
  assert.equal(turn.metric, "machine");
  assert.deepEqual(turn.pair, { first: "V07", second: "V06", source: "question" });
  assert.equal(turn.kind, "question");
  const replacement = classifySpatialTurn(current, "前面问了机械臂的活动面积，这次改看成品占地。", "machine", before);
  assert.equal(replacement.metric, "footprint");
});

test("switching cases alone does not trigger a comparison of unrelated properties", () => {
  const before = pair("V23", "V01");
  const current = pair("V20", "V01");
  for (const prompt of ["你好！", "这次工人为什么要绕远路？", "现在这对的通行净空哪边更大？", "新案例什么时候拍的？", "两边成品材料是什么？"]) {
    const turn = classifySpatialTurn(current, prompt, "part", before);
    assert.equal(turn.callTool, false, prompt);
    assert.equal(turn.selectSkill, false, prompt);
  }
});

test("only the successful selected pair can update the saved metric and pair", () => {
  const current = pair("V20", "V01");
  const turn = classifySpatialTurn(current, "工人活动范围各有多大？");
  const result = (firstCaseId, secondCaseId, status, isError = false) => [{
    name: "compare_spatial_cases",
    result: { isError, details: { firstCaseId, secondCaseId, status } },
  }];
  assert.equal(metricCompletedThisTurn(turn, result("V20", "V01", "compared")), "human");
  assert.equal(metricCompletedThisTurn(turn, result("V23", "V01", "compared")), null);
  assert.equal(metricCompletedThisTurn(turn, result("V20", "V01", "missing")), null);
  assert.equal(metricCompletedThisTurn(turn, result("V20", "V01", "compared", true)), null);
});
