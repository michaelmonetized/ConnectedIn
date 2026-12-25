(() => {
  if (globalThis.__connectedInLoaded) {
    return;
  }
  globalThis.__connectedInLoaded = true;

  const DEFAULT_DELAY_MS = 500;
  const MIN_DELAY_MS = 100;
  const MAX_DELAY_MS = 5000;
  const STATS_PERSIST_INTERVAL_MS = 1000;

  let isRunning = false;
  let clickCount = 0;
  let lastRemaining = 0;
  let lastPersistTime = 0;
  let dirtyStats = false;
  let activeTimerId = null;
  let pendingButtons = null;

  function persistStats(force = false) {
    if (!force && !dirtyStats) {
      return;
    }
    const now = Date.now();
    if (!force && now - lastPersistTime < STATS_PERSIST_INTERVAL_MS) {
      return;
    }
    lastPersistTime = now;
    dirtyStats = false;
    chrome.storage.local.set({
      clicked: clickCount,
      remaining: lastRemaining
    });
  }

  function sanitizeDelay(delay) {
    const parsed = Number(delay);
    if (!Number.isFinite(parsed) || parsed < MIN_DELAY_MS || parsed > MAX_DELAY_MS) {
      return DEFAULT_DELAY_MS;
    }
    return parsed;
  }

  function isConnectButton(button) {
    if (button.disabled) {
      return false;
    }
    const rawText = button.textContent;
    if (!rawText) {
      return false;
    }
    const trimmed = rawText.trim();
    if (trimmed.length < 7) {
      return false;
    }
    const lower = trimmed.toLowerCase();
    if (lower === "connect") {
      return true;
    }
    if (button.childElementCount > 1 && lower.includes("connect")) {
      return button.innerText.trim().toLowerCase() === "connect";
    }
    return false;
  }

  function collectConnectButtons() {
    const allButtons = document.querySelectorAll('button[type="button"]');
    const matches = [];
    for (let i = 0; i < allButtons.length; i++) {
      const button = allButtons[i];
      if (isConnectButton(button)) {
        matches.push(button);
      }
    }
    return matches;
  }

  function stopLoop() {
    isRunning = false;
    if (activeTimerId !== null) {
      clearTimeout(activeTimerId);
      activeTimerId = null;
    }
    pendingButtons = null;
    if (dirtyStats) {
      persistStats(true);
    }
  }

  function finishRun() {
    console.log(`[ConnectedIn] Finished. Clicked ${clickCount} buttons.`);
    lastRemaining = 0;
    dirtyStats = true;
    stopLoop();
    chrome.runtime.sendMessage({
      type: "finished",
      totalClicked: clickCount
    }).catch(() => {
      // Popup might be closed, ignore
    });
  }

  function clickConnectButtons(delay) {
    const safeDelay = sanitizeDelay(delay);
    const targets = collectConnectButtons();
    pendingButtons = targets;
    lastRemaining = targets.length;
    lastPersistTime = Date.now();
    dirtyStats = false;
    let index = 0;

    function clickNext() {
      activeTimerId = null;

      if (!isRunning || !pendingButtons || index >= pendingButtons.length) {
        finishRun();
        return;
      }

      const button = pendingButtons[index];
      pendingButtons[index] = null;
      index++;

      if (button && button.isConnected && isConnectButton(button)) {
        try {
          button.click();
          clickCount++;
          lastRemaining = pendingButtons.length - index;
          dirtyStats = true;
          console.log(`[ConnectedIn] Clicked ${clickCount}: "Connect"`);

          // Update popup with stats
          chrome.runtime.sendMessage({
            type: "updateStats",
            clicked: clickCount,
            remaining: lastRemaining
          }).catch(() => {
            // Popup might be closed, ignore
          });

          // Persist stats locally with throttling
          persistStats(false);
        } catch (e) {
          console.error("[ConnectedIn] Error clicking button:", e);
        }
      }

      if (!isRunning || !pendingButtons || index >= pendingButtons.length) {
        finishRun();
        return;
      }

      activeTimerId = setTimeout(clickNext, safeDelay);
    }

    clickNext();
  }

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "ping") {
      sendResponse({ status: "ready" });
      return;
    }

    if (request.action === "startClicking") {
      if (isRunning) {
        sendResponse({ status: "already_running", count: clickCount });
        return;
      }

      isRunning = true;
      clickCount = 0;
      clickConnectButtons(request.delay);
      sendResponse({ status: "started", count: 0 });
    } else if (request.action === "stopClicking") {
      stopLoop();
      sendResponse({ status: "stopped", count: clickCount });
    }
  });

  // Log when content script loads
  console.log("[ConnectedIn] Content script loaded. Ready to auto-connect on LinkedIn.");
})();
