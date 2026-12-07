import assert from "node:assert/strict";
import test from "node:test";
import { PUBLIC_SITE_URL, publicAssetUrl, publicSiteFiles } from "../app-paths.mjs";
import { classifyActionTurningTurn } from "../action-turning-turn.mjs";
import { findDesignReferences } from "../design-reference-query.mjs";
import { classifyDesignTurn } from "../design-reference-turn.mjs";
import { classifySpatialTurn } from "../spatial-turn.mjs";

test("English action inflections retain the matching evidence in design search", () => {
  for (const action of ["place", "placed", "placement"]) {
    const result = findDesignReferences({
      query: "Is there a board that shows a cassette placed on a turntable?",
      aspects: ["cassette", action, "turntable"].map((word) => ({ label: word, words: [word] })),
    });
    assert.equal(result.references[0]?.events[0]?.actionName, "Place cassette on turntable", action);
  }
});

test("English spatial comparisons reuse the metric for the currently selected pair", () => {
  const previous = { kind: "spatial", first: "V11", second: "V23" };
  const current = { ...previous, second: "V28" };
  const first = classifySpatialTurn(previous, "How large is the recorded area covered by the workers?");
  assert.equal(first.metric, "human");
  const continued = classifySpatialTurn(current, "What about these two?", first.metric, first.pair);
  assert.equal(continued.kind, "follow-up");
  assert.equal(continued.metric, "human");
  assert.equal(continued.pair.second, "V28");
  const instead = classifySpatialTurn(current, "Now compare the finished footprints.", first.metric, first.pair);
  assert.equal(instead.kind, "question");
  assert.equal(instead.metric, "footprint");
});

test("English action questions preserve the distinction between counts and turning", () => {
  const page = { pairScope: "all", pairId: "7:167" };
  assert.equal(classifyActionTurningTurn(page, "Which phase turns most?").topic, "largest-stage");
  assert.equal(classifyActionTurningTurn(page, "How many pairs have a name similarity of at least 70%?").kind, "count");
});

test("English design follow-ups retain the original question when requesting human-led examples", () => {
  const page = { kind: "design" };
  const previous = { question: "Can you find a record of cutting a projecting dowel?", aspects: [] };
  assert.equal(classifyDesignTurn(page, "I want to make a timber joint.").kind, "clarify");
  const follow = classifyDesignTurn(page, "Are there any human-led examples?", previous);
  assert.equal(follow.kind, "follow-up");
  assert.equal(follow.role, "human");
  assert.equal(follow.question, previous.question);
});

test("English design responses show a verified board and its evidence boundary", () => {
  const result = findDesignReferences({
    query: "Can I learn from a held strut turning? Was its speed constant?",
    aspects: [
      { label: "turning a held strut", words: ["rotate held strut", "rotate", "strut"] },
      { label: "constant angular speed", words: ["constant speed", "angular velocity"] },
    ],
  });
  assert.equal(result.status, "partial");
  assert.equal(result.references[0].links[0].url, "/observation/index.html#V24/22");
  assert.match(result.conclusion, /available records do not confirm .constant angular speed/);
});

test("English design gaps name the requested conditions without displaying unrelated cards", () => {
  const result = findDesignReferences({
    query: "Is there an example of using expansion bolts to fix timber to a concrete wall?",
    aspects: [
      { label: "metal expansion bolts", words: ["metal expansion bolt"] },
      { label: "fixing timber to a concrete wall", words: ["fix concrete wall", "timber"] },
    ],
  });
  assert.equal(result.status, "gap");
  assert.deepEqual(result.references, []);
  assert.match(result.conclusion, /searchable MultiCam .*metal expansion bolts.*concrete wall/);
});

test("only catalogue-listed resources redirect to the established public site", () => {
  const manifest = { website: PUBLIC_SITE_URL, public_files: [{ path: "plates/example A.jpg" }] };
  const files = publicSiteFiles(manifest);
  assert.equal(publicAssetUrl("plates/example A.jpg", "?v=1", files), `${PUBLIC_SITE_URL}plates/example%20A.jpg?v=1`);
  assert.equal(publicAssetUrl("plates/not-in-catalog.jpg", "", files), null);
  assert.equal(publicSiteFiles({ ...manifest, website: "https://example.org/" }).size, 0);
});
