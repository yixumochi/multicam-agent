const observationPath = "/observation/index.html";
const storageKey = "multicam:observation-chat:";

function boardHash(page) {
  const id = `${page?.caseId}/${page?.boardId}`;
  return /^V\d{2}\/\d+$/.test(id) ? `#${id}` : "";
}

function relatedLink(hash, label, standalone) {
  const link = document.createElement("a");
  link.href = standalone ? observationPath + hash : hash;
  if (standalone) {
    link.target = "_blank";
    link.rel = "noopener";
  }
  link.textContent = label;
  return link;
}

export function observationBoardLink(page, standalone = false) {
  const label = standalone
    ? `${page.caseId} · Board ${page.boardId} · ${page.title}`
    : `${page.caseId} · Board ${page.boardId} · ${page.title}`;
  return relatedLink(boardHash(page), label, standalone);
}

export function observationTurn(page, question, payload) {
  const results = (payload.toolCalls || [])
    .filter((item) => item.name === "lookup_case_action")
    .map((item) => item.result);
  const current = boardHash(page);
  const allowedBoardHashes = new Set([current]);
  const related = new Map();
  for (const result of results) {
    const boards = result?.details?.boards;
    if (result?.isError || !Array.isArray(boards)) continue;
    for (const item of boards) {
      const hash = boardHash(item);
      if (!hash) continue;
      allowedBoardHashes.add(hash);
      if (hash === current || !sharesSourceInterval(page, item)) continue;
      if (item.relation === "same-interval-other-action" || (item.relation === "same-event" && item.title !== page.title)) {
        related.set(hash, { caseId: item.caseId, boardId: item.boardId, title: item.title });
      }
    }
  }
  const result = results.at(-1);
  return {
    page,
    question,
    reply: payload.reply || "",
    allowedBoardHashes: [...allowedBoardHashes],
    related: [...related.values()],
    lookupError: result?.isError ? result.text || "The lookup failed." : "",
    requestId: payload.skillTrace?.requestId,
    ...(Number.isSafeInteger(payload.turnSequence) && payload.turnSequence > 0 ? { turnSequence: payload.turnSequence } : {}),
  };
}

function sharesSourceInterval(page, item) {
  const source = sourceFile(page.source);
  return item.caseId === page.caseId && source && sourceFile(item.source) === source
    && page.sourceStart != null && item.sourceStart != null && Number(page.sourceStart) === Number(item.sourceStart)
    && page.sourceEnd != null && item.sourceEnd != null && Number(page.sourceEnd) === Number(item.sourceEnd);
}

function sourceFile(value) {
  return typeof value === "string" ? value.trim().split(/[\\/]/).at(-1) : "";
}

export function renderObservationReply(container, turn, standalone = false) {
  const allowed = new Set(turn.allowedBoardHashes || [boardHash(turn.page), ...turn.related.map(boardHash)]);
  const linked = new Set();
  const pattern = /\[([^\]]+)\]\(([^)\s]+)\)|https?:\/\/[^\s)]+|#V\d{2}\/\d+/g;
  const plain = turn.reply.replace(/\r\n/g, "\n").replace(/\*\*([^*]+)\*\*/g, "$1");
  for (const line of plain.split(/\n+/)) {
    const block = line.trim();
    if (!block) continue;
    const paragraph = document.createElement("p");
    let cursor = 0;
    for (const match of block.matchAll(pattern)) {
      const [raw, description, target] = match;
      const hash = (target || raw).match(/#V\d{2}\/\d+/)?.[0];
      const label = description || hash || raw;
      paragraph.append(block.slice(cursor, match.index));
      if (hash && allowed.has(hash) && !linked.has(hash)) {
        linked.add(hash);
        paragraph.append(relatedLink(hash, label, standalone));
      } else {
        paragraph.append(label);
      }
      cursor = match.index + raw.length;
    }
    paragraph.append(block.slice(cursor));
    container.append(paragraph);
  }
  for (const item of turn.related) {
    const hash = boardHash(item);
    if (!hash || linked.has(hash)) continue;
    const paragraph = document.createElement("p");
    paragraph.append(relatedLink(hash, `Board ${item.boardId} ${item.title}`, standalone));
    container.append(paragraph);
  }
  if (turn.lookupError) {
    const error = document.createElement("p");
    error.className = "assistant-error";
    error.textContent = turn.lookupError;
    container.append(error);
  }
}

export function continuationToken() {
  return crypto.getRandomValues(new Uint32Array(4)).join("-");
}

export function saveObservationChat(token, state) {
  sessionStorage.setItem(storageKey + token, JSON.stringify(state));
}

export function readObservationChat(token) {
  try {
    const state = JSON.parse(sessionStorage.getItem(storageKey + token));
    if (!isObservationPage(state?.page)
      || typeof state.conversationId !== "string"
      || !Array.isArray(state.turns)
      || !state.turns.every(isSavedTurn)) return null;
    return state;
  } catch {
    return null;
  }
}

function isObservationPage(page) {
  return page?.kind === "observation" && Boolean(boardHash(page)) && typeof page.title === "string";
}

function isSavedTurn(turn) {
  return isObservationPage(turn?.page)
    && typeof turn.question === "string"
    && typeof turn.reply === "string"
    && Array.isArray(turn.related);
}
