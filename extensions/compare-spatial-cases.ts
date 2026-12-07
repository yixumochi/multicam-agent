import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { compareSpatialCases } from "../spatial-compare-query.mjs";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "compare_spatial_cases",
    label: "Compare spatial cases",
    description: "Read finished footprint, assembly activity, and recorded role coverage for two MultiCam cases. A read error is not an area of 0.",
    promptSnippet: "Compare footprint, activity, and role coverage for two case ids",
    promptGuidelines: [
      "Call compare_spatial_cases only when the visitor asks to compare finished footprint, total activity, part coverage, human coverage, or machine coverage, or continues that comparison. Do not call it for a greeting.",
      "Pass the two case ids the visitor is comparing. Use the numbers, units, and compareUrl in the tool result.",
      "Footprints are similar within 20% of the larger value. Total activity and part coverage are similar within 15%. The 1.5-times large-difference label applies only to total activity.",
      "Human coverage and machine coverage have no similarity threshold and no large-difference label. When threshold or similar is null, do not call them similar or not similar.",
      "A recorded 0 is an area of 0 in that table. Say so, do not infer that the role was absent, and do not state a ratio.",
      "status unsupported, missing, duplicate, or units-not-comparable is the result. Do not replace a read error or a missing record with 0.",
    ],
    parameters: Type.Object({
      firstCaseId: Type.String({ description: "First case id, such as V01." }),
      secondCaseId: Type.String({ description: "Second case id, such as V24." }),
    }),
    async execute(_toolCallId, params) {
      try {
        const result = compareSpatialCases(params);
        return {
          content: [{ type: "text", text: formatComparison(result) }],
          details: result,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          content: [{ type: "text", text: message }],
          details: { status: "read-error", message },
          isError: true,
        };
      }
    },
  });
}

function formatComparison(result) {
  const lines = [
    `status: ${result.status}`,
    `firstCaseId: ${result.firstCaseId}`,
    `secondCaseId: ${result.secondCaseId}`,
  ];
  if (result.message) lines.push(`message: ${result.message}`);
  if (result.status === "compared" || result.status === "units-not-comparable") {
    lines.push(formatSide(result.first));
    lines.push(formatSide(result.second));
    if (result.comparisons) {
      for (const item of Object.values(result.comparisons)) {
        lines.push(`${item.metric}: ${item.first} vs ${item.second} ${item.unit}; larger ${item.largerCaseId ?? "tie"}; absoluteDifference ${item.absoluteDifference}; recordedZero ${item.recordedZero}; gap ${item.gapPercent}% of larger; ratio ${item.ratio}; similar ${item.similar}; threshold ${item.threshold}; largeDifference ${item.largeDifference}`);
      }
    }
    lines.push(`rules: ${result.rules.ruleText}`);
    lines.push(`compareUrl: ${result.compareUrl}`);
  }
  lines.push(`measurementPage: ${result.sources.measurementPage}`);
  lines.push(`calibrationFile: ${result.sources.calibrationFile}`);
  lines.push(`modelMetrics: ${result.sources.modelMetrics}`);
  return lines.join("\n");
}

function formatSide(side) {
  const members = side.members.status === "recorded"
    ? `${side.members.count} ${side.members.unit}; scope: ${side.members.scope}`
    : "not recorded";
  return [
    `${side.caseId} footprint ${side.footprint.display} ${side.footprint.unit}`,
    `activity ${side.activity.display} ${side.activity.unit}`,
    `human ${side.human.display}`,
    `machine ${side.machine.display}`,
    `part ${side.part.display}`,
    `modeled members ${members}`,
  ].join("; ");
}
