import http from "node:http";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } from "@earendil-works/pi-coding-agent";
import { configureHttpDispatcher } from "./node_modules/@earendil-works/pi-coding-agent/dist/core/http-dispatcher.js";
import { calculateContextTokens, estimateContextTokens } from "./node_modules/@earendil-works/pi-coding-agent/dist/core/compaction/compaction.js";
import { createCountActionNamePairsTool } from "./action-pair-tool.mjs";
import { classifySpatialTurn, metricCompletedThisTurn, resolveSpatialCases } from "./spatial-turn.mjs";
import { classifyActionTurningTurn, topicCompletedThisTurn } from "./action-turning-turn.mjs";
import { classifyDesignTurn, designCompletedThisTurn } from "./design-reference-turn.mjs";
import { classifyHomeTurn } from "./extensions/hold-home.mjs";
import { loadCatalog } from "./extensions/lookup-case-action-query.mjs";
import { APP_ROOT, SITE_ROOT, publicAssetUrl, publicSiteFiles } from "./app-paths.mjs";

configureHttpDispatcher();

const memoryEnabled = process.env.ENABLE_PI_MEMORY === "1";
const spatialMetricContinuation = process.env.SPATIAL_METRIC_CONTINUATION !== "0";
const compactionArm = process.env.COMPACTION_ARM || "";
const spatialSkillEnabled = process.env.ENABLE_SPATIAL_SKILL === "1";
const actionTurningSkillEnabled = process.env.ENABLE_ACTION_TURNING_SKILL === "1";
const designReferenceSkillEnabled = process.env.ENABLE_DESIGN_REFERENCE_SKILL === "1";
const countToolName = "count_action_name_pairs";
const memoryToolNames = ["memory_write", "memory_read", "memory_forget", "memory_restore", "scratchpad", "memory_search"];
const lookupToolName = "lookup_case_action";
const spatialToolName = "compare_spatial_cases";
const turningToolName = "get_action_pair_turning";
const designToolName = "find_design_references";
const spatialSkillName = "multicam-spatial-compare";
const actionTurningSkillName = "multicam-action-turning";
const designSkillName = "multicam-design-references";
const enabledToolNames = memoryEnabled
  ? [countToolName, lookupToolName, spatialToolName, turningToolName, designToolName, ...memoryToolNames]
  : [countToolName, lookupToolName, spatialToolName, turningToolName, designToolName];
const lookupExtension = path.join(APP_ROOT, "extensions", "lookup-case-action.ts");
const spatialExtension = path.join(APP_ROOT, "extensions", "compare-spatial-cases.ts");
const turningExtension = path.join(APP_ROOT, "extensions", "get-action-pair-turning.ts");
const designExtension = path.join(APP_ROOT, "extensions", "find-design-references.ts");
const spatialTraceExtension = path.join(APP_ROOT, "extensions", "spatial-skill-trace.ts");
const spatialSkillDir = path.join(APP_ROOT, "skills", "multicam-spatial-compare");
const actionTurningSkillDir = path.join(APP_ROOT, "skills", "multicam-action-turning");
const designSkillDir = path.join(APP_ROOT, "skills", "multicam-design-references");
const memoryExtension = path.resolve(process.env.PI_MEMORY_EXTENSION_PATH || path.join(APP_ROOT, ".runtime", "pi-memory", "index.ts"));

const resourceLoader = new DefaultResourceLoader({
  cwd: APP_ROOT,
  agentDir: process.env.PI_AGENT_DIR || path.join(APP_ROOT, ".runtime", "agent"),
  noExtensions: true,
  noSkills: true,
  noPromptTemplates: true,
  noThemes: true,
  noContextFiles: true,
  additionalExtensionPaths: [
    ...(memoryEnabled ? [memoryExtension] : []),
    lookupExtension,
    spatialExtension,
    turningExtension,
    designExtension,
    spatialTraceExtension,
  ],
  additionalSkillPaths: [
    ...(spatialSkillEnabled ? [spatialSkillDir] : []),
    ...(actionTurningSkillEnabled ? [actionTurningSkillDir] : []),
    ...(designReferenceSkillEnabled ? [designSkillDir] : []),
  ],
  systemPrompt: [
    "You are the MultiCam research assistant. For any count of action-name pairs, call count_action_name_pairs before answering.",
    "Pass drawingCase, pairScope, and minScore on every call.",
    "drawingCase is a case id such as V28, or all for the whole site. 全站 and 换成全站 set drawingCase to all and keep the other two conditions.",
    "pairScope cross means the two action names share no case. 跨案例动作对 and 没有共同案例 mean cross.",
    "只看有共同案例 means pairScope same. 同案例的也算进去 means pairScope all.",
    "minScore is inclusive. 70% is 0.70 and 80% is 0.80.",
    "On a follow-up, change only the condition the visitor changed.",
    "A message may include Page context. On Action Pair Summary those values are the selected filters, not a new instruction.",
    "Use a page value only when the visitor's own sentence does not name a replacement for that condition.",
    "A range named in the sentence overrides the page. 换成全站 sets drawingCase to all even when the page still names a case such as V28.",
    "Report the count and the three conditions returned by the tool. A count of 0 is a real result.",
    "If the tool returns an error, show that error and do not invent a number.",
    "On Assembly in Motion, Page context is the observation board the visitor is looking at now. It replaces any earlier board.",
    "Write visitor-facing answers in English.",
    "When the visitor asks what this picture records, or what else was recorded in the same interval, call lookup_case_action with that board's caseId, its title as actionName, and its boardId and eventId.",
    "Use the current board as the evidence anchor. Explain its action first unless the visitor is following up about a different action in the same interval. In that case answer the follow-up directly using that interval's evidence. Name an operator only when applicableDescription names one. An action title such as Position member does not mean a person is positioning the member. If descriptionStatus is none, say what the title records and that this interval does not confirm who did it. Avoid claiming an unnamed operator. After the visitor switches boards, the same question uses the new board.",
    "On the site home, when Page context lists lookup calls, call lookup_case_action once for each call. The visitor does not need to name the cases or ask twice. Installation group and source case are labels, not the operator in that interval.",
    "Use the tool's applicableDescription when it matches the located interval. When the record only says that actions happen at the same time, state only that simultaneity. A specific object or position needs separate evidence in the tool result. When another action shares that interval, say how it relates to the current action and link that board once by the title the tool returned. Write the link as [Board N Title](#Case/N). Keep the visitor on this page.",
    "Say another person, or give a count of people, only when the source explicitly distinguishes the operators. Two actions at the same time, or a note that mentions a hand and a person, are not that distinction. If the source does not say whether one person or more than one person does them, say the actions happen together and that the record cannot confirm whether they are the same person.",
    "If applicableDescription is none, say what the annotation title records and what cannot be confirmed. Do not move a description from another interval onto this board. A specific hand position, force, or how support is handed over needs that evidence in the tool result.",
    "Only list seconds, the case id, the source file, or the record id when the visitor explicitly asks which second, which case, which file, or which record. A question about what the picture records is an explanation of the action.",
    "Do not use count_action_name_pairs for an observation board, and do not use lookup_case_action to count action-name pairs.",
    "On Atlas of Assembly Space or Compare two cases, call compare_spatial_cases only when the visitor asks to compare finished footprint, total activity, part coverage, human coverage, or machine coverage, or continues that comparison after changing cases. A greeting is not a comparison and must not call the tool.",
    "Do not call compare_spatial_cases for an observation board or an action-pair count. A tool error, an unsupported case, or a missing record is not an area of 0. Human and machine coverage have no similarity threshold and no large-difference label. A recorded 0 is an area of 0, not a ratio and not evidence that the role was absent.",
    "When the visitor asks about one selected action pair's name similarity or turning, or continues that question, call get_action_pair_turning with the page pairId. Do not call it for a greeting or a pair count. A missing start-to-end angle is not 0°. The name cosine is wording similarity, not the probability the actions are the same. Angles are image-plane member-axis changes.",
    "On the design-reference assistant, call find_design_references when the visitor describes a member, a connection, or an installation problem, including a follow-up that adds a constraint. Do not call it for a greeting. Pass the sentence as query and English search words as aspects. Use only the tool's source text, links, and gaps. An unmatched condition stays unmatched. A missing section or dimension stays missing. Do not turn a name cosine into a design-similarity percentage.",
  ].join(" "),
});
await resourceLoader.reload();
const loadedSkills = resourceLoader.getSkills();
console.log(`loaded skills: ${loadedSkills.skills.map((skill) => skill.name).join(",") || "none"}`);
for (const diagnostic of loadedSkills.diagnostics) {
  console.log(`skill diagnostic: ${diagnostic.type} ${diagnostic.message}`);
}

const host = "127.0.0.1";
const port = Number(process.env.PORT || 8787);
const publishedAssets = publicSiteFiles(loadCatalog());
const siteTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

const modelRuntime = await ModelRuntime.create();
const model = modelRuntime.getModel("openai", "gpt-5.5");
if (!model) {
  console.error("openai/gpt-5.5 is not available in the local model catalog");
  process.exit(1);
}
const contextWindow = model.contextWindow || 272000;

function experimentSettingsManager() {
  if (!compactionArm) return undefined;
  if (compactionArm === "off") {
    return SettingsManager.inMemory({
      compaction: { enabled: false, reserveTokens: 16384, keepRecentTokens: 20000 },
    });
  }
  if (compactionArm === "test") {
    return SettingsManager.inMemory({
      compaction: { enabled: true, reserveTokens: contextWindow - 6000, keepRecentTokens: 400 },
    });
  }
  if (compactionArm === "test-low") {
    return SettingsManager.inMemory({
      compaction: { enabled: true, reserveTokens: contextWindow - 1500, keepRecentTokens: 400 },
    });
  }
  throw new Error(`Unknown COMPACTION_ARM ${compactionArm}`);
}

const conversations = new Map();
const activeSessions = new WeakSet();

function assistantText(session) {
  const messages = messagesAfterLastUser(session);
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role !== "assistant") continue;
    if (message.errorMessage) {
      throw new Error(message.errorMessage);
    }
    const text = message.content
      .filter((part) => part.type === "text" && part.text)
      .map((part) => part.text)
      .join("");
    if (text) return text;
  }
  throw new Error("The session finished without an assistant text reply");
}

async function createConversation() {
  const settingsManager = experimentSettingsManager();
  const { session } = await createAgentSession({
    cwd: APP_ROOT,
    model,
    modelRuntime,
    thinkingLevel: "off",
    tools: enabledToolNames,
    customTools: [createCountActionNamePairsTool()],
    resourceLoader,
    sessionManager: SessionManager.inMemory(),
    ...(settingsManager ? { settingsManager } : {}),
  });
  session.completedChatTurns = 0;
  session.experimentCompactions = [];
  session.subscribe((event) => {
    if (event.type === "compaction_start") {
      session.experimentCompactions.push({ type: "start", reason: event.reason });
    } else if (event.type === "compaction_end") {
      session.experimentCompactions.push({
        type: "end",
        reason: event.reason,
        aborted: event.aborted === true,
        willRetry: event.willRetry === true,
        errorMessage: event.errorMessage || "",
        tokensBefore: event.result?.tokensBefore ?? null,
        estimatedTokensAfter: event.result?.estimatedTokensAfter ?? null,
        summary: event.result?.summary || "",
        usage: event.result?.usage ?? null,
      });
    }
  });
  const conversationId = randomUUID();
  conversations.set(conversationId, session);
  const runtimeTools = session.agent?.state?.tools?.map((tool) => tool.name) ?? [];
  console.log(`enabled tools: ${runtimeTools.join(",") || enabledToolNames.join(",")}`);
  return { conversationId, session };
}

function toolTrace(session) {
  const messages = session.messages;
  let start = 0;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].role === "user") {
      start = index + 1;
      break;
    }
  }
  const calls = [];
  for (const message of messages.slice(start)) {
    if (message.role === "assistant") {
      for (const part of message.content || []) {
        if (part.type === "toolCall") {
          calls.push({ id: part.id, name: part.name, arguments: part.arguments });
        }
      }
    }
    if (message.role !== "toolResult") continue;
    const text = (message.content || [])
      .filter((part) => part.type === "text" && part.text)
      .map((part) => part.text)
      .join("");
    const result = {
      text,
      isError: message.isError === true,
      details: message.details ?? null,
    };
    const call = [...calls].reverse().find((item) => item.id === message.toolCallId && !item.result);
    if (call) call.result = result;
    else calls.push({ name: message.toolName, result });
  }
  return calls.map(({ id, ...call }) => call);
}

function messagesAfterLastUser(session) {
  const messages = session.messages || [];
  let start = 0;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].role === "user") {
      start = index + 1;
      break;
    }
  }
  return messages.slice(start);
}

function usageSinceLastUser(session) {
  const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, assistantMessages: 0, lastContextTokens: null };
  for (const message of messagesAfterLastUser(session)) {
    if (message.role !== "assistant" || !message.usage) continue;
    usage.assistantMessages += 1;
    usage.input += message.usage.input || 0;
    usage.output += message.usage.output || 0;
    usage.cacheRead += message.usage.cacheRead || 0;
    usage.cacheWrite += message.usage.cacheWrite || 0;
    const contextTokens = calculateContextTokens(message.usage);
    usage.totalTokens += contextTokens;
    usage.lastContextTokens = contextTokens;
  }
  return usage;
}

function contextSnapshot(session) {
  const messages = session.agent?.state?.messages || session.messages || [];
  let chars = 0;
  for (const message of messages) {
    if (typeof message.content === "string") chars += message.content.length;
    if (typeof message.summary === "string") chars += message.summary.length;
    if (Array.isArray(message.content)) {
      for (const part of message.content) {
        if (typeof part?.text === "string") chars += part.text.length;
      }
    }
  }
  let estimate = null;
  try {
    estimate = estimateContextTokens(messages);
  } catch {
    estimate = null;
  }
  return {
    messages: messages.length,
    chars,
    estimatedTokens: estimate?.tokens ?? null,
    usageTokens: estimate?.usageTokens ?? null,
  };
}

function readObservationPage(value) {
  const caseId = typeof value.caseId === "string" ? value.caseId.trim() : "";
  const boardId = typeof value.boardId === "string" ? value.boardId.trim() : "";
  const title = typeof value.title === "string" ? value.title.trim() : "";
  if (!/^V\d{2}$/.test(caseId)) return { error: "page.caseId must be a case id such as V29" };
  if (!boardId) return { error: "page.boardId is required" };
  if (!title) return { error: "page.title is required" };
  const start = value.start == null ? "" : String(value.start);
  const end = value.end == null ? "" : String(value.end);
  if (!start || !end) return { error: "page.start and page.end are required" };
  return {
    page: {
      kind: "observation",
      caseId,
      boardId,
      title,
      start,
      end,
      source: typeof value.source === "string" ? value.source : "",
      sourceStart: value.sourceStart ?? null,
      sourceEnd: value.sourceEnd ?? null,
      eventId: typeof value.eventId === "string" ? value.eventId : "",
    },
  };
}

function observationPageKey(page) {
  return JSON.stringify([page.caseId, page.boardId, page.eventId]);
}

function optionalCaseId(value, name) {
  if (value == null || value === "") return "";
  if (typeof value !== "string" || !/^V\d{2}$/i.test(value.trim())) {
    return { error: `${name} must be a case id such as V01` };
  }
  return value.trim().toUpperCase();
}

function readSpatialPage(value) {
  if (value.surface !== "atlas" && value.surface !== "compare") {
    return { error: "page.surface must be atlas or compare" };
  }
  const first = optionalCaseId(value.first, "page.first");
  const second = optionalCaseId(value.second, "page.second");
  if (typeof first === "object") return first;
  if (typeof second === "object") return second;
  return { page: { kind: "spatial", surface: value.surface, first, second } };
}

function readDesignPage(value) {
  if (value.surface !== "assistant") return { error: "page.surface must be assistant" };
  const caseId = value.caseId == null || value.caseId === "" ? "" : value.caseId;
  if (caseId !== "" && (typeof caseId !== "string" || !/^V\d{2}$/i.test(caseId))) {
    return { error: "page.caseId must be a case id such as V11" };
  }
  return { page: { kind: "design", surface: "assistant", caseId: caseId === "" ? "" : caseId.toUpperCase() } };
}

function readPage(value) {
  if (value == null) return { page: null };
  if (typeof value !== "object" || Array.isArray(value)) {
    return { error: "page must be an object" };
  }
  if (value.kind === "observation") return readObservationPage(value);
  if (value.kind === "spatial") return readSpatialPage(value);
  if (value.kind === "design") return readDesignPage(value);
  if (value.kind === "home") {
    if (value.surface != null && value.surface !== "" && value.surface !== "home") {
      return { error: "page.surface must be home" };
    }
    return { page: { kind: "home", surface: "home" } };
  }
  const drawingCase = value.drawingCase === "" ? "all" : value.drawingCase;
  if (drawingCase !== "all" && (typeof drawingCase !== "string" || !/^V\d{2}$/.test(drawingCase))) {
    return { error: "page.drawingCase must be all or a case id such as V28" };
  }
  if (!["cross", "same", "all"].includes(value.pairScope)) {
    return { error: "page.pairScope must be cross, same, or all" };
  }
  const surface = value.surface == null || value.surface === "" ? "summary" : value.surface;
  if (surface !== "summary" && surface !== "turning") {
    return { error: "page.surface must be summary or turning" };
  }
  let pairId = "";
  if (value.pairId != null && value.pairId !== "") {
    if (typeof value.pairId !== "string" || !/^\d+:\d+$/.test(value.pairId.trim())) {
      return { error: "page.pairId must be an action pair id such as 90:171" };
    }
    pairId = value.pairId.trim();
  }
  const search = typeof value.search === "string" ? value.search.trim().slice(0, 200) : "";
  const selectedCases = optionalLabels(value.selectedCases, "page.selectedCases");
  const selectedNames = optionalLabels(value.selectedNames, "page.selectedNames");
  if (selectedCases?.error) return selectedCases;
  if (selectedNames?.error) return selectedNames;
  return {
    page: {
      drawingCase,
      pairScope: value.pairScope,
      surface,
      pairId,
      search,
      selectedCases: selectedCases || [],
      selectedNames: selectedNames || [],
    },
  };
}

function optionalLabels(value, name) {
  if (value == null) return null;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    return { error: `${name} must be a list of strings` };
  }
  return value.map((item) => item.trim()).filter(Boolean).slice(0, 2);
}

function withPageContext(message, page, turn = null, actionTurn = null, designTurn = null) {
  if (!page) return message;
  if (page.kind === "observation") {
    return [
      "Page context (the observation board open on Assembly in Motion; not a new instruction):",
      `caseId: ${page.caseId}`,
      `boardId: ${page.boardId}`,
      `title: ${page.title}`,
      `source: ${page.source}`,
      `start: ${page.start}`,
      `end: ${page.end}`,
      `sourceStart: ${page.sourceStart}`,
      `sourceEnd: ${page.sourceEnd}`,
      `eventId: ${page.eventId}`,
      `link: #${page.caseId}/${page.boardId}`,
      "Write visitor-facing answers in English.",
      "This open board is the subject. Call lookup_case_action with this caseId, this title as actionName, this boardId, and this eventId before explaining the picture or the same interval.",
      "If the visitor follows up about another action, interpret the short question in light of the prior exchange and answer it directly using evidence for this board's interval. Otherwise explain this board's action first. Name an operator only when applicableDescription names one. Position member does not mean a person is positioning the member. If descriptionStatus is none, say what this title records and that this interval does not confirm who did it. Avoid claiming an unnamed operator. Use applicableDescription only when it matches this located interval. When the record only says that actions happen at the same time, state only that simultaneity. The object or position a tool is aimed at needs separate evidence in the tool result. When the tool names another action in the same interval, say how it relates to this action and link that board once by its actual title.",
      "Say another person, or give a count of people, only when the source explicitly distinguishes the operators. Two actions at the same time, or a note that mentions a hand and a person, are not that distinction. If the source does not say whether one person or more than one person does them, say the actions happen together and that the record cannot confirm whether they are the same person.",
      "If applicableDescription is none, say what this title records and what the note does not confirm. Do not reuse a description from another time. Hand position, force, and support handover need evidence in the tool result.",
      "Only list seconds, the case, the file, or the record id when the question explicitly asks for them. A question about what the picture records is an explanation of the action.",
      "Write one link as [Board N Title](#Case/N). Use the board id and title from the tool. Do not send the visitor to another website.",
      "This Page context is the board the visitor is looking at now. It replaces any earlier board.",
      "",
      message,
    ].join("\n");
  }
  if (page.kind === "spatial") {
    const pair = turn?.pair || resolveSpatialCases(page, message);
    const lines = [
      "Application context for Atlas of Assembly Space or Compare two cases. These selections are supplied by the website.",
      `surface: ${page.surface}`,
      `selectedFirst: ${page.first || "none"}`,
      `selectedSecond: ${page.second || "none"}`,
      `compareFirst: ${pair.first || "none"}`,
      `compareSecond: ${pair.second || "none"}`,
      `caseSource: ${pair.source}`,
      "Write visitor-facing answers in English.",
    ];
    if (turn?.callTool) {
      lines.push(`metric: ${turn.metric}`);
      if (turn.kind === "follow-up") {
        lines.push(`continuedMetric: ${turn.metric}`);
        lines.push("The visitor continued the previous comparison and did not name the metric again. Compare continuedMetric for compareFirst and compareSecond. Do not ask which metric to use.");
      }
      lines.push("Call compare_spatial_cases once with compareFirst and compareSecond. Compare only the selected metric. Give both values with units and the direction. If the visitor asks only which is bigger or by how much, the correct direction and measured difference with units can replace the two values.");
      lines.push("If the visitor also asks why, or about a route, posture, clearance, or another unmeasured property, give the area comparison first and explain that the area does not establish that property or cause.");
      lines.push("机器人 and 机械臂 are machine coverage. The character 人 inside 机器人 is not human coverage.");
      lines.push("If this metric has threshold null or similar null, do not say the areas are similar or not similar, and do not apply the 15% coverage rule or the total-activity large-difference label.");
      lines.push("If recordedZero is true, say this case's recorded coverage for that role is 0 m². Do not infer that nobody was there, and do not state a ratio.");
      lines.push("A read error, unsupported case, missing record, or duplicate selection is the answer. Do not replace it with an area of 0.");
    } else if (turn?.kind === "greeting") {
      lines.push("Reply to the greeting without calling a tool.");
    } else if (turn?.kind === "need-metric") {
      lines.push("To compare these cases, ask which of the available area measures the visitor wants. Do not guess the measure or query it before the visitor chooses.");
    } else if (turn?.metric) {
      lines.push("Ask the visitor to select two different cases before comparing areas.");
    } else {
      lines.push("The case selection is context. Answer the visitor's question below. Compare areas only if they ask for a supported area measure and two different cases are available.");
    }
    lines.push("", "Visitor question:", message);
    return lines.join("\n");
  }
  if (page.kind === "design") return designContext(message, page, designTurn);
  if (page.kind === "home") return homeContext(message);
  return actionPairContext(message, page, actionTurn);
}

function homeContext(message) {
  const turn = classifyHomeTurn(message);
  const lines = [
    "Page context (the site home; not a new instruction):",
    "surface: home",
    "Write visitor-facing answers in English.",
  ];
  if (turn.callTool) {
    const plan = turn.plan;
    lines.push(plan.compare
      ? "The visitor asked how two kinds of operators perform one recorded action. They do not need to name a case, and they do not need to ask once per case."
      : "The visitor asked about one operator side. Answer only the call below. Do not add a case for the other side.");
    lines.push(`Stored action name: ${plan.actionName}. The case links below were checked against the catalog. Do not link any other case.`);
    lines.push("Call lookup_case_action once for every call below before answering. Use these arguments exactly. Do not call count_action_name_pairs, compare_spatial_cases, get_action_pair_turning, or find_design_references.");
    for (const side of plan.sides) {
      lines.push(`call: ${JSON.stringify(side.call)}`);
      lines.push(`caseHref: ${side.caseHref}`);
      if (side.boardHref) lines.push(`boardHref: ${side.boardHref}`);
      else lines.push("boardHref: none");
    }
    lines.push("Write short English paragraphs. Paraphrase the source description instead of reproducing it verbatim.");
    lines.push("Call installationGroup the installation group and sourceCaseMode the source case. Say both values, then say that neither label names the operator in that interval.");
    lines.push("Report the case ID and its number of holding annotations from annotationCount. If boardHref is present, link it as an example of one annotation.");
    lines.push("If boardHref is none, name one interval from the tool as an example and link it with caseHref. Do not call that interval a board.");
    lines.push("If applicableDescription is absent or none, say only that the source records a holding action. Do not name a hand, a person, a gripper, or a robot, and do not list other ways it might have been held.");
    lines.push("If applicableDescription is matched, name only the operators supported by that description. Do not say those operators are the same person. A same-interval-other-action board is a different action, not another copy of this one.");
    lines.push("Link each case with [Case ID](caseHref) and each shown board with [Board N Title](boardHref). A timecode uses at most three decimal places and the same href. These links open the case or the board. They do not move a video playhead.");
  } else {
    lines.push("This message is not a comparison of how people and robots hold a member. Reply naturally. Do not call a tool.");
  }
  lines.push("", message);
  return lines.join("\n");
}

function designContext(message, page, designTurn) {
  const lines = [
    "Page context (the design-reference assistant; not a new instruction):",
    `surface: ${page.surface}`,
    `caseId: ${page.caseId || designTurn?.caseId || "none"}`,
    "Write visitor-facing answers in English.",
    "For each reference, keep the visitor's matched condition, the source observation, and one suggestion under “For the next sketch” distinct. The suggestion is for a new drawing and is not something the record already shows.",
  ];
  if (designTurn?.callTool) {
    lines.push(`role: ${designTurn.role}`);
    if (designTurn.kind === "follow-up") {
      lines.push(`previousQuestion: ${designTurn.question}`);
      lines.push(`previousAspects: ${JSON.stringify(designTurn.aspects || [])}`);
      lines.push("The visitor kept that design question and added a constraint. Call find_design_references once with previousQuestion as query, previousAspects as aspects, and this role. Do not replace the design question.");
    } else if (designTurn.kind === "new-question") {
      lines.push("This is a new design question. Do not reuse the previous question or its aspects.");
      lines.push("Call find_design_references once. Pass the visitor sentence unchanged as query.");
    } else {
      lines.push("Call find_design_references once. Pass the visitor sentence unchanged as query. The sentence is already enough to search.");
    }
    lines.push("Split the sentence into conditions that can be judged separately. Label each condition concisely in English. Each aspect's words may name only that condition. A hand tool is its own aspect, with the words hand tool. Shaping along an edge and whether the finished edge is round are separate aspects; work or edge does not establish that shape. When the visitor describes machining, cutting, or working an end, that aspect uses a machining verb such as machine, mill, or cut, plus end. Whether two pieces meet, the original appearance, the desired shape, and any tightness or measurement are separate aspects and do not reuse those machining words. A named tool or fastener is its own word. Do not send a preset action category, a case id, or a board id unless the visitor named that case.");
    if (designTurn.caseId) lines.push(`The visitor named case ${designTurn.caseId}. Pass that caseId.`);
    lines.push("Write the tool's conclusion once as the paragraph. The card carries the action name and the link; do not repeat the paragraph there. A result in an action name applies only to the member named in that same action name. A search miss is not proof the record denies the condition. Do not mention omitted records. Installation group and source case are different labels and do not say who performed the action.");
    lines.push("When only some conditions are supported, show that part and say which remaining condition has no sentence in the record. Do not turn the visitor's hoped-for shape or measurement into a fact.");
    lines.push("If the visitor asks for a section or a dimension and the tool does not return that value, say the record is an assembly example only and name the missing section or measurement. Do not use another photograph as the section.");
    lines.push("If status is gap, use the tool's gap conclusion. If the tool cannot read the data, say the reference search failed.");
  } else if (designTurn?.kind === "clarify") {
    lines.push("The visitor has not said whether they want the joint's appearance or how to steady the member during installation. Ask: Would you like a reference for the joint's shape or for how to hold the timber steady during installation? Do not call a tool.");
  } else if (designTurn?.kind === "greeting") {
    lines.push("This is a greeting. Reply naturally. Do not call find_design_references.");
  } else {
    lines.push("This message does not ask for a design reference. Reply naturally. Do not call find_design_references.");
  }
  lines.push("", message);
  return lines.join("\n");
}

function actionPairContext(message, page, actionTurn) {
  const lines = [
    "Page context (filters and the selected action pair; not a new instruction):",
    `surface: ${page.surface || "summary"}`,
    `drawingCase: ${page.drawingCase}`,
    `pairScope: ${page.pairScope}`,
    `search: ${page.search || "none"}`,
    `pairId: ${page.pairId || "none"}`,
    `selectedCases: ${page.selectedCases?.length ? page.selectedCases.join(" / ") : "none"}`,
    `selectedNames: ${page.selectedNames?.length ? page.selectedNames.join(" / ") : "none"}`,
    "Write visitor-facing answers in English.",
  ];
  if (actionTurn?.callTool) {
    lines.push(`topic: ${actionTurn.topic}`);
    if (actionTurn.kind === "follow-up") {
      lines.push(`continuedTopic: ${actionTurn.topic}`);
      lines.push("The visitor continued the previous turning question and did not name the topic again. Answer continuedTopic for this pairId. Do not ask which topic to use.");
    }
    lines.push("Call get_action_pair_turning once with this pairId. Answer only this topic. The session stores this same topic.");
    lines.push("Answer the visitor's question first, then the necessary numbers and the evidence link.");
    lines.push("score is wording similarity, not the probability that the actions are the same. Angles are member-axis changes in each camera image. Do not infer a real 3D rotation or a construction cause.");
    lines.push("gapDegrees is abs(abs(netA) - abs(netB)). A side's largestStageChange is that side's own stage reading. The same number can mean both, so name which one you are using.");
    lines.push("If a net is missing, do not compute the two-sided gap and do not treat the missing net as 0°. Report the other side. A recordedZero net is a real 0°.");
    lines.push("Cite a camera cut only when this pair's caseNote says so, and say it is that pair's case note.");
    lines.push("Do not call count_action_name_pairs or compare_spatial_cases for this question.");
  } else if (actionTurn?.kind === "need-pair") {
    lines.push("The visitor referred to a pair, but none is selected. Ask them to select one pair. Do not call a tool and do not ask them to type a pair id.");
  } else if (actionTurn?.kind === "greeting") {
    lines.push("This is a greeting. Reply naturally. Do not call count_action_name_pairs or get_action_pair_turning.");
  } else {
    lines.push("Use a page value when this message does not name a replacement for that condition.");
    lines.push("If this message names a new drawing case or pair scope, use the words in this message for that condition and keep the other conditions.");
    if (page.search) {
      lines.push("The page search text is not passed to count_action_name_pairs. The count uses drawingCase, pairScope, and minScore. Say which of those three the count used.");
    }
    lines.push("Do not call get_action_pair_turning for a pair count or a greeting.");
  }
  lines.push("", message);
  return lines.join("\n");
}

function rememberSpatialComparison(session, turn) {
  const metric = metricCompletedThisTurn(turn, toolTrace(session));
  if (metric) session.spatialContinuation = { metric, pair: turn.pair };
}

function rememberActionTurning(session, turn) {
  const topic = topicCompletedThisTurn(turn, toolTrace(session));
  if (topic) session.actionTurningContinuation = { topic };
}

function rememberDesignReference(session, turn) {
  const saved = designCompletedThisTurn(turn, toolTrace(session));
  if (saved) session.designContinuation = saved;
}

function skillTraceStore() {
  if (!globalThis.__multicamSpatialSkillTrace) {
    globalThis.__multicamSpatialSkillTrace = { pendingRequestId: null, last: null, byId: {} };
  }
  if (!globalThis.__multicamSpatialSkillTrace.byId) {
    globalThis.__multicamSpatialSkillTrace.byId = {};
  }
  return globalThis.__multicamSpatialSkillTrace;
}

function siteFile(urlPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const requested = pathname === "/" ? "/index.html" : pathname;
  const full = path.resolve(SITE_ROOT, `.${requested}`);
  const relative = path.relative(SITE_ROOT, full);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return { full, relative: relative.split(path.sep).join("/") };
}

function serveSite(request, response) {
  const url = new URL(request.url, `http://${host}`);
  if (url.pathname === "/") {
    response.writeHead(302, { location: "/ask/index.html" + url.search });
    response.end();
    return;
  }
  const filePath = siteFile(url.pathname);
  if (!filePath) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }
  let target = filePath.full;
  try {
    const stat = fs.statSync(target);
    if (stat.isDirectory()) target = path.join(target, "index.html");
    if (!fs.statSync(target).isFile()) throw new Error("not a file");
  } catch {
    const location = publicAssetUrl(filePath.relative, url.search, publishedAssets);
    if (location) {
      response.writeHead(302, { location });
      response.end();
      return;
    }
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }
  const type = siteTypes[path.extname(target).toLowerCase()] || "application/octet-stream";
  response.writeHead(200, { "content-type": type });
  fs.createReadStream(target).pipe(response);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${host}`);
  if (request.method === "GET") {
    serveSite(request, response);
    return;
  }
  if (request.method !== "POST" || url.pathname !== "/api/chat") {
    response.writeHead(404, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: "Not found" }));
    return;
  }

  let activeSession;
  try {
    const body = await readBody(request);
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message) {
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "message is required" }));
      return;
    }

    const pageResult = readPage(body.page);
    if (pageResult.error) {
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: pageResult.error }));
      return;
    }

    let page = pageResult.page;
    const continuingObservation = body.requireExistingConversation === true;
    let conversationId = typeof body.conversationId === "string" ? body.conversationId : "";
    let session = conversationId ? conversations.get(conversationId) : undefined;
    if (continuingObservation && !session) {
      response.writeHead(409, { "content-type": "application/json" });
      response.end(JSON.stringify({ code: "conversation_expired", error: "This conversation expired. Start a new conversation to continue." }));
      return;
    }
    if (conversationId && !session) {
      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "Unknown conversationId" }));
      return;
    }
    if (!session) {
      ({ conversationId, session } = await createConversation());
    }
    if (continuingObservation) {
      const source = page?.kind === "observation" && session.observationPages?.get(observationPageKey(page));
      if (!source) {
        response.writeHead(409, { "content-type": "application/json" });
        response.end(JSON.stringify({ code: "conversation_source_mismatch", error: "This conversation has no answer for that board. Start from the board again." }));
        return;
      }
      page = source;
    }
    if (activeSessions.has(session)) {
      response.writeHead(409, { "content-type": "application/json" });
      response.end(JSON.stringify({ code: "conversation_busy", error: "This conversation is generating an answer. Try again in a moment." }));
      return;
    }
    activeSessions.add(session);
    activeSession = session;

    if (page?.kind === "observation") {
      console.log(`observation page: ${page.caseId} board ${page.boardId} ${page.title} ${page.start}-${page.end} ${page.source} ${page.eventId} #${page.caseId}/${page.boardId}`);
    }
    const requestId = randomUUID();
    const trace = skillTraceStore();
    trace.pendingRequestId = requestId;
    trace.last = null;
    const storedSpatialMetric = session.spatialContinuation?.metric ?? null;
    const metricForClassification = spatialMetricContinuation ? storedSpatialMetric : null;
    const turn = classifySpatialTurn(page, message, metricForClassification, session.spatialContinuation?.pair);
    const compactionCursor = session.experimentCompactions?.length ?? 0;
    const contextBefore = contextSnapshot(session);
    const actionTurn = classifyActionTurningTurn(page, message, session.actionTurningContinuation?.topic ?? null);
    const designTurn = classifyDesignTurn(page, message, session.designContinuation ?? null);
    const contextual = withPageContext(message, page, turn, actionTurn, designTurn);
    const useSpatialSkill = spatialSkillEnabled && turn.selectSkill;
    const useActionTurningSkill = actionTurningSkillEnabled && actionTurn.selectSkill;
    const useDesignSkill = designReferenceSkillEnabled && designTurn.selectSkill;
    const skillPrefix = useSpatialSkill
      ? `/skill:${spatialSkillName} `
      : useActionTurningSkill
        ? `/skill:${actionTurningSkillName} `
        : useDesignSkill
          ? `/skill:${designSkillName} `
          : "";
    const prompt = `${skillPrefix}multicamRequestId: ${requestId}\n${contextual}`;
    if (page?.kind === "spatial") {
      console.log(`spatial page: ${page.surface} ${turn.kind} ${turn.metric || "-"} ${turn.pair.source} ${turn.pair.first || "-"} ${turn.pair.second || "-"} skill ${useSpatialSkill ? "selected" : "off"}`);
    }
    if (page && !page.kind && page.pairScope) {
      console.log(`action pair: ${page.surface} ${actionTurn.kind} ${actionTurn.topic || "-"} ${actionTurn.pairId || "-"} skill ${useActionTurningSkill ? "selected" : "off"}`);
    }
    if (page?.kind === "design") {
      console.log(`design reference: ${designTurn.kind} ${designTurn.role} ${designTurn.caseId || "-"} skill ${useDesignSkill ? "selected" : "off"}`);
    }
    await session.prompt(prompt);
    rememberSpatialComparison(session, turn);
    rememberActionTurning(session, actionTurn);
    rememberDesignReference(session, designTurn);
    const reply = assistantText(session);
    const turnSequence = ++session.completedChatTurns;
    if (page?.kind === "observation") {
      session.observationPages ??= new Map();
      session.observationPages.set(observationPageKey(page), page);
    }
    const recorded = trace.byId?.[requestId] || (trace.last && trace.last.requestId === requestId ? trace.last : null);
    const skillTrace = recorded || {
      requestId,
      expanded: false,
      skillName: null,
      location: null,
      recorded: false,
    };
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({
      conversationId,
      sdkSessionId: session.sessionId,
      turnSequence,
      reply,
      toolCalls: toolTrace(session),
      skillTrace,
      spatialSkillSelected: useSpatialSkill,
      actionTurningSkillSelected: useActionTurningSkill,
      designReferenceSkillSelected: useDesignSkill,
      diagnostics: {
        spatialMetricContinuation,
        storedSpatialMetric,
        metricForClassification,
        spatialKind: turn.kind,
        spatialMetric: turn.metric,
        compactionArm: compactionArm || "product",
        compactionSettings: session.settingsManager.getCompactionSettings(),
        compactions: (session.experimentCompactions || []).slice(compactionCursor),
        contextBefore,
        contextAfter: contextSnapshot(session),
        turnUsage: usageSinceLastUser(session),
      },
    }));
  } catch (error) {
    response.writeHead(500, { "content-type": "application/json" });
    response.end(JSON.stringify({
      error: error instanceof Error ? error.message : String(error),
    }));
  } finally {
    if (activeSession) activeSessions.delete(activeSession);
  }
});

server.listen(port, host, () => {
  console.log(`listening on http://${host}:${port}`);
  console.log(`spatial metric continuation: ${spatialMetricContinuation ? "on" : "off"}`);
  console.log(`compaction arm: ${compactionArm || "product"}`);
  console.log(`spatial skill: ${spatialSkillEnabled ? "on" : "off"}`);
  console.log(`action turning skill: ${actionTurningSkillEnabled ? "on" : "off"}`);
  console.log(`design reference skill: ${designReferenceSkillEnabled ? "on" : "off"}`);
});
