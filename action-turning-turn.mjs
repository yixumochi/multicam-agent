const GREETINGS = new Set(["你好", "您好", "嗨", "hi", "hello", "hey"]);
const FOLLOW_UPS = new Set(["那这一对呢", "这一对呢", "那这一对", "这一对", "whataboutthispair", "howaboutthispair", "whataboutthenewpair"]);

export function classifyActionTurningTurn(page, message, previousTopic = null) {
  const pairId = typeof page?.pairId === "string" ? page.pairId : "";
  const hasPair = /^\d+:\d+$/.test(pairId);
  if (!isActionPairPage(page)) {
    return { kind: "none", topic: null, pairId, selectSkill: false, callTool: false };
  }
  if (isGreeting(message)) {
    return { kind: "greeting", topic: null, pairId, selectSkill: false, callTool: false };
  }
  if (isCountQuestion(message)) {
    return { kind: "count", topic: null, pairId, selectSkill: false, callTool: false };
  }
  const topic = topicFromQuestion(message);
  if (topic) {
    return { kind: "question", topic, pairId, selectSkill: hasPair, callTool: hasPair };
  }
  if (isBareFollowUp(message) && previousTopic && hasPair) {
    return { kind: "follow-up", topic: previousTopic, pairId, selectSkill: true, callTool: true };
  }
  if (isBareFollowUp(message)) {
    return { kind: "need-pair", topic: null, pairId, selectSkill: false, callTool: false };
  }
  return { kind: "other", topic: null, pairId, selectSkill: false, callTool: false };
}

export function topicCompletedThisTurn(turn, toolCalls) {
  if (!turn?.callTool || !turn.topic) return null;
  const found = (toolCalls || []).some((call) =>
    call.name === "get_action_pair_turning" &&
    call.result?.isError !== true &&
    (call.result?.details?.status === "compared" || call.result?.details?.status === "partial")
  );
  return found ? turn.topic : null;
}

export function topicFromQuestion(message) {
  const text = String(message);
  if (/哪一段|哪一阶段|\b(?:which (?:stage|part|phase)|largest (?:stage|turn)|turns? most)\b/i.test(text)) return "largest-stage";
  if (/差几度|多少度|幅度差|\b(?:difference in degrees|how many degrees apart|turning gap|turn(?:ing)? difference)\b/i.test(text)) return "gap";
  if (/起止|\b(?:net (?:turn|angle)|start to end|start-to-end)\b/i.test(text)) return "nets";
  if (/名字|名称|措辞|叫法|挺像|转角|角度|转|\b(?:names?|wording|similarity|angle|turn|turning|rotation)\b/i.test(text)) return "name-and-turning";
  return null;
}

function isActionPairPage(page) {
  return Boolean(page && !page.kind && ["cross", "same", "all"].includes(page.pairScope));
}

function isGreeting(message) {
  return GREETINGS.has(normalizeUtterance(message));
}

function isBareFollowUp(message) {
  return FOLLOW_UPS.has(normalizeUtterance(message));
}

function isCountQuestion(message) {
  return /多少对|相似度至少|换成全站|沿用这些条件|\b(?:how many (?:action )?pairs|count (?:the )?pairs|sitewide count|same filters)\b/i.test(String(message));
}

function normalizeUtterance(message) {
  return String(message).trim().toLowerCase().replace(/[!！?？。.,，\s]+/g, "");
}
