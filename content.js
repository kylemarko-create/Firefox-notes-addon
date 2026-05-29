// Main script: creates and manages the notepad.

(function () {

  // Ask the background script for the tab ID and whether this is a fresh tab.
  // This is the entry point, everything else flows from the response.
  browser.runtime.sendMessage({ action: "getTabState" }).then(({ tabId, isFresh }) => {

    if (isFresh) {
      // If a brand new or duplicated tab, then clear any leftover storage for this tab ID
      clearTabStorage(tabId).then(() => restoreNotepads(tabId));
    } else {
      // When navigating within the same tab or refreshing within the tab, it restores existing notepads
      restoreNotepads(tabId);
    }

    // Message listener
    browser.runtime.onMessage.addListener((message) => {
      if (message.action === "toggleNotepad") {
        createNotepad(tabId);
      } else if (message.action === "clearThisTab") {
        removeAllNotepads(tabId);
      } else if (message.action === "clearAllTabs") {
        removeAllNotepads(tabId);
      }
    });

  }).catch(() => {
    // If the background script is unavailable such as when the extension reloded then do nothing
  });

  // Restore

  function restoreNotepads(tabId) {
    getSavedIds(tabId).then((ids) => {
      ids.forEach((id) => createNotepad(tabId, id));
    });
  }

  // Create

  function createNotepad(tabId, existingId) {
    const id = existingId || crypto.randomUUID();

    // Never create two notepads with the same ID on this page
    if (document.querySelector(`[data-notepad-id="${id}"]`)) return;

    const notepad = document.createElement("div");
    notepad.className = "firefox-sticky-notepad";
    notepad.dataset.notepadId = id;

    // Spawn centered; offset each additional notepad so they don't stack
    const existingCount = document.querySelectorAll(".firefox-sticky-notepad").length;
    const offset = existingCount * 28;
    notepad.style.left = "50%";
    notepad.style.top = "50%";
    notepad.style.transform = `translate(calc(-50% + ${offset}px), calc(-50% + ${offset}px))`;

    // Title bar
    const titleBar = document.createElement("div");
    titleBar.className = "notepad-titlebar";

    const title = document.createElement("span");
    title.className = "notepad-title";
    title.textContent = "📝 Notepad";

    const closeBtn = document.createElement("button");
    closeBtn.className = "notepad-close-btn";
    closeBtn.textContent = "✕";
    closeBtn.title = "Close notepad";
    closeBtn.addEventListener("click", () => removeNotepad(tabId, notepad, id));

    titleBar.appendChild(title);
    titleBar.appendChild(closeBtn);

    // Textarea — restore saved text if available
    const textarea = document.createElement("textarea");
    textarea.className = "notepad-textarea";
    textarea.placeholder = "Type your notes here...";

    const textKey = "tab_" + tabId + "_text_" + id;
    browser.storage.local.get(textKey).then((result) => {
      if (result[textKey] != null) textarea.value = result[textKey];
    });

    textarea.addEventListener("input", () => {
      browser.storage.local.set({ [textKey]: textarea.value });
    });

    notepad.appendChild(titleBar);
    notepad.appendChild(textarea);
    document.body.appendChild(notepad);

    // Save this notepad's ID
    saveId(tabId, id);

    // Drag + viewport clamping
    makeDraggable(notepad, titleBar);
    window.addEventListener("resize", () => clampToViewport(notepad));
  }

  // ── Remove ─────────────────────────────────────────────────────────────────

  function removeNotepad(tabId, notepad, id) {
    if (notepad && document.body.contains(notepad)) {
      document.body.removeChild(notepad);
    }
    browser.storage.local.remove("tab_" + tabId + "_text_" + id);
    removeId(tabId, id);
  }

  function removeAllNotepads(tabId) {
    document.querySelectorAll(".firefox-sticky-notepad").forEach((el) => {
      const id = el.dataset.notepadId;
      document.body.removeChild(el);
      browser.storage.local.remove("tab_" + tabId + "_text_" + id);
    });
    browser.storage.local.remove("tab_" + tabId + "_ids");
  }

  // ── storage.local helpers ──────────────────────────────────────────────────

  function getSavedIds(tabId) {
    const key = "tab_" + tabId + "_ids";
    return browser.storage.local.get(key).then((result) => {
      try {
        return JSON.parse(result[key] || "[]");
      } catch {
        return [];
      }
    });
  }

  function saveId(tabId, id) {
    getSavedIds(tabId).then((ids) => {
      if (!ids.includes(id)) {
        ids.push(id);
        browser.storage.local.set({ ["tab_" + tabId + "_ids"]: JSON.stringify(ids) });
      }
    });
  }

  function removeId(tabId, id) {
    getSavedIds(tabId).then((ids) => {
      const updated = ids.filter((i) => i !== id);
      browser.storage.local.set({ ["tab_" + tabId + "_ids"]: JSON.stringify(updated) });
    });
  }

  function clearTabStorage(tabId) {
    const prefix = "tab_" + tabId + "_";
    return browser.storage.local.get(null).then((all) => {
      const keys = Object.keys(all).filter((k) => k.startsWith(prefix));
      if (keys.length > 0) return browser.storage.local.remove(keys);
    });
  }

  // ── Drag logic ─────────────────────────────────────────────────────────────

  function makeDraggable(element, handle) {
    let isDragging = false;
    let startX, startY, startLeft, startTop;

    handle.addEventListener("mousedown", (e) => {
      if (e.target.classList.contains("notepad-close-btn")) return;

      // Clear transform FIRST so getBoundingClientRect reflects true position
      element.style.transform = "none";

      const rect = element.getBoundingClientRect();
      startLeft = rect.left;
      startTop = rect.top;

      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;

      element.style.left = startLeft + "px";
      element.style.top = startTop + "px";

      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);
      e.preventDefault();
    });

    function onMouseMove(e) {
      if (!isDragging) return;
      element.style.left = startLeft + (e.clientX - startX) + "px";
      element.style.top  = startTop  + (e.clientY - startY) + "px";
    }

    function onMouseUp() {
      isDragging = false;
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    }
  }

  // ── Viewport clamping on resize ────────────────────────────────────────────

  function clampToViewport(element) {
    element.style.transform = "none";
    const rect = element.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = rect.left;
    let top  = rect.top;

    if (left + rect.width < 60) left = 60 - rect.width;
    if (top < 0) top = 0;
    if (left > vw - 60) left = vw - 60;
    if (top > vh - 40) top = vh - 40;

    element.style.left = left + "px";
    element.style.top  = top  + "px";
  }

})();
