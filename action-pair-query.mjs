import fs from "node:fs";
import { join } from "node:path";
import { SITE_ROOT } from "./app-paths.mjs";

export const ACTION_PAIR_DATA_PATH = join(SITE_ROOT, "action-pair-summary", "data.json");

const PAIR_SCOPES = new Set(["cross", "same", "all"]);

export function loadActionPairRows(dataPath = ACTION_PAIR_DATA_PATH) {
  let text;
  try {
    text = fs.readFileSync(dataPath, "utf8");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not read action pair data: ${message}`);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not parse action pair data: ${message}`);
  }
  if (!data || !Array.isArray(data.rows)) {
    throw new Error("Action pair data has no rows array");
  }
  return data.rows;
}

export function countActionNamePairs(rows, input) {
  const drawingCase = normalizeDrawingCase(input?.drawingCase);
  const pairScope = normalizePairScope(input?.pairScope);
  const minScore = normalizeMinScore(input?.minScore);
  const matches = rows.filter((row) => matchesConditions(row, drawingCase, pairScope, minScore));
  return {
    count: matches.length,
    drawingCase,
    pairScope,
    minScore,
    ids: matches.map((row) => row.id),
  };
}

function matchesConditions(row, drawingCase, pairScope, minScore) {
  if (pairScope !== "all" && row.shared !== (pairScope === "same")) return false;
  if (drawingCase !== "all" && !row.cases.includes(drawingCase)) return false;
  return row.score >= minScore;
}

function normalizeDrawingCase(value) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error("drawingCase is required. Use a case id such as V28, or all for the whole site.");
  }
  const drawingCase = value.trim();
  if (drawingCase.toLowerCase() === "all") return "all";
  if (!/^V\d{2}$/.test(drawingCase)) {
    throw new Error(`drawingCase must be all or a case id such as V28. Received ${drawingCase}.`);
  }
  return drawingCase;
}

function normalizePairScope(value) {
  if (typeof value !== "string" || !PAIR_SCOPES.has(value)) {
    throw new Error("pairScope must be cross, same, or all.");
  }
  return value;
}

function normalizeMinScore(value) {
  const minScore = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(minScore) || minScore < 0 || minScore > 1) {
    throw new Error("minScore must be a fraction from 0 to 1. 70% is 0.70.");
  }
  return minScore;
}
