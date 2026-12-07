import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { findDesignReferences, READ_FAILED } from "../design-reference-query.mjs";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "find_design_references",
    label: "Find design references",
    description: "Search the whole MultiCam library for records related to a visitor's own description of a member, a connection, or an installation problem.",
    promptSnippet: "Find recorded assembly examples for a design idea",
    promptGuidelines: [
      "Call find_design_references when the visitor describes something they want to make or a problem during installation. A description is enough; do not wait for them to say 'search'. Do not call it for a greeting or for merely opening the page.",
      "Pass the visitor's sentence unchanged as query. Split it into conditions that can be judged separately. Use a concise English label for each condition, preserving the visitor's intent. Each aspect's words may name only that condition. When the visitor describes machining, cutting, or working an end, that aspect uses a machining verb such as machine, mill, or cut, plus end. Whether two pieces meet, the original appearance, the desired shape, and any tightness or measurement are separate aspects and do not reuse those machining words. Name a tool or fastener as its own word, such as clamp or nail. Do not also emit pull, open, or draw as its own word when it was only part of closing or of a gap. Do not send a preset action category.",
      "Write the references in the order returned. Repeat each judgment line unchanged in the paragraph and on the card. A search miss is not a denial. Do not mention omitted records. Two overlapping words only make a candidate. timber together with joint does not show whether the action closes or releases. Show a partial match, and say which condition still has no sentence in the record.",
      "An action title supports that this action was recorded. It does not supply a count, a direction, a spacing, a member section, or a procedure. A thumbnail is a link, not a reading of the picture. same-interval-other-action is another action in that time span, not an order.",
      "If the visitor asks for a section or a measurement and the result has no such value, the assembly record is not that section or measurement. Say what is missing. If the reference search fails, report the read error. For an empty search, use the gap conclusion from the tool.",
    ],
    parameters: Type.Object({
      query: Type.String({ description: "The visitor's design sentence, unchanged." }),
      aspects: Type.Optional(Type.Array(Type.Object({
        label: Type.String({ description: "One concise English condition that preserves the visitor's meaning." }),
        words: Type.Array(Type.String({ description: "English expressions that could appear in a record for this condition." })),
      }))),
      terms: Type.Optional(Type.Array(Type.String({ description: "English search expressions when the conditions were not split into aspects." }))),
      role: Type.Optional(Type.String({ description: "human when the visitor asks for a human-made example, otherwise any." })),
      caseId: Type.Optional(Type.String({ description: "A case id such as V11, only when the visitor limits the search." })),
    }),
    async execute(_toolCallId, params) {
      try {
        const result = findDesignReferences(params);
        return {
          content: [{ type: "text", text: formatReferences(result) }],
          details: result,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          content: [{ type: "text", text: `${READ_FAILED} ${message}` }],
          details: { status: "read-error", message: `${READ_FAILED} ${message}` },
          isError: true,
        };
      }
    },
  });
}

function formatReferences(result) {
  const lines = [
    `status: ${result.status}`,
    `role: ${result.role}`,
    "Write the references below in this order. The paragraph is the conclusion, once. The card is the action name and the link. A result applies only to the member in that same action name. Do not mention omitted records.",
  ];
  if (result.conclusion) lines.push(`conclusion: ${result.conclusion}`);
  if (result.query) lines.push(`query: ${result.query}`);
  if (result.caseId) lines.push(`caseId: ${result.caseId}`);
  for (const aspect of result.aspects || []) lines.push(`aspect: ${aspect.label} = ${aspect.words.join(", ")}`);
  for (const label of result.unmatched || []) lines.push(`unmatched: ${label}`);
  for (const gap of result.gaps || []) lines.push(`gap: ${gap}`);
  for (const reference of result.references || []) {
    lines.push(`reference: ${reference.caseId} ${reference.installationGroup}`);
    if (reference.evidence) lines.push(`evidence: ${reference.evidence}`);
    lines.push(`canBorrow: ${reference.canBorrow || reference.matchBasis}`);
    if (reference.doesNotSay) lines.push(`doesNotSay: ${reference.doesNotSay}`);
    if (reference.groupNote) lines.push(`groupNote: ${reference.groupNote}`);
    if (reference.titleLimit) lines.push(`titleLimit: ${reference.titleLimit}`);
    for (const item of reference.judgments || []) lines.push(`judgment: ${item.state} ${item.line}`);
    lines.push(`matchBasis: ${reference.matchBasis}`);
    for (const field of reference.sourceFields || []) {
      lines.push(`source: ${field.field} ${field.eventId || ""} ${field.boardId || ""} ${field.text}`);
    }
    for (const fact of reference.supportedFacts || []) lines.push(`fact: ${fact}`);
    for (const link of reference.links || []) {
      lines.push(`link: ${link.label} ${link.sourceType || ""} ${link.title || ""} ${link.relation || ""} ${link.url}`);
    }
  }
  return lines.join("\n");
}
