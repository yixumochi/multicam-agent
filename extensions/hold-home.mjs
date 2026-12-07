import { loadCatalog } from "./lookup-case-action-query.mjs";

const SUPPORT = new Set(["hold", "steady", "support"]);
const OBJECTS = new Set(["member", "timber", "wood", "beam", "stock", "panel"]);
const STOP = new Set(["during", "at", "and", "on", "the", "a", "of", "near", "around", "with", "for", "to", "in"]);
const HUMAN_GROUP = "Human-led";
const MACHINE_GROUPS = new Set(["Human–robot", "Robotic assembly"]);

export function classifyHomeTurn(message, catalog = loadCatalog()) {
  const plan = matchOperatorAction(message, catalog);
  if (!plan?.sides?.length) return { kind: "other", callTool: false };
  return { kind: plan.compare ? "operator-action-compare" : "operator-action", callTool: true, plan };
}

export function matchOperatorAction(message, catalog = loadCatalog()) {
  const text = String(message || "");
  const asked = askedSides(text);
  if (!asked.human && !asked.machine) return null;
  if (!asksSupport(text) || !asksObject(text)) return null;
  const actionName = selectAction(text, catalog);
  if (!actionName) return null;
  const records = new Map((catalog.cases || []).map((item) => [item.id, item]));
  const caseIds = [...new Set(catalog.action_wheel.named_events.filter((event) => event.action_name === actionName).map((event) => event.v_id))];
  const sides = [];
  if (asked.human) {
    const side = chooseSide(catalog, records, caseIds, actionName, (group) => group === HUMAN_GROUP);
    if (side) sides.push(side);
  }
  if (asked.machine) {
    const side = chooseSide(catalog, records, caseIds, actionName, (group) => MACHINE_GROUPS.has(group));
    if (side) sides.push(side);
  }
  if (!sides.length) return null;
  return {
    actionName,
    compare: Boolean(asked.human && asked.machine && sides.length === 2),
    sides,
  };
}

function askedSides(text) {
  return {
    human: /工人|人工|人手|worker|human/i.test(text) || /(?<!机)人/.test(text),
    machine: /机器人|机械臂|夹爪|robot|gripper/i.test(text),
  };
}

function asksSupport(text) {
  return /扶|稳|托|hold|stead|support/i.test(text);
}

function asksObject(text) {
  return /木|构件|member|timber|wood|beam/i.test(text);
}

function selectAction(text, catalog) {
  const names = [...new Set(catalog.action_wheel.named_events.map((event) => event.action_name))];
  const ranked = names
    .map((name) => scoreAction(name, text))
    .filter(Boolean)
    .sort((a, b) => a.extra - b.extra || a.length - b.length || a.name.localeCompare(b.name));
  return ranked[0]?.name || "";
}

function scoreAction(name, text) {
  const tokens = name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (!tokens.some((token) => SUPPORT.has(token))) return null;
  if (!tokens.some((token) => OBJECTS.has(token))) return null;
  const groups = askedQualifierGroups(text);
  for (const group of groups) {
    if (!group.forms.some((form) => tokens.includes(form))) return null;
  }
  const covered = new Set(groups.flatMap((group) => group.forms));
  const extras = tokens.filter((token) => !SUPPORT.has(token) && !OBJECTS.has(token) && !STOP.has(token) && !covered.has(token));
  if (extras.length) return null;
  return { name, extra: extras.length, length: tokens.length };
}

const QUALIFIER_GROUPS = [
  { cue: /接头|节点|joint/i, forms: ["joint"] },
  { cue: /靠近|接近|approach/i, forms: ["approach"] },
  { cue: /锯|saw/i, forms: ["saw", "sawing"] },
  { cue: /上部|上弦|upper/i, forms: ["upper"] },
  { cue: /边缘|edge/i, forms: ["edge"] },
  { cue: /板片|板块|panel/i, forms: ["panel"] },
  { cue: /测试|test/i, forms: ["test"] },
  { cue: /定位|摆放|position/i, forms: ["position", "positioning"] },
  { cue: /木槌|锤子|mallet/i, forms: ["mallet"] },
];

function askedQualifierGroups(text) {
  return QUALIFIER_GROUPS.filter((group) => group.cue.test(text));
}

function chooseSide(catalog, records, caseIds, actionName, groupTest) {
  const candidates = caseIds
    .map((caseId) => ({ caseId, record: records.get(caseId) }))
    .filter((item) => item.record && groupTest(item.record.installation_group))
    .sort((a, b) => Number(sideHasBoard(catalog, b.caseId, actionName)) - Number(sideHasBoard(catalog, a.caseId, actionName)) || a.caseId.localeCompare(b.caseId));
  for (const candidate of candidates) {
    const side = validatedSide(catalog, candidate.record, actionName);
    if (side) return side;
  }
  return null;
}

function sideHasBoard(catalog, caseId, actionName) {
  return (catalog.observation_boards || []).some((board) => board.case === caseId && board.title === actionName && boardHref(board));
}

function validatedSide(catalog, record, actionName) {
  const caseHref = caseHrefFromCatalog(record);
  if (!caseHref) return null;
  const board = (catalog.observation_boards || []).find((item) => item.case === record.id && item.title === actionName && boardHref(item));
  const href = board ? boardHref(board) : "";
  const call = { caseId: record.id, actionName };
  if (board && href) {
    call.boardId = String(board.id);
    call.eventId = board.eventId;
  }
  return {
    caseId: record.id,
    installationGroup: record.installation_group,
    sourceCaseMode: record.source_case_mode,
    caseHref,
    boardHref: href,
    call,
  };
}

function caseHrefFromCatalog(record) {
  if (!record?.id || typeof record.case_page !== "string") return "";
  try {
    const hash = new URL(record.case_page).hash.replace(/^#/, "");
    if (!hash.endsWith(`/${record.id}`)) return "";
    return `/index.html#${hash}`;
  } catch {
    return "";
  }
}

function boardHref(board) {
  if (!board?.case || board.id == null || board.eventId == null || typeof board.url !== "string") return "";
  try {
    const hash = new URL(board.url).hash;
    if (hash !== `#${board.case}/${board.id}`) return "";
    return `/observation/index.html${hash}`;
  } catch {
    return "";
  }
}
