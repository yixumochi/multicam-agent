import { readFileSync } from "node:fs";
import path from "node:path";
import { SITE_ROOT } from "./app-paths.mjs";

export { SITE_ROOT };

const FOOTPRINT_SIMILAR = 0.2;
const ACTIVITY_SIMILAR = 0.15;
const PART_SIMILAR = 0.15;
const LARGE_ACTIVITY_RATIO = 1.5;
export const SPATIAL_RULE_TEXT = "Footprints are similar when they differ by at most 20% of the larger value. Total activity and part coverage are similar within 15%. A large difference means the larger value is at least 1.5 times the smaller, and that label applies only to total activity. Human coverage and machine coverage have no similarity threshold and no large-difference label. A recorded 0 stays an area of 0; do not turn it into a ratio.";
const UNSUPPORTED = new Set(["V26"]);

export function compareSpatialCases(input, options = {}) {
  const firstCaseId = normalizeCaseId(input?.firstCaseId, "firstCaseId");
  const secondCaseId = normalizeCaseId(input?.secondCaseId, "secondCaseId");
  const paths = measurementPaths(options);
  if (firstCaseId === secondCaseId) {
    return {
      status: "duplicate",
      firstCaseId,
      secondCaseId,
      message: `${firstCaseId} is selected on both sides. Choose two different cases.`,
      sources: paths,
    };
  }
  const unsupported = [firstCaseId, secondCaseId].filter((id) => UNSUPPORTED.has(id));
  if (unsupported.length > 0) {
    return {
      status: "unsupported",
      firstCaseId,
      secondCaseId,
      unsupported,
      message: `${unsupported.join(" and ")} cannot enter a two-case spatial comparison on this site.`,
      sources: paths,
    };
  }
  const { rows, metrics } = loadSpatialData(paths);
  const missing = [firstCaseId, secondCaseId].filter((id) => !rows.has(id));
  if (missing.length > 0) {
    return {
      status: "missing",
      firstCaseId,
      secondCaseId,
      missing,
      message: `No spatial measurement record for ${missing.join(" and ")}.`,
      sources: paths,
    };
  }
  const first = presentCase(firstCaseId, rows.get(firstCaseId), metrics.get(firstCaseId) ?? null, paths.modelMetrics);
  const second = presentCase(secondCaseId, rows.get(secondCaseId), metrics.get(secondCaseId) ?? null, paths.modelMetrics);
  const unitsComparable = first.unit === second.unit;
  const comparisons = unitsComparable ? {
    footprint: compareValues(first, second, "footprint", FOOTPRINT_SIMILAR),
    activity: compareValues(first, second, "activity", ACTIVITY_SIMILAR, { largeDifference: true }),
    human: compareValues(first, second, "human", null),
    machine: compareValues(first, second, "machine", null),
    part: compareValues(first, second, "part", PART_SIMILAR),
  } : null;
  return {
    status: unitsComparable ? "compared" : "units-not-comparable",
    firstCaseId,
    secondCaseId,
    first,
    second,
    unitsComparable,
    rules: {
      footprintSimilarWithin: FOOTPRINT_SIMILAR,
      activitySimilarWithin: ACTIVITY_SIMILAR,
      partSimilarWithin: PART_SIMILAR,
      humanSimilarWithin: null,
      machineSimilarWithin: null,
      largeActivityAtLeast: LARGE_ACTIVITY_RATIO,
      ruleText: SPATIAL_RULE_TEXT,
    },
    comparisons,
    compareUrl: `/spatial/compare.html?first=${encodeURIComponent(firstCaseId)}&second=${encodeURIComponent(secondCaseId)}`,
    message: unitsComparable ? null : "The two cases do not use the same area unit, so their values are not divided into a ratio.",
    sources: paths,
  };
}

export function measurementPaths(options = {}) {
  const siteRoot = options.siteRoot ?? SITE_ROOT;
  return {
    measurementPage: options.measurementPage ?? path.join(siteRoot, "index.html"),
    calibrationFile: options.calibrationFile ?? path.join(siteRoot, "spatial", "area-calibration.js"),
    modelMetrics: options.modelMetrics ?? path.join(siteRoot, "spatial", "case-model-metrics.json"),
  };
}

function loadSpatialData(paths) {
  const html = readText(paths.measurementPage, "spatial measurements");
  const match = html.match(/<script type="application\/json" id="ma-data">([\s\S]*?)<\/script>/);
  if (!match) {
    throw new Error(`Could not find #ma-data in ${paths.measurementPage}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(match[1]);
  } catch (error) {
    throw new Error(`Could not parse spatial measurements in ${paths.measurementPage}: ${error.message}`);
  }
  if (!Array.isArray(parsed?.rows)) {
    throw new Error(`Could not find measurement rows in ${paths.measurementPage}`);
  }
  const calibrationText = readText(paths.calibrationFile, "area calibration");
  let calibration;
  try {
    calibration = new Function(`${calibrationText}; return areaCalibration;`)();
  } catch (error) {
    throw new Error(`Could not read area calibration in ${paths.calibrationFile}: ${error.message}`);
  }
  const metricsText = readText(paths.modelMetrics, "model metrics");
  let metricsJson;
  try {
    metricsJson = JSON.parse(metricsText);
  } catch (error) {
    throw new Error(`Could not parse model metrics in ${paths.modelMetrics}: ${error.message}`);
  }
  return {
    rows: new Map(parsed.rows.map((row) => [row.case, { ...row, calibration: calibration?.[row.case] ?? null }])),
    metrics: new Map(Object.entries(metricsJson)),
  };
}

function readText(filePath, label) {
  try {
    return readFileSync(filePath, "utf8");
  } catch (error) {
    throw new Error(`Could not read ${label} at ${filePath}: ${error.message}`);
  }
}

function presentCase(caseId, row, metrics, metricsPath) {
  const footprint = measure(row, "object_area_m2");
  return {
    caseId,
    mode: row.mode,
    unit: footprint.unit,
    approximate: footprint.approximate,
    calibrationLabel: footprint.calibrationLabel,
    footprint,
    activity: measure(row, "activity_area_m2"),
    human: measure(row, "human_area_m2"),
    machine: measure(row, "machine_area_m2"),
    part: measure(row, "part_area_m2"),
    members: presentMembers(metrics, metricsPath),
  };
}

function measure(row, field) {
  const raw = Number(row[field]);
  const calibration = row.unit === "mm_to_m" ? null : row.calibration;
  const metres = Boolean(calibration) || row.unit === "mm_to_m";
  const scale = calibration ? calibration.referenceMetres / calibration.bounds[calibration.axis] : 1;
  const value = raw * scale ** 2;
  const unit = metres ? "m²" : "model units²";
  const display = calibration ? `≈${value.toFixed(calibration.digits)}` : value.toFixed(3);
  return {
    field,
    value,
    display,
    unit,
    approximate: Boolean(calibration),
    calibrationLabel: calibration?.label ?? null,
    recordedZero: value === 0,
  };
}

function presentMembers(metrics, metricsPath) {
  if (!metrics || !Number.isFinite(metrics.members)) {
    return {
      status: "not-recorded",
      count: null,
      scope: metrics?.scope ?? null,
      file: metrics?.file ?? null,
      source: metricsPath,
    };
  }
  return {
    status: "recorded",
    count: metrics.members,
    unit: "pcs",
    scope: metrics.scope ?? null,
    file: metrics.file ?? null,
    source: metricsPath,
  };
}

function compareValues(first, second, key, threshold, options = {}) {
  const left = first[key];
  const right = second[key];
  const recordedZero = left.recordedZero || right.recordedZero;
  const largerValue = Math.max(left.value, right.value);
  const smallerValue = Math.min(left.value, right.value);
  const gapOfLarger = !recordedZero && largerValue > 0 ? Math.abs(left.value - right.value) / largerValue : null;
  const ratio = !recordedZero && smallerValue > 0 ? largerValue / smallerValue : null;
  return {
    metric: key,
    first: left.display,
    second: right.display,
    unit: left.unit,
    largerCaseId: left.value === right.value ? null : (left.value > right.value ? first.caseId : second.caseId),
    absoluteDifference: round3(Math.abs(left.value - right.value)),
    recordedZero,
    gapOfLarger: gapOfLarger == null ? null : round3(gapOfLarger),
    gapPercent: gapOfLarger == null ? null : Math.round(gapOfLarger * 1000) / 10,
    ratio: ratio == null ? null : round3(ratio),
    similar: gapOfLarger == null || threshold == null ? null : gapOfLarger <= threshold,
    threshold,
    largeDifference: options.largeDifference && ratio != null ? ratio >= LARGE_ACTIVITY_RATIO : null,
  };
}

function round3(value) {
  return Math.round(value * 1000) / 1000;
}

function normalizeCaseId(value, name) {
  if (typeof value !== "string" || !/^V\d{2}$/i.test(value.trim())) {
    throw new Error(`${name} must be a case id such as V01.`);
  }
  return value.trim().toUpperCase();
}
