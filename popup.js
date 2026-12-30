const enabled = document.getElementById("enabled");
const addBypass = document.getElementById("addBypass");
const removeApplied = document.getElementById("removeApplied");
const copyUrl = document.getElementById("copyUrl");
const hostInput = document.getElementById("hostInput");
const statusText = document.getElementById("status");
const warning = document.getElementById("warn");
let displayedUrl = "";
let appliedRule = null;

async function getActiveUrl() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return /^https?:\/\//.test(tab?.url) ? tab.url : "";
}

function render(config) {
  const hostname = displayedUrl ? new URL(displayedUrl).hostname : "";
  appliedRule = pickDomainRule(hostname, config.domainRules);
  document.getElementById("currentUrl").textContent = displayedUrl || "このページでは取得できません";
  document.getElementById("hostname").textContent = hostname || "-";
  document.getElementById("appliedRule").textContent = appliedRule
    ? `${appliedRule.mode || "inherit"} / ${appliedRule.host}（${appliedRule.includeSubdomains ? "サブドメイン含む" : "完全一致"}）`
    : "（なし）";
  if (!hostInput.value) hostInput.value = hostname;
  copyUrl.disabled = !displayedUrl;
  enabled.checked = config.enabled !== false;
  enabled.disabled = false;
  addBypass.disabled = false;
  removeApplied.disabled = !appliedRule;
}

async function load() {
  const config = await getConfig();
  displayedUrl = await getActiveUrl();
  render(config);
}

async function saveChange(change, message) {
  warning.textContent = "";
  statusText.textContent = "";
  enabled.disabled = addBypass.disabled = removeApplied.disabled = true;
  try {
    const config = await getConfig();
    change(config);
    await chrome.storage.sync.set({ config });
    render(config);
    statusText.textContent = message;
  } catch (error) {
    warning.textContent = saveErrorMessage(error);
    await load().catch(showLoadError);
  }
}

function showLoadError(error) {
  document.getElementById("currentUrl").textContent = "取得できません";
  copyUrl.disabled = true;
  warning.textContent = `設定の読み込みに失敗しました。${error.message}`;
}

enabled.addEventListener("change", () => {
  const checked = enabled.checked;
  saveChange(config => { config.enabled = checked; }, "保存しました");
});

document.getElementById("openOptions").addEventListener("click", () => {
  chrome.runtime.openOptionsPage().catch(() => {
    warning.textContent = "オプションを開けませんでした。";
  });
});

addBypass.addEventListener("click", () => {
  const host = hostInput.value.trim().toLowerCase();
  if (!isHostnameLike(host)) {
    statusText.textContent = "";
    warning.textContent = "ホスト名を確認してください（例: example.com）。";
    hostInput.focus();
    return;
  }
  const includeSubdomains = document.getElementById("includeSubdomains").checked;
  saveChange(config => {
    const rule = { host, includeSubdomains, mode: "bypass" };
    const existing = config.domainRules.find(r => r.host.trim().toLowerCase() === host);
    if (existing) Object.assign(existing, rule);
    else config.domainRules.push(rule);
  }, "除外ルールを保存しました");
});

removeApplied.addEventListener("click", () => {
  const host = appliedRule.host;
  saveChange(config => {
    const index = config.domainRules.findIndex(rule => rule.host === host);
    if (index < 0) throw new Error("適用中のルールが変更されました。");
    config.domainRules.splice(index, 1);
  }, "削除しました");
});

async function copyCurrentUrl() {
  warning.textContent = "";
  statusText.textContent = "";
  const url = await getActiveUrl();
  if (!url || url !== displayedUrl) {
    await load();
    warning.textContent = "URL が変わったためコピーを中止しました。内容を確認してください。";
    return;
  }

  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = url;
    document.body.appendChild(textarea);
    textarea.select();
    try {
      if (!document.execCommand("copy")) throw new Error("コピーできませんでした。");
    } finally {
      textarea.remove();
    }
  }
  statusText.textContent = "コピーしました";
}

copyUrl.addEventListener("click", () => {
  copyCurrentUrl().catch(() => {
    warning.textContent = "URL をコピーできませんでした。";
  });
});

load().catch(showLoadError);
