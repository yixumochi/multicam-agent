import { defineTool } from "@earendil-works/pi-coding-agent";
import { Type } from "./node_modules/@earendil-works/pi-coding-agent/node_modules/typebox/build/index.mjs";
import { ACTION_PAIR_DATA_PATH, countActionNamePairs, loadActionPairRows } from "./action-pair-query.mjs";

export function createCountActionNamePairsTool(options = {}) {
  const dataPath = options.dataPath ?? ACTION_PAIR_DATA_PATH;
  return defineTool({
    name: "count_action_name_pairs",
    label: "Count action-name pairs",
    description: [
      "Count MultiCam action-name pairs from the Action Pair Summary data.",
      "Use the stored shared flag. Do not infer a shared case by comparing only the two drawing cases.",
      "drawingCase: a case id such as V28, or all when the visitor asks for the whole site.",
      "pairScope: cross means the two action names share no case; same means they share at least one case; all skips that filter.",
      "minScore: inclusive lower bound on row.score. 70% is 0.70 and 80% is 0.80.",
      "Pass all three arguments on every call. A follow-up changes only the condition the visitor changed.",
      "Return the tool count. A count of 0 is a real zero, not a missing file.",
    ].join(" "),
    parameters: Type.Object({
      drawingCase: Type.String({ description: "Case id such as V28, or all for the whole site." }),
      pairScope: Type.Union([
        Type.Literal("cross"),
        Type.Literal("same"),
        Type.Literal("all"),
      ], { description: "cross: no shared case. same: at least one shared case. all: every pair." }),
      minScore: Type.Number({ description: "Inclusive minimum name similarity from 0 to 1. 70% is 0.70." }),
    }),
    execute: async (_toolCallId, params) => {
      const rows = loadActionPairRows(dataPath);
      const counted = countActionNamePairs(rows, params);
      const payload = {
        count: counted.count,
        drawingCase: counted.drawingCase,
        pairScope: counted.pairScope,
        minScore: counted.minScore,
        source: dataPath,
        recordCount: rows.length,
      };
      return {
        content: [{ type: "text", text: formatCount(payload) }],
        details: payload,
      };
    },
  });
}

function formatCount(payload) {
  return [
    `count: ${payload.count}`,
    `drawingCase: ${payload.drawingCase}`,
    `pairScope: ${payload.pairScope}`,
    `minScore: ${payload.minScore}`,
    `recordCount: ${payload.recordCount}`,
    `source: ${payload.source}`,
  ].join("\n");
}
