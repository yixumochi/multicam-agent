const GREETINGS = new Set(["你好", "您好", "嗨", "hi", "hello", "hey"]);
const BARE_JOINT = /^\s*(?:我想|想|要)?(?:做|设计|参考)?(?:一个|个)?(?:木构节点|木节点|接头)(?:吗|呢)?\s*[?？。!！]*\s*$/;
const ENGLISH_JOINT = /^\s*(?:i (?:want|need) to )?(?:(?:make|design|find) )?(?:a |an )?(?:timber|wooden|wood) joint[.!?]*\s*$/i;
const NEW_QUESTION = /^\s*(?:换个问题|换一个问题|new question|another question)[，,:]?\s*/i;
const HUMAN_ONLY = /还有(?:纯)?人工|纯人工|人工做的|人手做的|工人做的|只要人工|只看人工|\b(?:human-led|human-made|by hand|only manual|manual examples?)\b/i;

export function classifyDesignTurn(page, message, previous = null) {
  const none = { kind: "none", question: "", aspects: [], role: "any", caseId: "", selectSkill: false, callTool: false };
  if (page?.kind !== "design") return none;
  const raw = String(message ?? "");
  if (isGreeting(raw)) return { ...none, kind: "greeting" };
  const fresh = isNewQuestion(raw);
  const text = fresh ? raw.replace(NEW_QUESTION, "").trim() : raw.trim();
  const caseId = caseMentioned(text);
  if (!fresh && isConstraintFollowUp(raw) && previous?.question) {
    return {
      kind: "follow-up",
      question: previous.question,
      aspects: previous.aspects || [],
      role: followRole(raw),
      caseId: previous.caseId || "",
      selectSkill: true,
      callTool: true,
    };
  }
  if (isBareJoint(text)) {
    return { kind: "clarify", question: text, aspects: [], role: "any", caseId, selectSkill: true, callTool: false };
  }
  if (!text) return { ...none, kind: "other" };
  return {
    kind: fresh ? "new-question" : "question",
    question: text,
    aspects: [],
    role: "any",
    caseId,
    selectSkill: true,
    callTool: true,
  };
}

export function designCompletedThisTurn(turn, toolCalls) {
  if (!turn?.callTool) return null;
  const call = [...(toolCalls || [])].reverse().find((item) => item.name === "find_design_references" && item.result?.isError !== true);
  const details = call?.result?.details;
  if (!details || !["matched", "partial", "gap"].includes(details.status)) return null;
  if (!details.query) return null;
  return {
    question: details.query,
    aspects: details.aspects || [],
    role: details.role || turn.role || "any",
    caseId: details.caseId || "",
  };
}

export function isBareJoint(query) {
  return BARE_JOINT.test(String(query || "")) || ENGLISH_JOINT.test(String(query || ""));
}

function isGreeting(message) {
  return GREETINGS.has(String(message).trim().toLowerCase().replace(/[!！?？。.,，\s]+/g, ""));
}

function isConstraintFollowUp(message) {
  return HUMAN_ONLY.test(String(message)) && (/[\u3400-\u9fff]/.test(message) || /\b(?:any|what about|show|only|instead|examples)\b/i.test(message));
}

function followRole(message) {
  return /人工|人手|工人/.test(String(message)) || HUMAN_ONLY.test(String(message)) ? "human" : "any";
}

function isNewQuestion(message) {
  return NEW_QUESTION.test(String(message));
}

function caseMentioned(query) {
  const match = String(query).match(/\b(V\d{2})\b/i);
  return match ? match[1].toUpperCase() : "";
}
