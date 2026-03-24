// background.js - tab-scrape version
const DEFAULTS = {
  url: "http://localhost:8000/index.html",
  selector: "body",
  mode: "text",
  regex: "",
  intervalMinutes: 5,
};

function getSettings() {
  return new Promise((resolve) =>
    chrome.storage.local.get(DEFAULTS, (items) => resolve(items))
  );
}
function saveLastValue(key, val) {
  return new Promise((resolve) => {
    const obj = {};
    obj[key] = val;
    chrome.storage.local.set(obj, () => resolve());
  });
}
function getLastValue(key) {
  return new Promise((resolve) =>
    chrome.storage.local.get([key], (res) => resolve(res[key]))
  );
}
function createNotification(title, message) {
  chrome.notifications.create("", {
    type: "basic",
    iconUrl: "icon48.png",
    title,
    message,
  });
}

/** Open a tab, wait for complete, inject script to read selector, then close tab */
async function scrapeWithTab(url, selector, mode, regex) {
  const tab = await chrome.tabs.create({ url, active: false });

  await new Promise((resolve) => {
    const timeout = setTimeout(() => {
      try {
        chrome.tabs.onUpdated.removeListener(onUpdated);
      } catch (e) {}
      resolve();
    }, 15000);
    function onUpdated(tabId, info) {
      if (tabId === tab.id && info.status === "complete") {
        clearTimeout(timeout);
        try {
          chrome.tabs.onUpdated.removeListener(onUpdated);
        } catch (e) {}
        resolve();
      }
    }
    chrome.tabs.onUpdated.addListener(onUpdated);
  });

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (sel, md, rg) => {
        try {
          if (md === "regex" && rg) {
            const re = new RegExp(rg, "i");
            const html = document.documentElement.innerHTML;
            const m = re.exec(html);
            return m ? m[0] : "";
          }
          const el = document.querySelector(sel || "body");
          if (!el) return "";
          if (md === "count") return String(el.querySelectorAll("tr").length);
          return el.innerText.trim();
        } catch (e) {
          return "";
        }
      },
      args: [selector, mode, regex || ""],
    });
    const val =
      results && results[0] && results[0].result ? results[0].result : "";
    if (tab && tab.id) chrome.tabs.remove(tab.id).catch(() => {});
    return val;
  } catch (err) {
    if (tab && tab.id) chrome.tabs.remove(tab.id).catch(() => {});
    throw err;
  }
}

// DEBUG: return outerHTML for candidate selectors, tables, and iframes
async function checkOnce() {
  const settings = await getSettings();
  const url = settings.url;
  try {
    // open tab and wait for load
    const tab = await chrome.tabs.create({ url, active: false });
    await new Promise((resolve) => {
      const timeout = setTimeout(() => {
        try {
          chrome.tabs.onUpdated.removeListener(onUpdated);
        } catch (e) {}
        resolve();
      }, 15000);
      function onUpdated(tabId, info) {
        if (tabId === tab.id && info.status === "complete") {
          clearTimeout(timeout);
          try {
            chrome.tabs.onUpdated.removeListener(onUpdated);
          } catch (e) {}
          resolve();
        }
      }
      chrome.tabs.onUpdated.addListener(onUpdated);
    });

    // run script inside page
    const res = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        try {
          // candidate classes we saw earlier
          const candidateClasses = [
            ".text-center.ObtMarks",
            ".text-center.AverageMarks",
            ".text-center.MinMarks",
            ".text-center.MaxMarks",
            ".ObtMarks",
            ".AverageMarks",
            ".MinMarks",
            ".MaxMarks",
          ];
          const candidates = [];
          candidateClasses.forEach((sel) => {
            const els = Array.from(document.querySelectorAll(sel)).slice(0, 10);
            els.forEach((el, i) => {
              candidates.push({
                selector: sel,
                index: i,
                outerHTML: el.outerHTML.slice(0, 2000),
                text: (el.innerText || "").trim().slice(0, 300),
              });
            });
          });

          // all tables (limit output size)
          const tables = Array.from(document.querySelectorAll("table"))
            .slice(0, 6)
            .map((t, i) => ({
              index: i,
              id: t.id || null,
              className: t.className || null,
              rows: (t.querySelectorAll("tr") || []).length,
              outerHTML: (t.outerHTML || "").slice(0, 4000),
              textSnippet: (t.innerText || "").slice(0, 800),
            }));

          // iframes
          const iframes = Array.from(document.querySelectorAll("iframe")).map(
            (f, i) => ({
              index: i,
              src: f.src || null,
              id: f.id || null,
              className: f.className || null,
            })
          );

          // small body snippet to confirm
          const bodySnippet = (document.documentElement.innerText || "").slice(
            0,
            800
          );

          return {
            href: location.href,
            title: document.title || "",
            bodySnippet,
            candidates,
            tables,
            iframes,
          };
        } catch (e) {
          return { error: String(e) };
        }
      },
    });

    const info =
      res && res[0] && res[0].result ? res[0].result : { error: "no-result" };
    // close tab
    try {
      if (tab && tab.id) chrome.tabs.remove(tab.id).catch(() => {});
    } catch (e) {}

    if (info.error) {
      createNotification(
        "FLEX Debug Error",
        info.error.toString().slice(0, 200)
      );
      console.error("FLEX debug error:", info.error);
      return;
    }

    // short notification to tell you to open the service-worker console
    const tableCount = (info.tables || []).length;
    const candCount = (info.candidates || []).length;
    const ifCount = (info.iframes || []).length;
    createNotification(
      "FLEX Debug — done",
      `Found ${tableCount} tables, ${candCount} candidate elems, ${ifCount} iframes. See SW console.`
    );

    // log full info to service-worker console (open service worker -> Inspect -> Console)
    console.log("FLEX debug full info:", info);

    // save to storage so you can retrieve later if needed
    chrome.storage.local.set({ lastDebugFullInfo: info });

    return;
  } catch (err) {
    console.error("scrape error", err);
    createNotification(
      "FLEX Notifier: Error",
      "Could not read the portal. Check network or URL."
    );
  }
}

// async function checkOnce() {
//   const settings = await getSettings();
//   const url = settings.url;
//   try {
//     const extracted = await scrapeWithTab(
//       url,
//       settings.selector,
//       settings.mode,
//       settings.regex
//     );
//     if (!extracted) {
//       createNotification(
//         "FLEX Notifier",
//         "Could not extract content. Check selector or login."
//       );
//       return;
//     }
//     const key = "last_value";
//     const last = await getLastValue(key);
//     if (!last) {
//       await saveLastValue(key, extracted);
//       console.log("initial value stored");
//       return;
//     }
//     if (extracted !== last) {
//       createNotification(
//         "FLEX Portal update",
//         "New marks/attendance detected. Open the portal to view."
//       );
//       await saveLastValue(key, extracted);
//     } else {
//       console.log("no change");
//     }
//   } catch (err) {
//     console.error("scrape error", err);
//     createNotification(
//       "FLEX Notifier: Error",
//       "Could not read the portal. Check network or URL."
//     );
//   }
//}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm && alarm.name === "poll") checkOnce();
});

chrome.runtime.onInstalled.addListener(async () => {
  chrome.storage.local.get(null, (items) => {
    if (!items || !items.intervalMinutes) chrome.storage.local.set(DEFAULTS);
  });
  const settings = await getSettings();
  chrome.alarms.create("poll", {
    periodInMinutes:
      Number(settings.intervalMinutes) || DEFAULTS.intervalMinutes,
  });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.cmd === "checkNow") {
    checkOnce()
      .then(() => sendResponse({ status: "checked" }))
      .catch(() => sendResponse({ status: "error" }));
    return true;
  }
  if (msg && msg.cmd === "updateAlarm") {
    const mins = Number(msg.interval) || DEFAULTS.intervalMinutes;
    chrome.alarms.clear("poll", () => {
      chrome.alarms.create("poll", { periodInMinutes: mins });
      sendResponse({ status: "alarm-updated", interval: mins });
    });
    return true;
  }
});
