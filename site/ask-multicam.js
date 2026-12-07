(() => {
  const root = document.querySelector("#assistant-panel");
  if (!root) return;
  const toggle = root.querySelector(".ask-multicam-toggle");
  const close = root.querySelector(".ask-multicam-close");
  const body = root.querySelector(".ask-multicam-body");
  const input = root.querySelector("#assistant-message");
  const storageKey = "ask-multicam-open";
  const notice = document.createElement("p");
  notice.className = "ask-multicam-save";
  notice.hidden = true;
  notice.setAttribute("role", "status");
  toggle.before(notice);

  function applyOpen(open, focus) {
    root.classList.toggle("is-open", open);
    body.hidden = !open;
    toggle.hidden = open;
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (open && focus) input.focus();
    if (open) {
      const sheet = document.getElementById("board");
      if (sheet && !sheet.hidden && window.matchMedia("(max-width: 760px)").matches) {
        sheet.style.scrollMarginBottom = "46vh";
        requestAnimationFrame(() => sheet.scrollIntoView({ block: "start" }));
      }
    }
  }

  function storedOpen() {
    try {
      return localStorage.getItem(storageKey) === "expanded";
    } catch {
      return false;
    }
  }

  function showUnsaved() {
    notice.textContent = "Preference not saved";
    notice.hidden = false;
  }

  function hideUnsaved() {
    notice.hidden = true;
    notice.textContent = "";
  }

  function choose(open) {
    try {
      localStorage.setItem(storageKey, open ? "expanded" : "collapsed");
    } catch {
      showUnsaved();
      return;
    }
    hideUnsaved();
    applyOpen(open, open);
  }

  toggle.addEventListener("click", () => choose(true));
  close.addEventListener("click", () => choose(false));
  applyOpen(storedOpen(), false);
})();
