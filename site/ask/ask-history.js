import { createChatId, getChat, isChatStorageEvent, listChats, saveChat, setChatArchived } from "./chat-history-store.js?v=release-1";
import { startDesign } from "./design-references.js?v=ask-history-4";
import { startObservationContinuation } from "./observation-continuation.js?v=ask-history-3";
import { readObservationChat, saveObservationChat } from "../observation/observation-chat.js?v=continue-chat-2";

const askPath = "/ask/index.html";
const params = new URLSearchParams(location.search);
const selectedId = params.get("chat");
const restartId = params.get("from");
const handoffToken = new URLSearchParams(location.hash.slice(1)).get("continue");
const list = document.querySelector("#chat-history-list");
const status = document.querySelector("#chat-history-status");
const archive = document.querySelector("#chat-archive");
const archiveList = document.querySelector("#chat-archive-list");
const memory = document.querySelector("#assistant-memory-context");
const form = document.querySelector("#design-form");
const controls = {
  form,
  input: document.querySelector("#design-message"),
  log: document.querySelector("#design-log"),
  submitButton: form.querySelector("button[type='submit']"),
};
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
let activeId = "";
let currentId = "";
let storageMessage = "";
let view;
let currentChat;

const selected = readSaved(selectedId);
const restartFrom = readSaved(restartId);
const imported = !selectedId && !restartId && handoffToken !== null ? readHandoff(handoffToken) : null;
const observation = selected?.kind === "observation" ? selected
  : restartFrom?.kind === "observation" ? newChat("observation", restartFrom.page)
    : imported;

if (observation || (!selectedId && !restartId && handoffToken !== null)) {
  currentChat = observation;
  currentId = observation?.id ?? "";
  if (selected) activeId = selected.id;
  view = startObservationContinuation({ ...controls, state: observation, onUpdate: persist, onRestart: restartObservation });
  if (imported) void persist(imported);
} else {
  if ((selectedId && !selected) || (restartId && !restartFrom)) {
    const note = document.createElement("p");
    note.className = "design-gap";
    note.setAttribute("role", "status");
    note.textContent = "This conversation could not be found in this browser.";
    document.querySelector(".design-intro").after(note);
  }
  const state = selected?.kind === "design" ? selected : newChat("design");
  currentChat = state;
  currentId = state.id;
  if (selected) activeId = selected.id;
  view = startDesign({ ...controls, state, onUpdate: persist, onRestart: restartDesign });
}

renderHistory();
window.addEventListener("storage", (event) => {
  if (!isChatStorageEvent(event)) return;
  if (isChatStorageEvent(event, currentId)) refreshOpenChat();
  renderHistory();
});
window.addEventListener("pageshow", (event) => {
  if (!event.persisted) return;
  refreshOpenChat();
  renderHistory();
});

function newChat(kind, page) {
  return { id: createChatId(), kind, conversationId: "", turns: [], ...(page ? { page } : {}) };
}

function chatUrl(key, id) {
  return `${askPath}?${new URLSearchParams({ [key]: id })}`;
}

function readSaved(id) {
  if (!id) return null;
  try {
    return getChat(id);
  } catch {
    storageMessage = "Chat history could not be read in this browser.";
    return null;
  }
}

function readHandoff(token) {
  const saved = readSaved(token);
  if (saved?.kind === "observation") return saved;
  const handoff = readObservationChat(token);
  if (!handoff) return null;
  return { ...handoff, id: token, kind: "observation" };
}

function restartObservation(previous) {
  const fresh = newChat("observation", previous.page);
  if (readSaved(previous.id)) history.replaceState(null, "", chatUrl("from", previous.id));
  currentId = fresh.id;
  currentChat = fresh;
  activeId = "";
  renderHistory();
  return fresh;
}

function restartDesign() {
  const fresh = newChat("design");
  history.replaceState(null, "", askPath);
  currentId = fresh.id;
  currentChat = fresh;
  activeId = "";
  renderHistory();
  return fresh;
}

async function persist(state) {
  if (!state.turns.length) return;
  if (state.id === currentId) currentChat = state;
  if (handoffToken !== null && state.id === handoffToken && state.kind === "observation") {
    try {
      saveObservationChat(handoffToken, state);
    } catch {
      // Browser history is stored separately from the original tab handoff.
    }
  }
  try {
    const saved = await saveChat(state);
    if (saved.id === currentId) {
      activeId = saved.id;
      const url = chatUrl("chat", saved.id);
      if (`${location.pathname}${location.search}${location.hash}` !== url) history.replaceState(null, "", url);
      storageMessage = "";
      refreshOpenChat(saved);
    }
  } catch {
    storageMessage = "Chat history could not be saved. You can still read the conversation on this page.";
  }
  renderHistory();
}

function refreshOpenChat(fallback) {
  const snapshot = readSaved(currentId) ?? fallback;
  if (snapshot) {
    currentChat = snapshot;
    view?.sync(snapshot);
  }
}

function renderHistory() {
  let records = [];
  let message = storageMessage;
  try {
    records = listChats();
  } catch {
    message ||= "Chat history could not be read in this browser.";
  }
  status.textContent = message || (records.length ? "" : "Answered conversations are saved in this browser.");
  status.hidden = !status.textContent;
  const archived = records.filter((record) => record.archived);
  list.replaceChildren(...records.filter((record) => !record.archived).map(historyItem));
  archive.hidden = !archived.length;
  archiveList.replaceChildren(...archived.map(historyItem));
  const count = currentChat?.turns.length ?? 0;
  const scope = currentChat?.kind === "observation"
    ? `${currentChat.page.caseId} · Board ${currentChat.page.boardId}` : "Design reference chat";
  memory.textContent = `${scope}. ${count} recorded ${count === 1 ? "turn" : "turns"}.`;
}

function historyItem(record) {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.href = chatUrl("chat", record.id);
  if (record.id === activeId) link.setAttribute("aria-current", "page");
  const title = document.createElement("span");
  title.className = "chat-history-title";
  title.textContent = record.title;
  const context = document.createElement("span");
  context.className = "chat-history-context";
  const kind = record.kind === "observation" ? `${record.page.caseId} · Board ${record.page.boardId}` : "Design references";
  const date = document.createElement("time");
  const updated = new Date(record.updatedAt);
  date.dateTime = updated.toISOString();
  date.textContent = dateFormat.format(updated);
  context.append(kind, " · ", date);
  link.append(title, context);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "chat-archive-button";
  button.textContent = record.archived ? "Restore" : "Archive";
  button.setAttribute("aria-label", `${button.textContent} ${record.title}`);
  button.addEventListener("click", async () => {
    try {
      await setChatArchived(record.id, !record.archived);
    } catch {
      storageMessage = "This conversation could not be moved.";
    }
    renderHistory();
  });
  item.append(link, button);
  return item;
}
