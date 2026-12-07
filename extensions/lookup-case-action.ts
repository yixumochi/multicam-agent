import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { lookupCaseAction } from "./lookup-case-action-query.mjs";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "lookup_case_action",
    label: "Look up a case action",
    description: "Look up MultiCam events, source times, and observation boards for one case and one stored action name.",
    promptSnippet: "Look up events and boards for a case id and an action name",
    promptGuidelines: [
      "Use lookup_case_action when the user asks which intervals, events, or boards record an action in a case, or what the open observation board records.",
      "Pass caseId and the stored actionName exactly. When a board is open, also pass that boardId and eventId. annotationCount 0 is a real zero, not a missing catalog.",
      "applicableDescription is evidence only for the located source interval. none means the case note does not cover that interval; do not reuse a description from another time.",
      "A same-event board is that annotation. A same-interval-other-action board is a different action in the same source interval; say that relationship instead of treating it as another copy of the requested action.",
    ],
    parameters: Type.Object({
      caseId: Type.String({ description: "Case id such as V29." }),
      actionName: Type.String({ description: "Stored action name, such as Hold member." }),
      boardId: Type.Optional(Type.String({ description: "Observation board id when the visitor is looking at one board." })),
      eventId: Type.Optional(Type.String({ description: "Event id of that board." })),
    }),
    async execute(_toolCallId, params) {
      const result = lookupCaseAction(params);
      return {
        content: [{ type: "text", text: formatLookup(result) }],
        details: result,
      };
    },
  });
}

function formatLookup(result) {
  const lines = [
    `caseId: ${result.caseId}`,
    `actionName: ${result.actionName}`,
    `installationGroup: ${result.installationGroup || ""}`,
    `sourceCaseMode: ${result.sourceCaseMode || ""}`,
    `caseHref: ${result.caseHref || ""}`,
    "installationGroup and sourceCaseMode are case labels. Neither label names the operator in an interval.",
    `annotationCount: ${result.annotationCount}`,
    `distinctIntervalCount: ${result.distinctIntervalCount}`,
  ];
  for (const event of result.events) {
    lines.push(`event ${event.id}: ${event.start}–${event.end} ${event.video} ${event.region}`);
  }
  for (const board of result.boards) {
    lines.push(`board ${board.boardId} ${board.relation}: ${board.title} ${board.start}–${board.end} #${board.caseId}/${board.boardId} ${board.url}`);
  }
  if (result.located) {
    lines.push(`locatedBoard: ${result.located.boardId ?? ""}`);
    lines.push(`locatedEvent: ${result.located.eventId ?? ""}`);
    lines.push(`locatedSource: ${result.located.source ?? ""}`);
    lines.push(`locatedStart: ${result.located.start ?? ""}`);
    lines.push(`locatedEnd: ${result.located.end ?? ""}`);
    lines.push(`sourceAgreed: ${result.located.sourceAgreed ?? ""}`);
    lines.push(`timesAgreed: ${result.located.timesAgreed ?? ""}`);
  }
  if (result.descriptionStatus) {
    lines.push(`descriptionStatus: ${result.descriptionStatus}`);
    lines.push(`applicableDescription: ${result.applicableDescription ?? "none"}`);
    if (result.descriptionNote) lines.push(result.descriptionNote);
  }
  lines.push(`source: ${result.source}`);
  return lines.join("\n");
}
