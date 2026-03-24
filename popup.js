const info = document.getElementById("info");
const openBtn = document.getElementById("open");
const checkBtn = document.getElementById("check");
const optionsLink = document.getElementById("options");

chrome.storage.local.get(
  ["url", "selector", "mode", "intervalMinutes"],
  (s) => {
    info.innerText = `Monitoring: ${s.url}\nSelector: ${s.selector}\nMode: ${s.mode}\nEvery ${s.intervalMinutes} min`;
  }
);

openBtn.addEventListener("click", () => {
  chrome.tabs.create({ url: "https://flexstudent.nu.edu.pk/" });
});
checkBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ cmd: "checkNow" }, (resp) => {
    info.innerText = "Checked. Look for notifications if there was a change.";
  });
});
optionsLink.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});
