(() => {
  const form = document.querySelector("#assistant-form");
  const messageInput = document.querySelector("#assistant-message");
  const log = document.querySelector("#assistant-log");
  const submit = form.querySelector("button");
  const storageKey = "home-assistant-turns";
  let conversationId = "";
  let busy = false;

  function boardHash(value) {
    const match = String(value).match(/#(V\d{2}\/\d+)/);
    return match ? `#${match[1]}` : "";
  }

  function appendLinked(parent, text) {
    const pattern = /\[([^\]]+)\]\(([^)\s]+)\)|https?:\/\/[^\s)]+|#V\d{2}\/\d+/g;
    let cursor = 0;
    for (const match of text.matchAll(pattern)) {
      if (match.index > cursor) parent.appendChild(document.createTextNode(text.slice(cursor, match.index)));
      const raw = match[0];
      const target = String(match[2] || raw).replace(/\\/g, "");
      const hash = boardHash(target);
      const label = match[1] || hash || raw;
      const link = document.createElement("a");
      if (hash && target.startsWith("#")) link.href = `/observation/index.html${hash}`;
      else if (target.startsWith("/") || target.startsWith("http")) link.href = target;
      else if (hash) link.href = `/observation/index.html${hash}`;
      else link.href = target;
      link.textContent = label;
      parent.appendChild(link);
      cursor = match.index + raw.length;
    }
    if (cursor < text.length) parent.appendChild(document.createTextNode(text.slice(cursor)));
  }

  function renderReply(container, text) {
    const plain = String(text || "").replace(/\r\n/g, "\n").replace(/\*\*([^*]+)\*\*/g, "$1");
    const blocks = plain.split(/\n+/).map((item) => item.replace(/^\s*[-*]\s+/, "").trim()).filter(Boolean);
    for (const block of blocks) {
      const paragraph = document.createElement("p");
      appendLinked(paragraph, block);
      container.appendChild(paragraph);
    }
  }

  function remember(turns) {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(turns));
    } catch {
      // The visible answer remains on this page even if the browser refuses storage.
    }
  }

  function storedTurns() {
    try {
      const parsed = JSON.parse(sessionStorage.getItem(storageKey) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function addEvidenceLink(container, href, label) {
    if (!href || !label) return;
    const link = document.createElement("a");
    link.href = href;
    const already = [...container.querySelectorAll("a")].some((item) => item.href === link.href && item.textContent === label);
    if (already) return;
    const paragraph = document.createElement("p");
    link.textContent = label;
    paragraph.appendChild(link);
    container.appendChild(paragraph);
  }

  function appendEvidence(container, calls) {
    for (const call of calls || []) {
      if (call.name !== "lookup_case_action" || call.result?.isError) continue;
      const details = call.result?.details;
      if (!details) continue;
      const located = details.located;
      const boardHref = located?.boardId ? `/observation/index.html#${details.caseId}/${located.boardId}` : "";
      const linked = new Set([...container.querySelectorAll("a")].map((item) => item.href));
      const same = (href) => {
        const probe = document.createElement("a");
        probe.href = href;
        return linked.has(probe.href);
      };
      if (details.caseHref && !same(details.caseHref)) addEvidenceLink(container, details.caseHref, details.caseId);
      if (boardHref && !same(boardHref)) {
        const board = (details.boards || []).find((item) => String(item.boardId) === String(located.boardId));
        addEvidenceLink(container, boardHref, `Board ${located.boardId} ${board?.title || details.actionName}`);
      }
    }
  }

  function showTurn(turn) {
    const section = document.createElement("section");
    section.className = "assistant-turn";
    const ask = document.createElement("p");
    ask.className = "assistant-ask";
    ask.textContent = turn.question;
    section.appendChild(ask);
    const reply = document.createElement("div");
    reply.className = "assistant-reply";
    renderReply(reply, turn.reply);
    appendEvidence(reply, turn.toolCalls);
    section.appendChild(reply);
    log.appendChild(section);
  }

  const turns = storedTurns();
  for (const turn of turns) showTurn(turn);

  async function send(message) {
    const text = message.trim();
    if (busy || !text) return;
    busy = true;
    submit.disabled = true;
    messageInput.disabled = true;
    const section = document.createElement("section");
    section.className = "assistant-turn";
    const ask = document.createElement("p");
    ask.className = "assistant-ask";
    ask.textContent = text;
    section.appendChild(ask);
    const pending = document.createElement("div");
    pending.className = "assistant-reply";
    pending.textContent = "Asking…";
    section.appendChild(pending);
    log.appendChild(section);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          message: text,
          page: { kind: "home", surface: "home" },
          ...(conversationId ? { conversationId } : {}),
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The assistant could not answer.");
      conversationId = payload.conversationId || conversationId;
      window.__multicamLastChat = payload;
      pending.replaceChildren();
      renderReply(pending, payload.reply || "");
      appendEvidence(pending, payload.toolCalls || []);
      turns.push({ question: text, reply: payload.reply || "", toolCalls: payload.toolCalls || [] });
      remember(turns);
      messageInput.value = "";
    } catch (error) {
      pending.textContent = error instanceof Error ? error.message : String(error);
      pending.classList.add("assistant-error");
    } finally {
      busy = false;
      messageInput.disabled = false;
      submit.disabled = false;
      messageInput.focus();
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    send(messageInput.value);
  });
})();
