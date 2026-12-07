import { mergeChatTurns } from "./chat-history-store.js?v=ask-history-3";

export function startDesign({ form, input, log, submitButton, state, onUpdate, onRestart }) {
  const waitNote = document.createElement("p");
  waitNote.className = "design-gap";
  waitNote.hidden = true;
  waitNote.setAttribute("role", "status");
  const restartButton = document.createElement("button");
  restartButton.type = "button";
  restartButton.textContent = "Start a new design chat";
  restartButton.hidden = true;
  const unansweredNote = document.createElement("div");
  unansweredNote.className = "design-gap";
  unansweredNote.hidden = true;
  const unansweredLabel = document.createElement("strong");
  unansweredLabel.textContent = "Unanswered questions";
  const unansweredList = document.createElement("ul");
  const recoverButton = document.createElement("button");
  recoverButton.type = "button";
  recoverButton.textContent = "Move to draft";
  unansweredNote.append(unansweredLabel, unansweredList, recoverButton);
  form.append(waitNote, restartButton, unansweredNote);
  const examples = document.querySelectorAll("[data-example]");
  const completedEntries = [];
  const unansweredQuestions = new Set();
  let busy = false;
  let queued = "";
  let pendingSnapshot = null;

  renderSavedTurns();
  if (state.restartReason) showRestart();

  restartButton.addEventListener("click", () => {
    if (busy) return;
    state = onRestart(state);
    completedEntries.length = 0;
    pendingSnapshot = null;
    queued = "";
    log.replaceChildren();
    clearUnansweredQuestions();
    waitNote.hidden = true;
    restartButton.hidden = true;
    input.disabled = false;
    submitButton.disabled = false;
    examples.forEach((button) => { button.disabled = false; });
    input.focus();
  });

  recoverButton.addEventListener("click", () => {
    const missing = [...unansweredQuestions].filter((question) => question !== input.value.trim());
    if (missing.length) input.value = [input.value, ...missing].filter(Boolean).join("\n\n");
    clearUnansweredQuestions();
    if (input.disabled) restartButton.focus();
    else input.focus();
  });

  examples.forEach((button) => {
    button.addEventListener("click", () => {
      input.value = button.dataset.example;
      input.focus();
    });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || state.restartReason) return;
    if (busy) {
      queued = text;
      waitNote.hidden = false;
      waitNote.textContent = "The previous search is running. This question will be sent once when it finishes.";
      submitButton.textContent = "Waiting for previous search";
      return;
    }
    send(text);
  });

  function sync(snapshot) {
    if (snapshot.id !== state.id) return;
    if (snapshot.restartReason && !state.restartReason) {
      state.restartReason = snapshot.restartReason;
      showRestart();
    }
    if (busy) pendingSnapshot = snapshot;
    else applySnapshot(snapshot);
  }

  function applySnapshot(snapshot) {
    const turns = mergeChatTurns(snapshot.turns, state.turns);
    const conversationId = snapshot.conversationId || state.conversationId;
    if (conversationId === state.conversationId && JSON.stringify(turns) === JSON.stringify(state.turns)) return;
    state.turns = turns;
    state.conversationId = conversationId;
    renderSavedTurns();
  }

  function renderSavedTurns() {
    for (const { ask, reply } of completedEntries) {
      ask.remove();
      reply.remove();
    }
    completedEntries.length = 0;
    const savedLog = document.createDocumentFragment();
    for (const turn of state.turns) {
      const entry = appendTurn(turn.question, savedLog);
      renderTurn(entry.reply, turn);
      completedEntries.push(entry);
    }
    log.prepend(savedLog);
  }

  function showRestart() {
    waitNote.textContent = state.restartReason;
    waitNote.hidden = false;
    restartButton.hidden = false;
    restartButton.disabled = busy;
    input.disabled = true;
    submitButton.disabled = true;
    examples.forEach((button) => { button.disabled = true; });
  }

  function keepUnansweredQuestion(question) {
    if (!input.value.trim()) {
      input.value = question;
    } else if (input.value.trim() !== question && !unansweredQuestions.has(question)) {
      unansweredQuestions.add(question);
      const item = document.createElement("li");
      item.textContent = question;
      unansweredList.append(item);
      unansweredNote.hidden = false;
    }
  }

  function clearUnansweredQuestions() {
    unansweredQuestions.clear();
    unansweredList.replaceChildren();
    unansweredNote.hidden = true;
  }

  function appendTurn(question, destination = log) {
    const ask = document.createElement("p");
    ask.className = "design-ask";
    ask.textContent = question;
    const reply = document.createElement("div");
    reply.className = "design-reply";
    destination.append(ask, reply);
    return { ask, reply };
  }

  function renderTurn(container, turn) {
    container.replaceChildren();
    renderAnswer(container, turn.reply, turn.details);
    if (turn.details) renderDetails(container, turn.details);
    container.dataset.conversationId = state.conversationId;
    container.dataset.skill = turn.skillSelected ? "on" : "off";
  }

  async function send(text) {
    busy = true;
    submitButton.textContent = "Searching";
    waitNote.hidden = true;
    const entry = appendTurn(text);
    const { ask, reply } = entry;
    reply.textContent = "Searching…";
    if (input.value.trim() === text) input.value = "";
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          message: text,
          page: { kind: "design", surface: "assistant" },
          ...(state.conversationId ? { conversationId: state.conversationId } : {}),
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        if (payload.code === "conversation_expired" || (response.status === 404 && payload.error === "Unknown conversationId")) {
          state.restartReason = "This conversation has expired. Start a new chat.";
          ask.remove();
          reply.remove();
          keepUnansweredQuestion(text);
          await onUpdate(state);
          return;
        }
        throw new Error(payload.error || "The assistant could not answer.");
      }
      state.conversationId = payload.conversationId || state.conversationId;
      const call = (payload.toolCalls || []).findLast((item) => item.name === "find_design_references");
      const turn = {
        question: text,
        reply: payload.reply || "",
        details: call?.result?.details,
        skillSelected: Boolean(payload.designReferenceSkillSelected),
        requestId: payload.skillTrace?.requestId,
      };
      if (Number.isSafeInteger(payload.turnSequence) && payload.turnSequence > 0) turn.turnSequence = payload.turnSequence;
      renderTurn(reply, turn);
      completedEntries.push(entry);
      state.turns.push(turn);
      await onUpdate(state);
    } catch (error) {
      reply.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      busy = false;
      if (pendingSnapshot) {
        applySnapshot(pendingSnapshot);
        pendingSnapshot = null;
      }
      submitButton.textContent = "Search";
      waitNote.hidden = true;
      const next = queued;
      queued = "";
      if (state.restartReason) {
        showRestart();
        restartButton.focus();
      } else if (next) send(next);
      else input.focus();
    }
  }

  return { sync };

  function sharedLines(details) {
    const lines = [];
    for (const reference of details?.references || []) {
      if (reference.groupNote) lines.push(reference.groupNote);
      for (const item of reference.judgments || []) lines.push(item.line);
      if (reference.titleLimit) lines.push(reference.titleLimit);
    }
    return lines;
  }

  function renderAnswer(container, text, details) {
    if (details?.conclusion) {
      const block = document.createElement("section");
      const label = document.createElement("p");
      label.className = "design-label";
      label.textContent = "Answer";
      const paragraph = document.createElement("p");
      paragraph.textContent = details.conclusion;
      block.append(label, paragraph);
      container.append(block);
      return;
    }
    const lines = sharedLines(details);
    if (lines.length) {
      const block = document.createElement("section");
      const label = document.createElement("p");
      label.className = "design-label";
      label.textContent = "Answer";
      block.append(label);
      for (const line of lines) {
        const paragraph = document.createElement("p");
        paragraph.textContent = line;
        block.append(paragraph);
      }
      container.append(block);
      const suggestion = text.replace(/\*\*/g, "").split(/(?:给下一版草图|Sketch suggestion)[:：]?/i)[1]?.trim() || "";
      if (suggestion) {
        const sketch = document.createElement("section");
        const sketchLabel = document.createElement("p");
        sketchLabel.className = "design-label";
        sketchLabel.textContent = "Sketch suggestion for a new design";
        sketch.append(sketchLabel, paragraphWithLinks(suggestion));
        container.append(sketch);
      }
      return;
    }
    const cleaned = text.replace(/\*\*/g, "");
    const sketch = cleaned.split(/(?:给下一版草图|Sketch suggestion)[:：]?/i);
    const observation = sketch[0].replace(/案例观察[:：]?/, "").trim();
    const suggestion = sketch[1]?.trim() || "";
    if (observation) {
      const block = document.createElement("section");
      const label = document.createElement("p");
      label.className = "design-label";
      label.textContent = "Answer";
      block.append(label, paragraphWithLinks(observation));
      container.append(block);
    }
    if (suggestion) {
      const block = document.createElement("section");
      const label = document.createElement("p");
      label.className = "design-label";
      label.textContent = "Sketch suggestion for a new design";
      block.append(label, paragraphWithLinks(suggestion));
      container.append(block);
    }
  }

  function renderDetails(container, details) {
    if (details.status === "read-error") {
      const note = document.createElement("p");
      note.className = "design-gap";
      note.textContent = "Search failed";
      container.append(note);
    }
    if (details.question && details.status === "clarify") {
      const note = document.createElement("p");
      note.className = "design-gap";
      note.textContent = details.question;
      container.append(note);
    }
    for (const gap of (details.conclusion ? [] : details.gaps || [])) {
      const note = document.createElement("p");
      note.className = "design-gap";
      note.textContent = gap;
      container.append(note);
    }
    for (const reference of details.references || []) {
      const card = document.createElement("article");
      card.className = "design-card";
      const referenceLinks = reference.links || [];
      const imageLink = referenceLinks.find((link) => webUrl(link.thumbnail));
      if (imageLink) {
        const image = document.createElement("img");
        image.src = webUrl(imageLink.thumbnail);
        image.alt = `${reference.caseId} ${imageLink.title || ""}`;
        card.append(image);
      }
      const copy = document.createElement("div");
      const title = document.createElement("h2");
      title.textContent = reference.caseId;
      copy.append(title);
      if (reference.groupNote) {
        const groups = document.createElement("p");
        groups.textContent = reference.groupNote;
        copy.append(groups);
      }
      if (details.conclusion && reference.evidence) {
        const basis = document.createElement("p");
        basis.className = "design-label";
        basis.textContent = "Evidence";
        const basisText = document.createElement("p");
        basisText.textContent = reference.evidence;
        copy.append(basis, basisText);
        copy.append(renderReferenceLinks(referenceLinks));
        card.append(copy);
        container.append(card);
        continue;
      }
      const judgments = reference.judgments || [];
      const supported = judgments.filter((item) => item.state === "supported");
      const withheld = judgments.filter((item) => item.state !== "supported");
      const basis = document.createElement("p");
      basis.className = "design-label";
      basis.textContent = "What the record supports";
      copy.append(basis);
      for (const item of (supported.length ? supported : [{ line: reference.canBorrow || reference.matchBasis }])) {
        const basisText = document.createElement("p");
        basisText.textContent = item.line;
        copy.append(basisText);
      }
      if (reference.titleLimit) {
        const limit = document.createElement("p");
        limit.textContent = reference.titleLimit;
        copy.append(limit);
      }
      if (withheld.length || (!judgments.length && reference.doesNotSay)) {
        const missingLabel = document.createElement("p");
        missingLabel.className = "design-label";
        missingLabel.textContent = "What the record does not establish";
        copy.append(missingLabel);
        const missingLines = withheld.length ? withheld : [{ line: reference.doesNotSay }];
        for (const item of missingLines) {
          const missingText = document.createElement("p");
          missingText.textContent = item.line;
          copy.append(missingText);
        }
      }
      const observed = document.createElement("p");
      observed.className = "design-label";
      observed.textContent = "Observations from the record";
      copy.append(observed);
      for (const fact of reference.supportedFacts || []) {
        const line = document.createElement("p");
        line.textContent = fact;
        copy.append(line);
      }
      copy.append(renderReferenceLinks(referenceLinks));
      card.append(copy);
      container.append(card);
    }
  }

  function renderReferenceLinks(references) {
    const links = document.createElement("div");
    links.className = "design-links";
    for (const link of references) {
      const label = link.boardId ? `${link.label} · Board ${link.boardId} ${link.title}` : `${link.label}${link.title ? ` · ${link.title}` : ""}`;
      links.append(linkedText(link.url, label));
    }
    return links;
  }

  function webUrl(value) {
    if (typeof value !== "string" || !value.trim()) return null;
    try {
      const url = new URL(value, location.href);
      return url.protocol === "https:" || url.protocol === "http:" ? value : null;
    } catch {
      return null;
    }
  }

  function linkedText(value, label) {
    const url = webUrl(value);
    if (!url) return document.createTextNode(label);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener";
    anchor.textContent = label;
    return anchor;
  }

  function paragraphWithLinks(text) {
    const paragraph = document.createElement("p");
    const pattern = /\[([^\]]+)\]\(([^)\s]+)\)/g;
    let last = 0;
    let match;
    while ((match = pattern.exec(text))) {
      paragraph.append(text.slice(last, match.index));
      paragraph.append(linkedText(match[2], match[1]));
      last = match.index + match[0].length;
    }
    paragraph.append(text.slice(last));
    return paragraph;
  }
}
