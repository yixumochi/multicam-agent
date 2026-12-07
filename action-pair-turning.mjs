import { loadActionPairRows } from "./action-pair-query.mjs";

const STAGES = ["Start → Middle", "Middle → End"];
const BOTH = "Both stages";

const CASE_NOTES = {
  "69:72": "Both labels describe handling a partly hidden joint. The member axes start at different angles and each changes very little from start to end (2.2° in V01 and 0.0° in V21).",
  "217:221": "Both labels describe transporting timber. The V04 beam moves from steep to shallow (87.8° of image-plane change). V28's start and end orientations are just 2.2° apart.",
  "5:178": "The panels turn by 8.1° and 10.3° overall. V06 changes angle most after the middle frame (6.1°). V21 changes most before it (7.6°).",
  "90:171": "Both labels describe timber at a joint. V28's largest measured change spans a cut from close-up to wide shot. The change of camera view can affect the measured angle.",
};

export function getActionPairTurning(pairId, options = {}) {
  const id = normalizePairId(pairId);
  const rows = loadActionPairRows(options.dataPath);
  const row = rows.find((item) => item.id === id);
  if (!row) {
    return {
      status: "missing",
      pairId: id,
      message: `No action pair ${id}.`,
      evidenceUrl: null,
    };
  }
  const sides = row.stages.map((stage, index) => presentSide(row, stage, index));
  const gapDegrees = gap(row);
  const partial = sides.some((side) => side.netValue === null);
  return {
    status: partial ? "partial" : "compared",
    pairId: id,
    cases: row.cases,
    names: row.names,
    score: Number(row.score.toFixed(3)),
    shared: row.shared === true,
    sides,
    gapDegrees,
    gapMeaning: "abs(abs(netA) - abs(netB)). This is not a stage change.",
    message: partial ? "One start-to-end angle is missing, so the gap between the two sides is not computed." : null,
    caseNote: CASE_NOTES[id] ?? null,
    caseNoteSource: CASE_NOTES[id] ? "action-pair-summary/summary.js caseExamples" : null,
    evidenceUrl: `/index.html#action-pair=${id}`,
  };
}

export function gap(pair) {
  const [first, second] = pair.stages.map((stage) => stage.net);
  if (first === null || second === null) return null;
  return Number(Math.abs(Math.abs(first) - Math.abs(second)).toFixed(1));
}

export function largest(stage) {
  if (stage.angles.includes(null)) return null;
  const [first, second] = stage.angles.map((angle) => Number(Math.abs(angle).toFixed(1)));
  if (first === second) return BOTH;
  return STAGES[Number(second > first)];
}

function presentSide(row, stage, index) {
  const winner = largestDetail(stage);
  return {
    caseId: row.cases[index],
    actionName: row.names[index],
    net: signed(stage.net),
    netValue: stage.net,
    recordedZero: stage.net === 0,
    missingNet: stage.net === null,
    startToMiddle: signed(stage.angles[0]),
    middleToEnd: signed(stage.angles[1]),
    largestStage: winner.name,
    largestStageChange: winner.signed,
  };
}

function largestDetail(stage) {
  const name = largest(stage);
  if (!name) return { name: null, signed: null };
  if (name === BOTH) return { name, signed: null };
  const index = name === "Middle → End" ? 1 : 0;
  return { name, signed: signed(stage.angles[index]) };
}

function signed(value) {
  if (value === null || value === undefined) return null;
  const degrees = Math.abs(value).toFixed(1);
  const sign = Number(degrees) === 0 ? "" : value > 0 ? "+" : "−";
  return `${sign}${degrees}°`;
}

function normalizePairId(value) {
  if (typeof value !== "string" || !/^\d+:\d+$/.test(value.trim())) {
    throw new Error("pairId must be an action pair id such as 90:171.");
  }
  return value.trim();
}
