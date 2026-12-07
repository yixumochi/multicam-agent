import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { lookupCaseAction, lookupCaseActionInCatalog } from "./lookup-case-action-query.mjs";

test("V29 Hold member returns four annotations, three intervals, and the two boards", () => {
  const result = lookupCaseAction({ caseId: "V29", actionName: "Hold member" });
  assert.equal(result.annotationCount, 4);
  assert.equal(result.distinctIntervalCount, 3);
  assert.deepEqual(result.events.map((event) => event.id), [
    "E-1694041ed958bf",
    "E-36bb5b4a58b97b",
    "E-0f7bef6f49ad7a",
    "E-6b6a54dcb15d65",
  ]);
  const board19 = result.boards.find((board) => board.boardId === "19");
  const board17 = result.boards.find((board) => board.boardId === "17");
  assert.equal(board19.relation, "same-event");
  assert.equal(board19.title, "Hold member");
  assert.equal(board19.eventId, "E-0f7bef6f49ad7a");
  assert.equal(board17.relation, "same-interval-other-action");
  assert.equal(board17.title, "Operate drill/driver");
  assert.equal(board17.eventId, "E-bff2cddc473804");
});

test("a known case with an unmatched action name returns zero", () => {
  const result = lookupCaseAction({ caseId: "V29", actionName: "Hold member during approach" });
  assert.equal(result.annotationCount, 0);
  assert.equal(result.distinctIntervalCount, 0);
  assert.deepEqual(result.events, []);
  assert.deepEqual(result.boards, []);
});

test("the same clock on two source videos counts as two intervals", () => {
  const catalog = {
    action_wheel: {
      named_events: [
        { id: "E-task40", action_name: "Hold member", v_id: "V99", start: 20, end: 22, region: "A", video: "evidence/videos/task40.mp4" },
        { id: "E-task43", action_name: "Hold member", v_id: "V99", start: 20, end: 22, region: "B", video: "evidence/videos/task43.mp4" },
      ],
    },
    observation_boards: [
      { case: "V99", id: "01", title: "Hold member", start: "20", end: "22", eventId: "E-task43", source: "task43.mp4", sourceStart: 20, sourceEnd: 22, url: "https://example.test/43" },
      { case: "V99", id: "02", title: "Operate drill/driver", start: "20", end: "22", eventId: "E-drill", source: "task40.mp4", sourceStart: 20, sourceEnd: 22, url: "https://example.test/40" },
      { case: "V99", id: "03", title: "Other video", start: "20", end: "22", eventId: "E-other", source: "task99.mp4", sourceStart: 20, sourceEnd: 22, url: "https://example.test/99" },
    ],
  };
  const result = lookupCaseActionInCatalog(catalog, { caseId: "V99", actionName: "Hold member" }, "fixture");
  assert.equal(result.annotationCount, 2);
  assert.equal(result.distinctIntervalCount, 2);
  const hold = result.boards.find((board) => board.boardId === "01");
  const drill = result.boards.find((board) => board.boardId === "02");
  assert.equal(hold.relation, "same-event");
  assert.equal(hold.eventId, "E-task43");
  assert.equal(drill.relation, "same-interval-other-action");
  assert.equal(drill.source, "task40.mp4");
  assert.equal(result.boards.some((board) => board.boardId === "03"), false);
});

test("V29 board 19 returns the case note for 88.0–90.3 only", () => {
  const result = lookupCaseAction({
    caseId: "V29",
    actionName: "Hold member",
    boardId: "19",
    eventId: "E-0f7bef6f49ad7a",
  });
  assert.equal(result.descriptionStatus, "matched");
  assert.equal(
    result.applicableDescription,
    "At 88.0–90.3 s the gripper holds, a hand steadies, and a person uses a power tool on the same frames.",
  );
  assert.equal(result.located.source, "task43.mp4");
  assert.equal(result.located.sourceAgreed, true);
  assert.equal(result.located.timesAgreed, true);
  assert.equal(result.located.eventAgreed, true);
  assert.equal(result.boards.find((board) => board.boardId === "17").relation, "same-interval-other-action");
  const otherInterval = lookupCaseAction({
    caseId: "V29",
    actionName: "Hold member",
    eventId: "E-1694041ed958bf",
  });
  assert.equal(otherInterval.descriptionStatus, "none");
  assert.equal(otherInterval.applicableDescription, null);
});

test("V29 board 11 has no applicable case note", () => {
  const result = lookupCaseAction({
    caseId: "V29",
    actionName: "Position member",
    boardId: "11",
    eventId: "E-68eaaaf8749929",
  });
  assert.equal(result.descriptionStatus, "none");
  assert.equal(result.applicableDescription, null);
  assert.equal(JSON.stringify(result).includes("gripper holds"), false);
  assert.equal(result.boards.find((board) => board.boardId === "11").relation, "same-event");
});

test("a timed case note is read from the catalog and stays on its interval", () => {
  const catalog = {
    cases: [
      {
        id: "V99",
        reading_note: "How to read V99. At 20–22 s the gripper holds, a hand steadies, and a person uses a power tool on the same frames. Later text.",
      },
    ],
    action_wheel: {
      named_events: [
        { id: "E-task43", action_name: "Hold member", v_id: "V99", start: 20, end: 22, region: "B", video: "evidence/videos/task43.mp4" },
        { id: "E-later", action_name: "Hold member", v_id: "V99", start: 30, end: 32, region: "C", video: "task43.mp4" },
      ],
    },
    observation_boards: [
      { case: "V99", id: "01", title: "Hold member", start: "20", end: "22", eventId: "E-task43", source: "task43.mp4", sourceStart: 20, sourceEnd: 22, url: "https://example.test/43" },
    ],
  };
  const matched = lookupCaseActionInCatalog(catalog, {
    caseId: "V99",
    actionName: "Hold member",
    boardId: "01",
    eventId: "E-task43",
  }, "fixture");
  assert.equal(matched.descriptionStatus, "matched");
  assert.equal(matched.applicableDescription, "At 20–22 s the gripper holds, a hand steadies, and a person uses a power tool on the same frames.");
  const later = lookupCaseActionInCatalog(catalog, {
    caseId: "V99",
    actionName: "Hold member",
    eventId: "E-later",
  }, "fixture");
  assert.equal(later.descriptionStatus, "none");
  assert.equal(later.applicableDescription, null);
  const unscoped = lookupCaseActionInCatalog(catalog, { caseId: "V99", actionName: "Hold member" }, "fixture");
  assert.equal(unscoped.annotationCount, 2);
  assert.equal(unscoped.descriptionStatus, undefined);
});

test("a missing catalog throws instead of returning zero", () => {
  assert.throws(
    () => lookupCaseAction({ caseId: "V29", actionName: "Hold member" }, {
      catalogPath: fileURLToPath(new URL("./missing-catalog.json", import.meta.url)),
    }),
    /Could not read the MultiCam catalog/,
  );
});
