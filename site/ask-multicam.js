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

  function showIntro() {
    if (toggle.hidden) return;
    if (document.hidden) {
      document.addEventListener("visibilitychange", showIntro, { once: true });
      return;
    }
    const openDialog = document.querySelector("dialog[open]");
    if (openDialog) {
      openDialog.addEventListener("close", showIntro, { once: true });
      return;
    }
    const introKey = "ask-multicam-intro-seen";
    try {
      if (sessionStorage.getItem(introKey)) return;
      sessionStorage.setItem(introKey, "1");
    } catch {
      // The hint can still be used when session storage is unavailable.
    }

    const intro = document.createElement("div");
    intro.className = "ask-multicam-intro";
    const title = document.createElement("strong");
    title.textContent = "Ask about this page";
    const description = document.createElement("p");
    description.id = "ask-multicam-intro-text";
    description.textContent = "Compare cases or ask for evidence from the archive.";
    const dismissButton = document.createElement("button");
    dismissButton.type = "button";
    dismissButton.textContent = "×";
    dismissButton.setAttribute("aria-label", "Dismiss Ask MultiCam hint");
    intro.append(title, description, dismissButton);
    toggle.after(intro);
    toggle.setAttribute("aria-describedby", description.id);
    root.classList.add("show-intro");

    let autoDismiss;
    function dismiss() {
      clearTimeout(autoDismiss);
      root.removeEventListener("keydown", onEscape);
      toggle.removeEventListener("click", dismiss);
      toggle.removeAttribute("aria-describedby");
      root.classList.remove("show-intro");
      intro.remove();
    }

    function dismissAndFocusToggle() {
      dismiss();
      toggle.focus({ preventScroll: true });
    }

    function onEscape(event) {
      if (event.key === "Escape" && !event.defaultPrevented) dismissAndFocusToggle();
    }

    function scheduleDismiss() {
      clearTimeout(autoDismiss);
      autoDismiss = setTimeout(() => {
        if (!intro.matches(":hover, :focus-within")) dismiss();
      }, 6500);
    }

    toggle.addEventListener("click", dismiss);
    root.addEventListener("keydown", onEscape);
    dismissButton.addEventListener("click", dismissAndFocusToggle);
    intro.addEventListener("pointerleave", scheduleDismiss);
    intro.addEventListener("focusout", scheduleDismiss);
    scheduleDismiss();
  }

  toggle.addEventListener("click", () => choose(true));
  close.addEventListener("click", () => choose(false));
  applyOpen(storedOpen(), false);
  showIntro();
})();
