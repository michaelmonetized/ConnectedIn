const MIN_DELAY_MS = 100;
const MAX_DELAY_MS = 5000;

const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const delayInput = document.getElementById("delay");
const statusEl = document.getElementById("status");
const clickedEl = document.getElementById("clicked");
const remainingEl = document.getElementById("remaining");

function setStatus(text, color) {
  statusEl.textContent = text;
  if (color) {
    statusEl.style.color = color;
  }
}

function parseValidDelay(rawValue) {
  const delay = parseInt(rawValue, 10);
  if (!Number.isFinite(delay) || delay < MIN_DELAY_MS || delay > MAX_DELAY_MS) {
    return null;
  }
  return delay;
}

function withActiveTab(fn) {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs[0];
    if (!tab || tab.id == null) {
      setStatus("No tab");
      return;
    }
    fn(tab);
  });
}

function ensureContentScript(tabId, done) {
  chrome.tabs.sendMessage(tabId, { action: "ping" }, (response) => {
    if (chrome.runtime.lastError || !response) {
      chrome.scripting.executeScript(
        { target: { tabId }, files: ["content.js"] },
        () => done(Boolean(!chrome.runtime.lastError))
      );
      return;
    }
    done(true);
  });
}

startBtn.addEventListener("click", () => {
  const delay = parseValidDelay(delayInput.value);

  if (delay === null) {
    alert("Delay must be between 100ms and 5000ms");
    return;
  }

  withActiveTab((tab) => {
    if (!tab.url || !tab.url.includes("linkedin.com")) {
      setStatus("Open LinkedIn", "#dc3545");
      return;
    }

    ensureContentScript(tab.id, (ok) => {
      if (!ok) {
        setStatus("Inject failed", "#dc3545");
        return;
      }

      chrome.tabs.sendMessage(
        tab.id,
        { action: "startClicking", delay },
        (response) => {
          if (chrome.runtime.lastError) {
            setStatus("Unavailable", "#dc3545");
            return;
          }
          if (response && (response.status === "started" || response.status === "already_running")) {
            startBtn.disabled = true;
            stopBtn.disabled = false;
            setStatus(
              response.status === "already_running" ? "Already running" : "Running...",
              "#28a745"
            );
          }
        }
      );
    });
  });
});

stopBtn.addEventListener("click", () => {
  withActiveTab((tab) => {
    chrome.tabs.sendMessage(tab.id, { action: "stopClicking" }, (response) => {
      if (chrome.runtime.lastError) {
        setStatus("Unavailable", "#dc3545");
        return;
      }
      if (response && response.status === "stopped") {
        startBtn.disabled = false;
        stopBtn.disabled = true;
        setStatus("Stopped", "#dc3545");
      }
    });
  });
});

chrome.runtime.onMessage.addListener((request) => {
  if (request.type === "updateStats") {
    clickedEl.textContent = request.clicked;
    remainingEl.textContent = request.remaining;
  } else if (request.type === "finished") {
    startBtn.disabled = false;
    stopBtn.disabled = true;
    setStatus("Finished", "#0a66c2");
  }
});

chrome.storage.sync.get(["delay"], (result) => {
  if (result.delay !== undefined) {
    delayInput.value = result.delay;
  }
});

delayInput.addEventListener("change", (e) => {
  const delay = parseValidDelay(e.target.value);
  if (delay !== null) {
    chrome.storage.sync.set({ delay });
  }
});

chrome.storage.local.get(["clicked", "remaining"], (result) => {
  if (result.clicked !== undefined) {
    clickedEl.textContent = result.clicked;
  }
  if (result.remaining !== undefined) {
    remainingEl.textContent = result.remaining;
  }
});
