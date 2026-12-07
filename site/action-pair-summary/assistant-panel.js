(() => {
  const form = document.querySelector("#assistant-form");
  const messageInput = document.querySelector("#assistant-message");
  const pageNote = document.querySelector("#assistant-page");
  const pairNote = document.querySelector("#assistant-pair");
  const log = document.querySelector("#assistant-log");
  const caseFilter = document.querySelector("#case");
  const scopeFilter = document.querySelector("#scope");
  const searchInput = document.querySelector("#search");
  const submit = form.querySelector("button");
  const suggestions = document.createElement("div");
  suggestions.className = "ask-suggestions";
  suggestions.setAttribute("aria-label", "Suggested questions");
  form.before(suggestions);
  const questions = ["How many pairs have a name similarity of at least 70%?", "How many pairs have a name similarity of at least 80%?"];
  let conversationId = "";
  let busy = false;
  let lastCount = null;
  let selected = null;
  let chatRequests = 0;

  const scopeLabels = {
    cross: "No shared case",
    same: "At least one shared case",
    all: "All name pairs",
  };

  function pageFilters() {
    return {
      drawingCase: caseFilter.value || "all",
      pairScope: scopeFilter.value,
      surface: document.querySelector("#pair-scatter") ? "turning" : "summary",
      pairId: selected ? selected.id : "",
      search: searchInput ? searchInput.value.trim() : "",
      selectedCases: selected ? selected.cases.slice() : [],
      selectedNames: selected ? selected.names.slice() : [],
    };
  }

  function describePage() {
    const page = pageFilters();
    const caseLabel = page.drawingCase === "all" ? "All cases" : page.drawingCase;
    pageNote.textContent = `${caseLabel} · ${scopeLabels[page.pairScope]}`;
    if (pairNote) {
      pairNote.textContent = selected
        ? `${selected.cases[0]} ${selected.names[0]} · ${selected.cases[1]} ${selected.names[1]}`
        : "Choose an action pair.";
    }
    refreshSuggestions();
  }

  function refreshSuggestions() {
    const page = pageFilters();
    suggestions.replaceChildren();
    for (const text of questions) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.disabled = busy;
      button.addEventListener("click", () => send(text));
      suggestions.appendChild(button);
    }
    const samePage = lastCount
      && lastCount.drawingCase !== "all"
      && page.drawingCase === lastCount.drawingCase
      && page.pairScope === lastCount.pairScope;
    if (!samePage) return;
    const follow = document.createElement("button");
    follow.type = "button";
    follow.textContent = "Use these criteria across all cases";
    follow.disabled = busy;
    follow.addEventListener("click", () => send("Use these criteria across all cases"));
    suggestions.appendChild(follow);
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

  function renderReply(text) {
    const paragraph = document.createElement("p");
    text = text.replace(/\*\*/g, "");
    const pattern = /\[([^\]]+)\]\(([^)\s]+)\)/g;
    let last = 0;
    let match;
    while ((match = pattern.exec(text))) {
      paragraph.append(text.slice(last, match.index));
      const anchor = document.createElement("a");
      anchor.href = match[2];
      anchor.textContent = match[1];
      paragraph.append(anchor);
      last = match.index + match[0].length;
    }
    paragraph.append(text.slice(last));
    return paragraph;
  }

  function selectPair(pair) {
    selected = { id: pair.id, cases: pair.cases.slice(), names: pair.names.slice() };
    document.documentElement.dataset.askPair = pair.id;
    describePage();
    document.querySelectorAll("tr.is-ask-pair").forEach((row) => row.classList.remove("is-ask-pair"));
    document.querySelector(`[data-ask-pair="${pair.id}"]`)?.closest("tr")?.classList.add("is-ask-pair");
  }

  function clearPair(reason) {
    selected = null;
    delete document.documentElement.dataset.askPair;
    document.querySelectorAll("tr.is-ask-pair").forEach((row) => row.classList.remove("is-ask-pair"));
    describePage();
    if (reason && pairNote) pairNote.textContent = reason;
  }

  document.addEventListener("action-pair-selected", (event) => {
    if (event.detail?.pair) selectPair(event.detail.pair);
  });
  document.addEventListener("action-pair-displayed", (event) => {
    const ids = event.detail?.ids || [];
    if (selected && !ids.includes(selected.id)) clearPair("Choose an action pair. The previous pair is outside these filters.");
  });

  caseFilter.addEventListener("change", describePage);
  scopeFilter.addEventListener("change", describePage);
  const status = document.querySelector("#status");
  new MutationObserver(describePage).observe(caseFilter, { childList: true });
  if (status) new MutationObserver(describePage).observe(status, { childList: true, characterData: true, subtree: true });
  describePage();

  function isGreeting(text) {
    return /^(你好|您好|嗨|hi|hello|hey)[!！.。\s]*$/i.test(text.trim());
  }

  function isCount(text) {
    return /多少对|相似度至少|换成全站|沿用这些条件/.test(text);
  }

  function asksAboutPair(text) {
    const compact = text.trim().toLowerCase().replace(/[!！?？。.,，\s]+/g, "");
    if (["那这一对呢", "这一对呢", "那这一对", "这一对"].includes(compact)) return true;
    return /名字|名称|措辞|叫法|挺像|转角|角度|转|哪一段|哪一阶段|差几度|多少度|幅度差|起止/.test(text);
  }

  async function send(message) {
    const text = message.trim();
    if (busy || !text) return;
    if (!isGreeting(text) && !isCount(text) && asksAboutPair(text) && !selected) {
      addTurn("assistant-ask", text);
      addTurn("assistant-status", "Choose an action pair.");
      messageInput.value = "";
      return;
    }
    const page = pageFilters();
    const askedPair = selected ? { ...selected } : null;
    busy = true;
    submit.disabled = true;
    messageInput.disabled = true;
    refreshSuggestions();
    addTurn("assistant-ask", text);
    const pending = addTurn("assistant-status", isCount(text) ? "Counting…" : "Reading…");
    chatRequests += 1;
    document.documentElement.dataset.chatRequests = String(chatRequests);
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
      pending.appendChild(renderReply(payload.reply || ""));
      const calls = payload.toolCalls || [];
      const countCall = [...calls].reverse().find((item) => item.name === "count_action_name_pairs");
      const turningCall = [...calls].reverse().find((item) => item.name === "get_action_pair_turning");
      const details = countCall?.result?.details;
      if (countCall?.result?.isError) {
        const error = document.createElement("p");
        error.className = "assistant-error";
        error.textContent = countCall.result.text || "The count failed.";
        pending.appendChild(error);
      } else if (details) {
        const conditions = document.createElement("p");
        conditions.className = "assistant-conditions";
        conditions.textContent = `Tool: ${details.count} pairs · drawingCase ${details.drawingCase} · pairScope ${details.pairScope} · minScore ${details.minScore}`;
        pending.appendChild(conditions);
        lastCount = {
          drawingCase: details.drawingCase,
          pairScope: details.pairScope,
          minScore: details.minScore,
        };
      }
      const turning = turningCall?.result?.details;
      if (turning?.evidenceUrl && askedPair) {
        const evidence = document.createElement("p");
        const anchor = document.createElement("a");
        anchor.href = turning.evidenceUrl;
        anchor.textContent = `${askedPair.cases[0]} ${askedPair.names[0]} · ${askedPair.cases[1]} ${askedPair.names[1]}`;
        evidence.appendChild(anchor);
        pending.appendChild(evidence);
      }
      messageInput.value = "";
    } catch (error) {
      pending.textContent = error instanceof Error ? error.message : String(error);
      pending.classList.add("assistant-error");
    } finally {
      busy = false;
      submit.disabled = false;
      messageInput.disabled = false;
      refreshSuggestions();
      messageInput.focus();
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    send(messageInput.value);
  });
})();
