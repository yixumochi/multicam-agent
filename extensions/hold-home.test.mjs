import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { classifyHomeTurn, matchOperatorAction } from "./hold-home.mjs";

const original = "同样是扶木头，人和机器人分别怎么做？";
const rewrite = "工人怎么扶住木件、机械臂怎么稳住";
const natural = "现场的人怎样托着木头，机器人怎样把构件扶稳？";

test("a human and machine support question uses the catalog action that covers both sides", () => {
  for (const message of [original, rewrite, natural]) {
    const turn = classifyHomeTurn(message);
    assert.equal(turn.callTool, true);
    assert.equal(turn.plan.actionName, "Hold member");
    assert.deepEqual(turn.plan.sides.map((side) => side.caseId), ["V01", "V29"]);
    assert.equal(turn.plan.sides[0].caseHref, "/index.html#human-led/V01");
    assert.equal(turn.plan.sides[0].boardHref, "");
    assert.deepEqual(turn.plan.sides[0].call, { caseId: "V01", actionName: "Hold member" });
    assert.equal(turn.plan.sides[1].caseHref, "/index.html#human-robot/V29");
    assert.equal(turn.plan.sides[1].boardHref, "/observation/index.html#V29/19");
    assert.equal(turn.plan.sides[1].call.boardId, "19");
    assert.equal(turn.plan.sides[1].call.eventId, "E-0f7bef6f49ad7a");
  }
});

const joint = "机械臂在接头怎么扶住木头";
const sawing = "机械臂锯切时怎么扶住木料";

test("a machine-only question uses the single catalog case on the homepage", () => {
  const jointTurn = classifyHomeTurn(joint);
  assert.equal(jointTurn.callTool, true);
  assert.equal(jointTurn.kind, "operator-action");
  assert.equal(jointTurn.plan.compare, false);
  assert.equal(jointTurn.plan.actionName, "Hold timber at joint");
  assert.deepEqual(jointTurn.plan.sides.map((side) => side.caseId), ["V28"]);
  assert.equal(jointTurn.plan.sides[0].caseHref, "/index.html#robotic-assembly/V28");
  assert.deepEqual(jointTurn.plan.sides[0].call, { caseId: "V28", actionName: "Hold timber at joint" });

  const sawTurn = classifyHomeTurn(sawing);
  assert.equal(sawTurn.callTool, true);
  assert.equal(sawTurn.kind, "operator-action");
  assert.equal(sawTurn.plan.actionName, "Hold stock during sawing");
  assert.deepEqual(sawTurn.plan.sides.map((side) => side.caseId), ["V04"]);
  assert.equal(sawTurn.plan.sides[0].caseHref, "/index.html#human-robot/V04");
  assert.deepEqual(sawTurn.plan.sides[0].call, { caseId: "V04", actionName: "Hold stock during sawing" });
});

test("one word form of a qualifier is enough", () => {
  const catalog = {
    cases: [
      { id: "V04", installation_group: "Human–robot", source_case_mode: "Mixed", case_page: "https://example.test/#human-robot/V04" },
    ],
    action_wheel: {
      named_events: [
        { action_name: "Hold stock during sawing", v_id: "V04" },
        { action_name: "Hold stock at saw station", v_id: "V04" },
      ],
    },
    observation_boards: [],
  };
  const plan = matchOperatorAction(sawing, catalog);
  assert.equal(plan.actionName, "Hold stock during sawing");
  assert.deepEqual(plan.sides.map((side) => side.caseId), ["V04"]);
});

test("a question that is not an operator action does not call the lookup", () => {
  assert.equal(classifyHomeTurn("今天天气怎么样").callTool, false);
  assert.equal(classifyHomeTurn("V29 第 11 板在记录什么").callTool, false);
});

test("the matcher does not contain the acceptance sentences", () => {
  const source = readFileSync(new URL("./hold-home.mjs", import.meta.url), "utf8");
  assert.equal(source.includes(original), false);
  assert.equal(source.includes(rewrite), false);
  assert.equal(source.includes(natural), false);
  assert.equal(source.includes(joint), false);
  assert.equal(source.includes(sawing), false);
});
