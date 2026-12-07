import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { getActionPairTurning } from "../action-pair-turning.mjs";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "get_action_pair_turning",
    label: "Get action pair turning",
    description: "Read one MultiCam action-name pair: name cosine, signed turns, stage changes, and the angle gap.",
    promptSnippet: "Read one action pair's name score and turning detail",
    promptGuidelines: [
      "Call get_action_pair_turning only when the visitor asks about one selected pair's names or turning, or continues that question. Do not call it for a greeting or a pair count.",
      "Pass the page pairId. Use the tool's cases, names, score, signed angles, largest stage, gapDegrees, and evidenceUrl.",
      "score is wording similarity, not the probability that the actions are the same. Angles are image-plane member-axis changes, not a measured 3D rotation.",
      "gapDegrees is abs(abs(netA) - abs(netB)). It is not the same thing as one side's stage change, even when the numbers match.",
      "A missing net is not 0°. A recorded 0° is a real zero. status missing means there is no such pair. A read error is not 0°.",
      "Cite a camera cut only when this pair's caseNote says so.",
    ],
    parameters: Type.Object({
      pairId: Type.String({ description: "Action pair id, such as 90:171." }),
    }),
    async execute(_toolCallId, params) {
      try {
        const result = getActionPairTurning(params.pairId);
        return {
          content: [{ type: "text", text: formatPair(result) }],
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

function formatPair(result) {
  const lines = [`status: ${result.status}`, `pairId: ${result.pairId}`];
  if (result.message) lines.push(`message: ${result.message}`);
  if (result.status === "compared" || result.status === "partial") {
    lines.push(`score: ${result.score}`);
    lines.push(`shared: ${result.shared}`);
    for (const side of result.sides) {
      lines.push([
        `${side.caseId} ${side.actionName}`,
        `net ${side.net}`,
        `recordedZero ${side.recordedZero}`,
        `missingNet ${side.missingNet}`,
        `startToMiddle ${side.startToMiddle}`,
        `middleToEnd ${side.middleToEnd}`,
        `largestStage ${side.largestStage}`,
        `largestStageChange ${side.largestStageChange}`,
      ].join("; "));
    }
    lines.push(`gapDegrees: ${result.gapDegrees}`);
    lines.push(`gapMeaning: ${result.gapMeaning}`);
    lines.push(`caseNote: ${result.caseNote ?? "none"}`);
    lines.push(`evidenceUrl: ${result.evidenceUrl}`);
  }
  return lines.join("\n");
}
