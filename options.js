const DEFAULTS = {
  url: "http://localhost:8000/index.html",
  selector: "body",
  mode: "text",
  regex: "",
  intervalMinutes: 5,
};
function $(id) {
  return document.getElementById(id);
}
async function load() {
  chrome.storage.local.get(DEFAULTS, (s) => {
    $("url").value = s.url || DEFAULTS.url;
    $("selector").value = s.selector || DEFAULTS.selector;
    $("mode").value = s.mode || DEFAULTS.mode;
    $("regex").value = s.regex || DEFAULTS.regex;
    $("interval").value = s.intervalMinutes || DEFAULTS.intervalMinutes;
  });
}

$("save").addEventListener("click", () => {
  const newSettings = {
    url: $("url").value,
    selector: $("selector").value,
    mode: $("mode").value,
    regex: $("regex").value,
    intervalMinutes: Number($("interval").value),
  };
  chrome.storage.local.set(newSettings, () => {
    chrome.runtime.sendMessage(
      { cmd: "updateAlarm", interval: newSettings.intervalMinutes },
      (resp) => {
        $("status").textContent =
          "Saved. Alarm interval set to " +
          newSettings.intervalMinutes +
          " minutes.";
        setTimeout(() => ($("status").textContent = ""), 4000);
      }
    );
  });
});

$("check").addEventListener("click", () => {
  chrome.runtime.sendMessage({ cmd: "checkNow" }, (resp) => {
    $("status").textContent = "Checked now (see notifications).";
    setTimeout(() => ($("status").textContent = ""), 3000);
  });
});

load();
