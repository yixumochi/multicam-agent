import { readFileSync } from "node:fs";
import { CATALOG_PATH } from "../app-paths.mjs";

export { CATALOG_PATH };

export function lookupCaseAction(input, options = {}) {
  const catalog = options.catalog ?? loadCatalog(options.catalogPath ?? CATALOG_PATH);
  return lookupCaseActionInCatalog(catalog, input, options.catalogPath ?? CATALOG_PATH);
}

export function lookupCaseActionInCatalog(catalog, input, source = CATALOG_PATH) {
  const caseId = normalizeCaseId(input?.caseId);
  const actionName = normalizeActionName(input?.actionName);
  const boardId = optionalText(input?.boardId, "boardId");
  const eventId = optionalText(input?.eventId, "eventId");
  const events = catalogEvents(catalog).filter((event) => event.v_id === caseId && event.action_name === actionName);
  const eventIds = new Set(events.map((event) => event.id));
  const intervals = new Set(events.map((event) => intervalKey(event)));
  const boards = catalogBoards(catalog)
    .filter((board) => board.case === caseId)
    .map((board) => classifyBoard(board, events, eventIds))
    .filter(Boolean);

  const labels = caseLabels(catalog, caseId);
  const result = {
    caseId,
    actionName,
    installationGroup: labels.installationGroup,
    sourceCaseMode: labels.sourceCaseMode,
    caseHref: labels.caseHref,
    annotationCount: events.length,
    distinctIntervalCount: intervals.size,
    events: events.map(presentEvent),
    boards,
    source,
  };
  if (boardId || eventId) {
    const located = locateRecord(catalog, caseId, boardId, eventId);
    const described = describeLocated(catalog, caseId, located);
    result.located = located;
    result.descriptionStatus = described.descriptionStatus;
    result.applicableDescription = described.applicableDescription;
    result.descriptionNote = described.descriptionNote;
  }
  return result;
}

export function loadCatalog(catalogPath = CATALOG_PATH) {
  let text;
  try {
    text = readFileSync(catalogPath, "utf8");
  } catch (error) {
    throw new Error(`Could not read the MultiCam catalog at ${catalogPath}: ${error.message}`);
  }
  let catalog;
  try {
    catalog = JSON.parse(text);
  } catch (error) {
    throw new Error(`Could not parse the MultiCam catalog at ${catalogPath}: ${error.message}`);
  }
  catalogEvents(catalog);
  catalogBoards(catalog);
  return catalog;
}

function normalizeCaseId(value) {
  if (typeof value !== "string" || !/^V\d{2}$/i.test(value.trim())) {
    throw new Error("caseId must be a case id such as V29.");
  }
  return value.trim().toUpperCase();
}

function normalizeActionName(value) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error("actionName must be the stored action name.");
  }
  return value.trim();
}

function catalogEvents(catalog) {
  const events = catalog?.action_wheel?.named_events;
  if (!Array.isArray(events)) {
    throw new Error("The MultiCam catalog has no action_wheel.named_events array.");
  }
  return events;
}

function catalogBoards(catalog) {
  if (!catalog || !Array.isArray(catalog.observation_boards)) {
    throw new Error("The MultiCam catalog has no observation_boards array.");
  }
  return catalog.observation_boards;
}

function classifyBoard(board, events, eventIds) {
  const direct = eventIds.has(board.eventId);
  const sharesInterval = events.some((event) => sameInterval(event, board));
  if (!direct && !sharesInterval) return null;
  return {
    relation: direct ? "same-event" : "same-interval-other-action",
    caseId: board.case,
    boardId: board.id,
    title: board.title,
    start: board.start,
    end: board.end,
    eventId: board.eventId,
    source: board.source,
    sourceStart: board.sourceStart,
    sourceEnd: board.sourceEnd,
    url: board.url,
  };
}

function sameInterval(event, board) {
  return sourceKey(event.video) === sourceKey(board.source)
    && Number(board.sourceStart) === Number(event.start)
    && Number(board.sourceEnd) === Number(event.end);
}

function intervalKey(event) {
  return `${sourceKey(event.video)}|${Number(event.start)}|${Number(event.end)}`;
}

function sourceKey(value) {
  if (typeof value !== "string") return "";
  const normalized = value.trim().replaceAll("\\", "/");
  if (normalized === "") return "";
  return normalized.split("/").pop();
}

function presentEvent(event) {
  return {
    id: event.id,
    actionName: event.action_name,
    caseId: event.v_id,
    start: event.start,
    end: event.end,
    region: event.region,
    video: event.video,
  };
}

function optionalText(value, name) {
  if (value == null) return "";
  if (typeof value !== "string") throw new Error(`${name} must be a string.`);
  return value.trim();
}

function locateRecord(catalog, caseId, boardId, eventId) {
  const board = boardId
    ? catalogBoards(catalog).find((item) => item.case === caseId && String(item.id) === boardId)
    : null;
  const event = eventId
    ? catalogEvents(catalog).find((item) => item.v_id === caseId && item.id === eventId)
    : null;
  if ((boardId && !board) || (eventId && !event)) {
    return {
      found: false,
      boardId: board?.id ?? (boardId || null),
      eventId: event?.id ?? (eventId || null),
    };
  }
  if (board && event) {
    return {
      found: true,
      boardId: board.id,
      eventId: event.id,
      title: board.title,
      source: sourceKey(board.source),
      start: Number(event.start),
      end: Number(event.end),
      sourceAgreed: sourceKey(board.source) === sourceKey(event.video),
      timesAgreed: timesClose(board.sourceStart, board.sourceEnd, event.start, event.end),
      eventAgreed: board.eventId === event.id,
    };
  }
  if (board) {
    return {
      found: true,
      boardId: board.id,
      eventId: board.eventId || null,
      title: board.title,
      source: sourceKey(board.source),
      start: Number(board.sourceStart),
      end: Number(board.sourceEnd),
      sourceAgreed: true,
      timesAgreed: true,
      eventAgreed: true,
    };
  }
  return {
    found: true,
    boardId: null,
    eventId: event.id,
    title: event.action_name,
    source: sourceKey(event.video),
    start: Number(event.start),
    end: Number(event.end),
    sourceAgreed: true,
    timesAgreed: true,
    eventAgreed: true,
  };
}

function describeLocated(catalog, caseId, located) {
  if (!located.found) {
    return {
      descriptionStatus: "record-not-found",
      applicableDescription: null,
      descriptionNote: "No observation record matched the given boardId or eventId.",
    };
  }
  if (!located.sourceAgreed || !located.timesAgreed || !located.eventAgreed) {
    return {
      descriptionStatus: "none",
      applicableDescription: null,
      descriptionNote: "The board and the event do not agree on source, time, or event id, so no case note is applied.",
    };
  }
  const statement = timedStatements(caseReadingNote(catalog, caseId))
    .find((item) => timesClose(item.start, item.end, located.start, located.end));
  if (!statement) {
    return {
      descriptionStatus: "none",
      applicableDescription: null,
      descriptionNote: "No case note matches this source interval. Do not reuse a description from another time. The action title does not name an operator. Do not infer that a person is positioning, placing, or holding the member.",
    };
  }
  return {
    descriptionStatus: "matched",
    applicableDescription: statement.text,
    descriptionNote: `This description applies only to ${located.source} ${located.start}–${located.end}.`,
  };
}

function caseRecord(catalog, caseId) {
  const cases = catalog?.cases;
  if (!Array.isArray(cases)) return null;
  return cases.find((item) => item?.id === caseId) || null;
}

function caseLabels(catalog, caseId) {
  const record = caseRecord(catalog, caseId);
  return {
    installationGroup: typeof record?.installation_group === "string" ? record.installation_group : "",
    sourceCaseMode: typeof record?.source_case_mode === "string" ? record.source_case_mode : "",
    caseHref: localCaseHref(record?.case_page, caseId),
  };
}

function localCaseHref(casePage, caseId) {
  if (typeof casePage === "string") {
    try {
      const url = new URL(casePage);
      if (url.hash) return `/index.html${url.hash}`;
    } catch {
      // The catalog page is only a link target. A missing URL still leaves the case id.
    }
  }
  return `/index.html#${caseId}`;
}

function caseReadingNote(catalog, caseId) {
  const record = caseRecord(catalog, caseId);
  return typeof record?.reading_note === "string" ? record.reading_note : "";
}

function timedStatements(note) {
  const statements = [];
  const pattern = /(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)\s*s\b/g;
  for (const match of note.matchAll(pattern)) {
    const from = sentenceStart(note, match.index);
    const to = sentenceEnd(note, match.index + match[0].length);
    statements.push({
      start: Number(match[1]),
      end: Number(match[2]),
      text: note.slice(from, to).trim(),
    });
  }
  return statements;
}

function sentenceStart(note, index) {
  const previous = Math.max(note.lastIndexOf(". ", index), note.lastIndexOf("。", index));
  return previous === -1 ? 0 : previous + (note[previous] === "。" ? 1 : 2);
}

function sentenceEnd(note, index) {
  const period = note.indexOf(".", index);
  const fullStop = note.indexOf("。", index);
  const next = [period, fullStop].filter((item) => item !== -1).sort((a, b) => a - b)[0];
  return next == null ? note.length : next + 1;
}

function timesClose(start, end, otherStart, otherEnd) {
  return Math.abs(Number(start) - Number(otherStart)) <= 0.05
    && Math.abs(Number(end) - Number(otherEnd)) <= 0.05;
}
