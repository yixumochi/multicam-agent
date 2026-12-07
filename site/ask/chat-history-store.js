const keyPrefix = "multicam:ask-history:";
const idPattern = /^[a-z0-9-]{1,100}$/i;
const boardIdPattern = /^V\d{2}\/\d+$/;
const maxDateTimestamp = 8.64e15;

export function createChatId() {
  return crypto.randomUUID();
}

export function isChatStorageEvent(event, id) {
  if (event.key === null) return true;
  return id === undefined ? Boolean(event.key?.startsWith(keyPrefix)) : event.key === keyPrefix + id;
}

export function listChats() {
  const chats = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith(keyPrefix)) continue;
    const chat = getChat(key.slice(keyPrefix.length));
    if (!chat) continue;
    const { id, kind, title, updatedAt, archived } = chat;
    const page = chat.page;
    chats.push({
      id,
      kind,
      title,
      updatedAt,
      archived: archived === true,
      ...(page ? { page: { caseId: page.caseId, boardId: page.boardId, title: page.title } } : {}),
    });
  }
  return chats.sort((first, second) => second.updatedAt - first.updatedAt || first.id.localeCompare(second.id));
}

export function getChat(id) {
  if (typeof id !== "string" || !idPattern.test(id)) return null;
  const saved = localStorage.getItem(keyPrefix + id);
  if (!saved) return null;
  try {
    const chat = JSON.parse(saved);
    return chat?.id === id && isChat(chat)
      && isDateTimestamp(chat.createdAt) && isDateTimestamp(chat.updatedAt)
      && typeof chat.title === "string" ? chat : null;
  } catch {
    return null;
  }
}

export async function saveChat(chat) {
  if (!isChat(chat)) throw new TypeError("Invalid MultiCam conversation");
  const key = keyPrefix + chat.id;
  const locks = globalThis.navigator?.locks;
  if (locks) return locks.request(key, () => writeChat(chat, key));
  return writeChat(chat, key);
}

export async function setChatArchived(id, archived) {
  if (typeof id !== "string" || !idPattern.test(id)) return;
  const key = keyPrefix + id;
  const writeArchive = () => {
    const record = getChat(id);
    if (!record || Boolean(record.archived) === archived) return;
    localStorage.setItem(key, JSON.stringify({ ...record, archived }));
  };
  const locks = globalThis.navigator?.locks;
  if (locks) return locks.request(key, writeArchive);
  writeArchive();
}

function writeChat(chat, key) {
  const previous = getChat(chat.id);
  if (previous && (previous.kind !== chat.kind
    || (previous.conversationId && chat.conversationId && previous.conversationId !== chat.conversationId))) {
    throw new Error("MultiCam conversation ID already has a different session");
  }
  const turns = mergeChatTurns(previous?.turns ?? [], chat.turns);
  const title = chatTitle(chat.title || previous?.title || turns[0]?.question);
  const record = {
    id: chat.id,
    kind: chat.kind,
    title,
    conversationId: chat.conversationId || previous?.conversationId || "",
    turns,
    ...(chat.kind === "observation" ? { page: chat.page } : {}),
    ...(previous?.archived === true ? { archived: true } : {}),
    ...(chat.restartReason || previous?.restartReason ? { restartReason: chat.restartReason || previous.restartReason } : {}),
  };
  const now = Date.now();
  const next = { ...record, createdAt: previous?.createdAt ?? now, updatedAt: previous?.updatedAt ?? now };
  if (previous && JSON.stringify(previous) === JSON.stringify(next)) return previous;
  next.updatedAt = Math.min(maxDateTimestamp, Math.max(now, (previous?.updatedAt ?? 0) + 1));
  localStorage.setItem(key, JSON.stringify(next));
  return next;
}

function chatTitle(value) {
  const title = value?.trim().replace(/\s+/g, " ") || "New chat";
  return Array.from(title).slice(0, 80).join("");
}

export function mergeChatTurns(previous, incoming) {
  const requestPositions = new Map();
  const legacyCounts = new Map();
  const turns = [];
  for (const turn of previous) addTurn(turn, true);
  for (const turn of incoming) addTurn(turn, false);

  // Only replace the sequenced slots so older records keep their relative positions.
  const sequenced = turns.filter(hasTurnSequence).sort((a, b) => a.turnSequence - b.turnSequence);
  let next = 0;
  return turns.map((turn) => hasTurnSequence(turn) ? sequenced[next++] : turn);

  function addTurn(turn, saved) {
    const { requestId } = turn;
    if (typeof requestId === "string" && requestId) {
      const index = requestPositions.get(requestId);
      if (index !== undefined) {
        if (!hasTurnSequence(turns[index]) && hasTurnSequence(turn)) {
          turns[index] = { ...turns[index], turnSequence: turn.turnSequence };
        }
        return;
      }
      requestPositions.set(requestId, turns.length);
    } else {
      const key = JSON.stringify(turn);
      const count = legacyCounts.get(key) || 0;
      if (saved) legacyCounts.set(key, count + 1);
      else if (count) {
        legacyCounts.set(key, count - 1);
        return;
      }
    }
    turns.push(turn);
  }
}

function hasTurnSequence(turn) {
  return Number.isSafeInteger(turn.turnSequence) && turn.turnSequence > 0;
}

function isChat(chat) {
  return typeof chat?.id === "string" && idPattern.test(chat.id)
    && typeof chat.conversationId === "string"
    && (chat.title == null || typeof chat.title === "string")
    && (chat.restartReason == null || typeof chat.restartReason === "string")
    && Array.isArray(chat.turns)
    && (chat.kind === "observation"
      ? isObservationPage(chat.page) && chat.turns.every(isObservationTurn)
      : chat.kind === "design" && chat.turns.every(isDesignTurn));
}

function isDateTimestamp(value) {
  return Number.isInteger(value) && Math.abs(value) <= maxDateTimestamp;
}

function isBoard(board) {
  return typeof board?.title === "string" && boardIdPattern.test(`${board.caseId}/${board.boardId}`);
}

function isObservationPage(page) {
  return page?.kind === "observation"
    && typeof page.caseId === "string" && typeof page.boardId === "string"
    && isBoard(page) && Boolean(page.title.trim())
    && isTimecode(page.start) && isTimecode(page.end)
    && (page.eventId == null || typeof page.eventId === "string");
}

function isTimecode(value) {
  return typeof value === "string" ? Boolean(value.trim()) : Number.isFinite(value);
}

function isAnsweredTurn(turn) {
  return typeof turn?.question === "string" && typeof turn.reply === "string";
}

function isObservationTurn(turn) {
  return isAnsweredTurn(turn)
    && isObservationPage(turn.page)
    && Array.isArray(turn.related) && turn.related.every(isBoard)
    && (turn.lookupError == null || typeof turn.lookupError === "string")
    && (turn.allowedBoardHashes == null || (Array.isArray(turn.allowedBoardHashes)
      && turn.allowedBoardHashes.every((hash) => typeof hash === "string" && hash.startsWith("#")
        && boardIdPattern.test(hash.slice(1)))));
}

function isDesignTurn(turn) {
  return isAnsweredTurn(turn)
    && (turn.skillSelected == null || typeof turn.skillSelected === "boolean")
    && isDesignDetails(turn.details);
}

function isDesignDetails(details) {
  if (details == null) return true;
  return typeof details === "object" && !Array.isArray(details)
    && (details.gaps == null || Array.isArray(details.gaps))
    && (details.references == null || (Array.isArray(details.references)
      && details.references.every((reference) => Array.isArray(reference?.links)
        && reference.links.every((link) => typeof link?.url === "string")
        && (reference.judgments == null || (Array.isArray(reference.judgments) && reference.judgments.every(Boolean)))
        && (reference.supportedFacts == null || Array.isArray(reference.supportedFacts)))));
}
