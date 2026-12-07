(() => {
  const form = document.querySelector("#assistant-form");
  const messageInput = document.querySelector("#assistant-message");
  const pageNote = document.querySelector("#assistant-page");
  const log = document.querySelector("#assistant-log");
  const submit = form.querySelector("button");
  const comparePage = Boolean(document.querySelector("#atlas[data-compare-page]"));
  const suggestions = document.createElement("div");
  suggestions.className = "ask-suggestions";
  suggestions.setAttribute("aria-label", "Suggested questions");
  form.before(suggestions);
  const questions = comparePage
    ? ["Which case has the larger overall assembly activity area?", "How different are their finished footprints?"]
    : [];
  let conversationId = "";
  let busy = false;
  let atlasSelected = [];

  function namedCases(text) {
    return [...new Set([...String(text).matchAll(/\bV\d{2}\b/gi)].map((item) => item[0].toUpperCase()))];
  }

  function pageSelection() {
    if (comparePage) {
      return {
        first: document.querySelector("#compare-first")?.value || "",
        second: document.querySelector("#compare-second")?.value || "",
      };
    }
    return { first: atlasSelected[0] || "", second: atlasSelected[1] || "" };
  }

  function pairFor(text) {
    const named = namedCases(text);
    if (named.length >= 2) return { first: named[0], second: named[1], source: "question" };
    const selected = pageSelection();
    return { first: selected.first, second: selected.second, source: "page" };
  }

  function statusText() {
    const selected = pageSelection();
    if (comparePage) {
      if (selected.first && selected.second) return `${selected.first} ↔ ${selected.second}`;
      if (selected.first || selected.second) return `Selected ${selected.first || selected.second}. Choose a second case to compare.`;
      return "Choose two cases.";
    }
    if (selected.first && selected.second) return `${selected.first} ↔ ${selected.second}`;
    if (selected.first) return `Selected ${selected.first}. Choose a second case to compare.`;
    return "Choose two cases or name them in your question.";
  }

  function renderStatus() {
    pageNote.textContent = statusText();
    refreshSuggestions();
  }

  function refreshSuggestions() {
    suggestions.replaceChildren();
    if (!comparePage) return;
    for (const text of questions) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.disabled = busy;
      button.addEventListener("click", () => send(text));
      suggestions.appendChild(button);
    }
  }

  function appendLinked(parent, text) {
    const pattern = /\[([^\]]+)\]\(([^)\s]+)\)/g;
    let cursor = 0;
    for (const match of text.matchAll(pattern)) {
      const [raw, label, href] = match;
      if (match.index > cursor) parent.appendChild(document.createTextNode(text.slice(cursor, match.index)));
      const link = document.createElement("a");
      link.href = href;
      link.textContent = label;
      parent.appendChild(link);
      cursor = match.index + raw.length;
    }
    if (cursor < text.length) parent.appendChild(document.createTextNode(text.slice(cursor)));
  }

  function addAnswer(text, pair) {
    const block = document.createElement("div");
    block.className = "assistant-turn";
    block.dataset.pair = `${pair.first}-${pair.second}`;
    const label = document.createElement("p");
    label.className = "assistant-pair";
    label.textContent = `${pair.first} ↔ ${pair.second}`;
    block.appendChild(label);
    const ask = document.createElement("p");
    ask.className = "assistant-ask";
    ask.textContent = text;
    block.appendChild(ask);
    return block;
  }

  function renderReply(container, text) {
    const plain = String(text || "").replace(/\r\n/g, "\n").replace(/\*\*([^*]+)\*\*/g, "$1");
    const blocks = plain.split(/\n+/).map((item) => item.trim()).filter(Boolean);
    for (const block of blocks) {
      const paragraph = document.createElement("p");
      appendLinked(paragraph, block);
      container.appendChild(paragraph);
    }
  }

  async function send(message) {
    const text = message.trim();
    if (busy || !text) return;
    const pair = pairFor(text);
    if (!pair.first || !pair.second || pair.first === pair.second) {
      const note = addAnswer(text, { first: pair.first || "?", second: pair.second || "?" });
      const hint = document.createElement("p");
      hint.className = "assistant-status";
      hint.textContent = pair.first && pair.first === pair.second
        ? "Choose two different cases."
        : pair.first
          ? `Selected ${pair.first}. Choose a second case to compare.`
          : "Choose two cases or name them in your question.";
      note.appendChild(hint);
      log.appendChild(note);
      messageInput.value = "";
      return;
    }
    const page = {
      kind: "spatial",
      surface: comparePage ? "compare" : "atlas",
      first: pageSelection().first,
      second: pageSelection().second,
    };
    busy = true;
    submit.disabled = true;
    messageInput.disabled = true;
    refreshSuggestions();
    const block = addAnswer(text, pair);
    const pending = document.createElement("p");
    pending.className = "assistant-status";
    pending.textContent = "Asking…";
    block.appendChild(pending);
    log.appendChild(block);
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
      pending.replaceChildren();
      renderReply(pending, payload.reply || "");
      const link = document.createElement("p");
      link.className = "assistant-source";
      const anchor = document.createElement("a");
      anchor.href = `compare.html?first=${encodeURIComponent(pair.first)}&second=${encodeURIComponent(pair.second)}`;
      anchor.textContent = `Compare ${pair.first} and ${pair.second}`;
      link.appendChild(anchor);
      pending.appendChild(link);
      const spatial = [...(payload.toolCalls || [])].reverse().find((item) => item.name === "compare_spatial_cases");
      if (spatial?.result?.isError) {
        const error = document.createElement("p");
        error.className = "assistant-error";
        error.textContent = spatial.result.text || "The spatial lookup failed.";
        pending.appendChild(error);
      }
      messageInput.value = "";
    } catch (error) {
      pending.textContent = error instanceof Error ? error.message : String(error);
      pending.classList.add("assistant-error");
    } finally {
      busy = false;
      messageInput.disabled = false;
      submit.disabled = false;
      refreshSuggestions();
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    send(messageInput.value);
  });
  document.addEventListener("atlas-case-selection", (event) => {
    atlasSelected = event.detail?.selected || [];
    renderStatus();
  });
  for (const id of ["compare-first", "compare-second"]) {
    document.querySelector(`#${id}`)?.addEventListener("change", renderStatus);
  }
  renderStatus();
  if (comparePage) {
    const watch = new MutationObserver(renderStatus);
    const content = document.querySelector("#atlas-content");
    if (content) watch.observe(content, { attributes: true, attributeFilter: ["hidden"] });
  }
})();
