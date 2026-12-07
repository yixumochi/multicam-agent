import {
  continuationToken,
  observationBoardLink,
  observationTurn,
  readObservationChat,
  renderObservationReply,
  saveObservationChat,
} from "./observation-chat.js?v=continue-chat-2";

(() => {
  const form = document.querySelector("#assistant-form");
  const messageInput = document.querySelector("#assistant-message");
  const pageNote = document.querySelector("#assistant-page");
  const log = document.querySelector("#assistant-log");
  const submit = form.querySelector("button");
  const suggestions = document.createElement("div");
  suggestions.className = "ask-suggestions";
  suggestions.setAttribute("aria-label", "Suggested questions");
  form.before(suggestions);
  const questions = ["Who is doing what in this picture?", "What else was recorded in the same interval?"];
  let conversationId = "";
  let board = null;
  let busy = false;
  let evidence = [];
  const turns = [];
  let continueLink;

  function identity(value) {
    return `${value.caseId} · Board ${value.boardId} · ${value.title}`;
  }

  function refreshSuggestions() {
    suggestions.replaceChildren();
    if (!board) return;
    for (const text of questions) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.disabled = busy;
      button.addEventListener("click", () => send(text));
      suggestions.appendChild(button);
    }
    for (const item of evidence) {
      const link = document.createElement("a");
      link.href = item.hash;
      link.textContent = item.label;
      if (busy) link.classList.add("is-disabled");
      link.addEventListener("click", (event) => {
        event.preventDefault();
        if (busy) return;
        if (location.hash !== item.hash) location.hash = item.hash;
      });
      suggestions.appendChild(link);
    }
  }

  window.addEventListener("observation-board", (event) => {
    const next = event.detail;
    evidence = [];
    if (next?.missing || !next?.boardId || !next.caseId || !next.title) {
      board = null;
      pageNote.textContent = next?.missing ? "Board unavailable" : "Select a board first.";
      submit.disabled = true;
      refreshSuggestions();
      return;
    }
    board = next;
    pageNote.textContent = identity(next);
    submit.disabled = busy || messageInput.disabled;
    refreshSuggestions();
  });

  function pagePayload() {
    return {
      kind: "observation",
      caseId: board.caseId,
      boardId: board.boardId,
      title: board.title,
      start: board.start,
      end: board.end,
      source: board.source,
      sourceStart: board.sourceStart,
      sourceEnd: board.sourceEnd,
      eventId: board.eventId,
    };
  }

  function addTurn(className, text) {
    const block = document.createElement("div");
    block.className = `assistant-turn ${className}`;
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    block.appendChild(paragraph);
    log.appendChild(block);
    return block;
  }

  function offerContinuation(container, page) {
    continueLink?.remove();
    const token = continuationToken();
    const link = document.createElement("a");
    link.className = "assistant-continue";
    link.href = `/ask/index.html#continue=${token}`;
    link.textContent = "Continue in assistant";
    link.addEventListener("click", (event) => {
      if (busy) {
        event.preventDefault();
        return;
      }
      try {
        if (!readObservationChat(token)) saveObservationChat(token, { conversationId, page, turns });
      } catch {
        event.preventDefault();
        addTurn("assistant-error", "This browser could not save the conversation. You can continue on this board.");
      }
    });
    continueLink = link;
    container.appendChild(link);
  }

  function beginTurn(page, text) {
    const section = document.createElement("section");
    section.className = "assistant-turn";
    section.dataset.caseId = page.caseId;
    section.dataset.boardId = page.boardId;
    const stamp = document.createElement("p");
    stamp.className = "assistant-board";
    stamp.appendChild(observationBoardLink(page));
    section.appendChild(stamp);
    const ask = document.createElement("p");
    ask.className = "assistant-ask";
    ask.textContent = text;
    section.appendChild(ask);
    const pending = document.createElement("div");
    pending.className = "assistant-reply";
    pending.textContent = "Asking…";
    section.appendChild(pending);
    log.appendChild(section);
    return pending;
  }

  async function send(message) {
    const text = message.trim();
    if (busy || !text || !board) return;
    const page = pagePayload();
    busy = true;
    submit.disabled = true;
    messageInput.disabled = true;
    refreshSuggestions();
    const pending = beginTurn(page, text);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          message: text,
          page,
          ...(conversationId ? { conversationId } : {}),
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The assistant could not answer.");
      conversationId = payload.conversationId || conversationId;
      window.__multicamLastChat = payload;
      pending.replaceChildren();
      const turn = observationTurn(page, text, payload);
      renderObservationReply(pending, turn);
      if (conversationId) {
        turns.push(turn);
        offerContinuation(pending, page);
      }
      if (board && board.caseId === page.caseId && board.boardId === page.boardId) {
        evidence = turn.related.map((item) => ({
          hash: `#${item.caseId}/${item.boardId}`,
          label: `See board ${item.boardId} · ${item.title}`,
        }));
      }
      messageInput.value = "";
    } catch (error) {
      pending.textContent = error instanceof Error ? error.message : String(error);
      pending.classList.add("assistant-error");
    } finally {
      busy = false;
      messageInput.disabled = false;
      submit.disabled = !board;
      refreshSuggestions();
      messageInput.focus();
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    send(messageInput.value);
  });
})();
