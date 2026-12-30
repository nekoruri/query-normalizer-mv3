const enabled = document.getElementById("enabled");
const addBypass = document.getElementById("addBypass");
const removeApplied = document.getElementById("removeApplied");
const copyUrl = document.getElementById("copyUrl");
const hostInput = document.getElementById("hostInput");
const includeSubdomains = document.getElementById("includeSubdomains");
const statusText = document.getElementById("status");
const warning = document.getElementById("warn");
let displayedUrl = "";
let appliedRule = null;
let rules = [];

function updateSubdomains() {
  const host = normalizeHost(hostInput.value);
  const rule = rules.find(r => normalizeHost(r.host) === host);
  includeSubdomains.checked = rule?.includeSubdomains === true;
}

function editableRule(domainRules, host) {
  const matches = domainRules.filter(rule => normalizeHost(rule.host) === host);
  if (matches.length > 1) throw new Error("ホスト名が重複しています。オプションでルールを整理してください。");
  const displayed = rules.find(rule => normalizeHost(rule.host) === host);
  if (snapshot(displayed) !== snapshot(matches[0])) {
    throw new Error("別の画面でルールが変更されました。最新の設定を確認してください。");
  }
  return matches[0];
}

hostInput.addEventListener("input", updateSubdomains);

async function getActiveUrl() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return /^https?:\/\//.test(tab?.url) ? tab.url : "";
}

function render(config) {
  const hostname = displayedUrl ? new URL(displayedUrl).hostname : "";
  rules = config.domainRules;
  appliedRule = pickDomainRule(hostname, rules);
  document.getElementById("currentUrl").textContent = displayedUrl || "このページでは取得できません";
  document.getElementById("hostname").textContent = hostname || "-";
  document.getElementById("appliedRule").textContent = appliedRule
    ? `${appliedRule.mode || "inherit"} / ${appliedRule.host}（${appliedRule.includeSubdomains ? "サブドメイン含む" : "完全一致"}）`
    : "（なし）";
  if (!hostInput.value) hostInput.value = hostname;
  updateSubdomains();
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
    const config = await updateConfig(change);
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
  const host = normalizeHost(hostInput.value);
  if (!isHostnameLike(host)) {
    statusText.textContent = "";
    warning.textContent = "ホスト名を確認してください（例: example.com）。";
    hostInput.focus();
    return;
  }
  const rule = { host, includeSubdomains: includeSubdomains.checked, mode: "bypass" };
  saveChange(config => {
    const existing = editableRule(config.domainRules, host);
    if (existing) Object.assign(existing, rule);
    else config.domainRules.push(rule);
  }, "除外ルールを保存しました");
});

removeApplied.addEventListener("click", () => {
  const host = normalizeHost(appliedRule.host);
  saveChange(config => {
    const existing = editableRule(config.domainRules, host);
    if (!existing) throw new Error("適用中のルールが変更されました。");
    config.domainRules.splice(config.domainRules.indexOf(existing), 1);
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
