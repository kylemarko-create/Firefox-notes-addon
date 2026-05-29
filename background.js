// background.js
// Listens for the toolbar icon click and then sends a message to the main script

// ── Track which tabs are brand-new (not navigations within an existing tab) ──
// When a tab is created fresh (new tab, duplicate, ctrl+click link), we mark it.
// The content script asks us on load whether it should restore or start clean.
const freshTabs = new Set();

browser.tabs.onCreated.addListener((tab) => {
  freshTabs.add(tab.id);
});

// Clean up storage when a tab is closed
browser.tabs.onRemoved.addListener((tabId) => {
  freshTabs.delete(tabId);
  // Remove all notepad data for this tab from local storage
  const prefix = "tab_" + tabId + "_";
  browser.storage.local.get(null).then((all) => {
    const keysToRemove = Object.keys(all).filter((k) => k.startsWith(prefix));
    if (keysToRemove.length > 0) {
      browser.storage.local.remove(keysToRemove);
    }
  });
});

// ── Toolbar icon click ────────────────────────────────────────────────────────
browser.browserAction.onClicked.addListener((tab) => {
  browser.tabs.sendMessage(tab.id, { action: "toggleNotepad" });
});

// ── Content script asks: should I restore notepads or start fresh? ────────────
browser.runtime.onMessage.addListener((message, sender) => {
  if (message.action === "getTabState") {
    const tabId = sender.tab.id;
    const isFresh = freshTabs.has(tabId);
    // Once we've answered, the tab is no longer "fresh" for future navigations
    freshTabs.delete(tabId);
    return Promise.resolve({ tabId, isFresh });
  }
});

// ── Context menu ──────────────────────────────────────────────────────────────

browser.runtime.onInstalled.addListener(() => {
  browser.contextMenus.create({
    id: "clearThisTab",
    title: "Remove all notepads on this page",
    contexts: ["browser_action"]
  });

  browser.contextMenus.create({
    id: "clearAllTabs",
    title: "Remove all notepads on all tabs",
    contexts: ["browser_action"]
  });
});

browser.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "clearThisTab") {
    browser.tabs.sendMessage(tab.id, { action: "clearThisTab" });

  } else if (info.menuItemId === "clearAllTabs") {
    const allTabs = await browser.tabs.query({});
    allTabs.forEach((t) => {
      browser.tabs.sendMessage(t.id, { action: "clearAllTabs" }).catch(() => {
        // Ignore tabs where the content script isn't running (e.g. about:blank)
      });
    });
  }
});
