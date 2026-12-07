import {
  observationBoardLink,
  observationTurn,
  renderObservationReply,
} from "../observation/observation-chat.js?v=continue-chat-2";
import { mergeChatTurns } from "./chat-history-store.js?v=ask-history-3";

export function startObservationContinuation({ form, input, log, submitButton, state, onUpdate, onRestart }) {
  const intro = document.querySelector(".design-intro");
  document.title = "Continue a board chat · MultiCam";
  document.querySelector(".site-header h1").textContent = "Ask MultiCam";
  document.querySelector(".design-page h1").textContent = "Continue a board chat";
  document.querySelector(".design-examples").remove();

  if (!state) {
    const link = document.createElement("a");
    link.href = "/observation/index.html";
    link.textContent = "return to observations";
    intro.replaceChildren("The original chat could not be found. Please ", link, " and start a new chat from the board.");
    form.hidden = true;
    return;
  }

  document.querySelector("#design-input-label").textContent = "Follow-up question";
  document.querySelector(".design-note").textContent = "The current observation board stays in context.";
  input.placeholder = "Ask a follow-up about this board";
  submitButton.textContent = "Send";
  log.classList.add("observation-chat-log");
  form.before(log);

  const notice = document.createElement("p");
  notice.className = "design-gap observation-chat-notice";
  notice.setAttribute("role", "status");
  const restartButton = document.createElement("button");
  restartButton.type = "button";
  restartButton.className = "chat-restart";
  restartButton.textContent = "Start a new board chat";
  form.before(notice, restartButton);
  restartButton.addEventListener("click", () => {
    if (busy) return;
    state = onRestart(state);
    pendingSnapshot = undefined;
    log.replaceChildren();
    update();
    input.focus();
  });

  let busy = false;
  let pendingSnapshot;
  renderHistory();
  update();
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (busy || state.restartReason || !question) return;

    busy = true;
    update();
    const reply = appendTurn(log, state.page, question);
    const section = reply.parentElement;
    reply.textContent = "Searching…";
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          message: question,
          page: state.page,
          ...(state.conversationId ? {
            conversationId: state.conversationId,
            requireExistingConversation: true,
          } : {}),
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        const restartReason = conversationRestartReason(response, payload);
        if (!restartReason) throw new Error(payload.error || "The assistant could not answer. Please try again.");
        reply.closest(".design-turn").remove();
        state.restartReason = restartReason;
        await onUpdate(state);
        return;
      }

      state.conversationId = payload.conversationId || state.conversationId;
      const turn = observationTurn(state.page, question, payload);
      reply.replaceChildren();
      renderObservationReply(reply, turn, true);
      state.turns.push(turn);
      await onUpdate(state);
      if (input.value.trim() === question) input.value = "";
    } catch (error) {
      reply.classList.add("assistant-error");
      reply.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      busy = false;
      if (pendingSnapshot) {
        const snapshot = pendingSnapshot;
        pendingSnapshot = undefined;
        sync(snapshot);
        if (reply.classList.contains("assistant-error") && !section.isConnected) log.append(section);
      } else {
        update();
      }
      if (state.restartReason) restartButton.focus();
      else input.focus();
    }
  });

  function renderHistory() {
    log.replaceChildren();
    for (const turn of state.turns) {
      renderObservationReply(appendTurn(log, turn.page, turn.question), turn, true);
    }
  }

  function sync(snapshot) {
    const lastSeen = pendingSnapshot ?? state;
    if (snapshot.id !== state.id || snapshot.updatedAt < (lastSeen.updatedAt ?? 0)) return;
    if (busy) {
      pendingSnapshot = snapshot;
      if (snapshot.restartReason) {
        state.restartReason ||= snapshot.restartReason;
        update();
      }
      return;
    }
    const turns = mergeChatTurns(snapshot.turns, state.turns);
    const transcriptChanged = turns.length !== state.turns.length || turns.some((turn, index) => (
      turn !== state.turns[index] && JSON.stringify(turn) !== JSON.stringify(state.turns[index])
    ));
    state = {
      ...snapshot,
      conversationId: snapshot.conversationId || state.conversationId,
      restartReason: snapshot.restartReason || state.restartReason,
      turns,
    };
    if (transcriptChanged) renderHistory();
    update();
  }

  function update() {
    const needsRestart = Boolean(state.restartReason);
    if (state.turns.length) {
      intro.textContent = "Continue asking about the current observation board.";
    } else {
      intro.replaceChildren("Source ", observationBoardLink(state.page, true));
    }
    notice.textContent = state.restartReason || "";
    notice.hidden = !needsRestart;
    restartButton.hidden = !needsRestart;
    restartButton.disabled = busy;
    input.disabled = needsRestart;
    submitButton.disabled = busy || needsRestart;
    submitButton.textContent = busy ? "Searching" : "Send";
  }

  return { sync };
}

function appendTurn(log, page, question) {
  const turn = document.createElement("section");
  turn.className = "design-turn";
  const source = document.createElement("p");
  source.className = "design-source";
  source.append("Source ", observationBoardLink(page, true));
  const ask = document.createElement("p");
  ask.className = "design-ask";
  ask.textContent = question;
  const reply = document.createElement("div");
  reply.className = "design-reply";
  turn.append(source, ask, reply);
  log.append(turn);
  return reply;
}

function conversationRestartReason(response, payload) {
  if (payload.code === "conversation_expired" || (response.status === 404 && payload.error === "Unknown conversationId")) {
    return "This conversation has expired. Start a new chat.";
  }
  if (payload.code === "conversation_source_mismatch") return "The source board for this conversation has changed. Start a new chat.";
  return "";
}
