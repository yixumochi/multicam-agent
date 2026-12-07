const GREETINGS = new Set(["你好", "您好", "嗨", "hi", "hello", "hey"]);

const RANGE = /活动的范围|活动范围|覆盖范围|覆盖|用的地方|占的地方|活动|\b(?:activity|coverage|covered|work(?:ing)? area|area|space|range)\b/i;
const HUMAN_ROLE = /工人|人员|人手|操作人员|worker|human/i;
const MACHINE_ROLE = /机器人|机械臂|机器|robot|machine/i;
const PART_ROLE = /构件|零件|部件|\b(?:parts?|components?|members?)\b/i;
const SWEPT_RANGE = /(?:扫过|扫到|经过)[^，。？！]{0,5}(?:范围|区域|面积|地方)|\bswe(?:ep|pt)\b/i;

const CURRENT_PAIR = /(?:这|那)(?:两(?:个|件|边|侧|组|例|案)|一(?:对|组)|对|组)|(?:左|右)(?:边|侧)|换|切到|改选|新选|现在|这次|这回|\b(?:this pair|these two|left|right|new case|switch|switching|change|changed|now)\b/i;
const PAIR_ELLIPSIS = /^(?:那|那么|现在|这次|这回|接下来|再)*(?:(?:换|切|改)(?:成|到|选)?)?(?:刚|新)?(?:选中|选的|选了|选定)?(?:这|那)(?:两(?:个|件|边|侧|组|例|案)|一(?:对|组)|对|组)(?:以后|之后|的话)?(?:呢|怎么样|如何)?$/;
const SIZE_COMPARISON = /(?:哪(?:一)?(?:边|侧|个|组)|谁)(?:的(?:面积|范围|数值))?(?:更|比较|最)?(?:大|小|多|少|占)|(?:各|分别)(?:有|是|占)?(?:多(?:大|少)|几)|差(?:多少|多大|得多)|一样大|大小(?:有|差)|差不多|相差|\b(?:which\b[^?]{0,30}\b(?:larger|smaller|bigger|more|less)|how (?:much|large|big)|compare|difference)\b/i;
const OTHER_MEASUREMENT = /温度|换气|通风|净空|净高|握力|风速|工期|施工速度|耗时|效率|人数|绕路|绕远|路径|行走距离|\b(?:temperature|ventilation|clearance|headroom|grip|wind|duration|efficiency|headcount|detour|walking distance)\b/i;
const CHANGE_METRIC = /(?:改|换)(?:为|成)?(?:比较|对比|看|比)|(?:这次|现在)(?:只|想|要|改|就)?(?:比较|对比|看|比)|\b(?:switch to|change to|now compare|instead compare)\b/i;
const PRIOR_COMPARISON = /刚才|前面|上一轮|之前|原来|还是按|照旧|同样的(?:口径|标准)|\b(?:same (?:metric|measure)|as before|last comparison|previous comparison)\b/i;
const REQUEST_MEASURES = /(?:更新|重算|重新|再(?:报|给|算|说|查)|给我|报下|报一下).{0,12}(?:数据|数值|读数|值|面积)|(?:数据|数值|读数|面积).{0,8}(?:更新|重算|重新|再(?:报|给|算|说|查))|\b(?:update|recalculate|show|give)\b.{0,24}\b(?:numbers|values|areas|figures|measurements)\b/i;
const ENGLISH_PAIR_ELLIPSIS = /^(?:and )?(?:(?:what|how) about|compare) (?:these two|this pair|this new pair|the new pair)(?: now)?$/i;

export function classifySpatialTurn(page, message, previousMetric = null, previousPair = null) {
  const pair = resolveSpatialCases(page, message);
  const hasPair = Boolean(pair.first && pair.second && pair.first !== pair.second);
  if (page?.kind !== "spatial") {
    return { kind: "none", metric: null, pair, selectSkill: false, callTool: false };
  }
  if (isGreeting(message)) {
    return { kind: "greeting", metric: null, pair, selectSkill: false, callTool: false };
  }
  const named = metricFromQuestion(message);
  if (named) {
    return { kind: "question", metric: named, pair, selectSkill: hasPair, callTool: hasPair };
  }
  if (isComparisonFollowUp(message, pair, previousPair)) {
    if (previousMetric && hasPair) {
      return { kind: "follow-up", metric: previousMetric, pair, selectSkill: true, callTool: true };
    }
    return { kind: "need-metric", metric: null, pair, selectSkill: false, callTool: false };
  }
  return { kind: "other", metric: null, pair, selectSkill: false, callTool: false };
}

export function resolveSpatialCases(page, message) {
  const named = [...String(message).matchAll(/\bV\d{2}\b/gi)].map((item) => item[0].toUpperCase());
  const unique = [...new Set(named)];
  if (unique.length >= 2) return { first: unique[0], second: unique[1], source: "question" };
  return { first: page?.first || "", second: page?.second || "", source: "page" };
}

export function metricFromQuestion(message) {
  const text = String(message);
  const changed = text.split(CHANGE_METRIC);
  if (changed.length > 1) {
    const replacement = namedMetric(changed.at(-1));
    if (replacement) return replacement;
  }
  return namedMetric(text);
}

function namedMetric(text) {
  if (isMachineQuestion(text)) return "machine";
  if (isHumanQuestion(text)) return "human";
  if (isPartQuestion(text)) return "part";
  if (/装的时候|装配活动|活动面积|总活动|更占地方|\b(?:assembly (?:activity|area|space)|(?:total )?activity area|space (?:during|for) assembly|space (?:while being|when) assembled)\b/i.test(text)) return "activity";
  if (/成品占地|做完占地|做完以后的占地|占地|成品[^。？！]{0,8}占(?:了|据)?(?:多大|多少|地方|空间)|footprint/i.test(text)) return "footprint";
  return null;
}

export function metricCompletedThisTurn(turn, toolCalls) {
  if (!turn?.callTool || !turn.metric) return null;
  const compared = (toolCalls || []).some((call) => {
    const details = call.result?.details;
    return call.name === "compare_spatial_cases" &&
      call.result?.isError !== true &&
      (details?.status === "compared" || details?.status === "units-not-comparable") &&
      details.firstCaseId === turn.pair?.first &&
      details.secondCaseId === turn.pair?.second;
  });
  return compared ? turn.metric : null;
}

function textWithoutMachineRoles(text) {
  return String(text).replace(/机器人|机械臂/g, "");
}

function isHumanQuestion(text) {
  const rest = textWithoutMachineRoles(text);
  if (/人用的地方|人的活动范围|人的活动|人的覆盖|人员覆盖|human coverage/i.test(rest)) return true;
  return HUMAN_ROLE.test(rest) && RANGE.test(rest) && !/占地|footprint/i.test(rest);
}

function isMachineQuestion(text) {
  if (/机器活动的地方|机器活动|机器用的地方|机器覆盖|machine coverage|machine activity/i.test(text)) return true;
  return MACHINE_ROLE.test(text) && RANGE.test(text) && !/占地|footprint/i.test(text);
}

function isPartQuestion(text) {
  if (/构件覆盖|构件活动|零件覆盖|part coverage/i.test(text)) return true;
  return PART_ROLE.test(text) && (RANGE.test(text) || SWEPT_RANGE.test(text)) && !/占地|footprint/i.test(text);
}

function isGreeting(message) {
  return GREETINGS.has(normalizeUtterance(message));
}

function isComparisonFollowUp(message, pair, previousPair) {
  const pairChanged = previousPair && (pair.first !== previousPair.first || pair.second !== previousPair.second);
  const refersToPair = pair.source === "question" || CURRENT_PAIR.test(message);
  const requestsPriorMeasures = (pairChanged || PRIOR_COMPARISON.test(message)) && REQUEST_MEASURES.test(message);
  return String(message).split(/[，,。.!！?？；;、]+/).some((part) => {
    const clause = normalizeUtterance(part);
    return PAIR_ELLIPSIS.test(clause) ||
      ENGLISH_PAIR_ELLIPSIS.test(part.trim()) ||
      (!OTHER_MEASUREMENT.test(part) && ((pairChanged || refersToPair) && SIZE_COMPARISON.test(part)
      || requestsPriorMeasures && REQUEST_MEASURES.test(part)));
  });
}

function normalizeUtterance(message) {
  return String(message).trim().toLowerCase().replace(/[!！?？。.,，\s]+/g, "");
}
