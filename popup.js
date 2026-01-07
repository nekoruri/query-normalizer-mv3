const STORAGE_KEY = "config";

function storageGet(key) {
  return new Promise((resolve) => chrome.storage.sync.get(key, resolve));
}
function storageSet(obj) {
  return new Promise((resolve) => chrome.storage.sync.set(obj, resolve));
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs && tabs[0] ? tabs[0] : null;
}

function hostMatches(hostname, ruleHost, includeSubdomains) {
  const h = (hostname || "").toLowerCase();
  const r = String(ruleHost || "").trim().toLowerCase();
  if (!r) return false;
  if (h === r) return true;
  if (includeSubdomains && h.endsWith("." + r)) return true;
  return false;
}

function pickDomainRule(hostname, domainRules) {
  const matches = [];
  for (let i = 0; i < domainRules.length; i++) {
    const rule = domainRules[i];
    if (!rule || typeof rule !== "object") continue;
    const host = rule.host;
    const includeSubdomains = rule.includeSubdomains === true;
    if (hostMatches(hostname, host, includeSubdomains)) {
      matches.push({ rule, index: i });
    }
  }
  if (matches.length === 0) return null;
  matches.sort((a, b) => String(b.rule.host || "").length - String(a.rule.host || "").length);
  return matches[0];
}

function setStatus(msg) {
  const el = document.getElementById("status");
  el.textContent = msg;
  setTimeout(() => (el.textContent = ""), 1200);
}

function setWarn(msg) {
  document.getElementById("warn").textContent = msg || "";
}

function safeHostnameFromUrl(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

function formatApplied(applied) {
  if (!applied) return "（なし）";
  const r = applied.rule;
  const mode = r.mode || "inherit";
  const sub = r.includeSubdomains ? "includeSubdomains" : "exact";
  return `${mode} / host=${r.host} / ${sub}`;
}

async function loadAndRender() {
  setWarn("");

  const tab = await getActiveTab();
  const url = tab?.url || tab?.pendingUrl || "";
  const hostname = safeHostnameFromUrl(url);

  document.getElementById("currentUrl").textContent = url ? url : "（このページでは取得できません）";
  document.getElementById("hostname").textContent = hostname ? hostname : "-";

  const data = await storageGet(STORAGE_KEY);
  const cfg = data[STORAGE_KEY] || {};
  const enabled = cfg.enabled !== false;

  document.getElementById("enabled").checked = enabled;

  const domainRules = Array.isArray(cfg.domainRules) ? cfg.domainRules : [];
  const applied = hostname ? pickDomainRule(hostname, domainRules) : null;
  document.getElementById("appliedRule").textContent = formatApplied(applied);

  // 入力欄は現在のhostnameを初期値に
  const hostInput = document.getElementById("hostInput");
  if (!hostInput.value) hostInput.value = hostname || "";

  // includeSubdomainsはデフォルトOFF（PSLなしでの暴発を避ける）
  const includeEl = document.getElementById("includeSubdomains");
  if (includeEl.dataset.inited !== "1") {
    includeEl.checked = false;
    includeEl.dataset.inited = "1";
  }

  // appliedがない場合の「削除」ボタンを無効化
  document.getElementById("removeApplied").disabled = !applied;
}

async function updateEnabled(isEnabled) {
  const data = await storageGet(STORAGE_KEY);
  const cfg = data[STORAGE_KEY];
  if (!cfg || typeof cfg !== "object") return;

  cfg.enabled = !!isEnabled;
  await storageSet({ [STORAGE_KEY]: cfg });
  setStatus("保存しました");
}

async function addOrUpdateBypass(host, includeSubdomains) {
  host = String(host || "").trim().toLowerCase();
  if (!host) {
    setWarn("host が空です");
    return;
  }
  if (host.includes("/") || host.includes(":") || host.includes("@")) {
    setWarn("host は hostname のみ（例: example.com）にしてください");
    return;
  }
  if (!host.includes(".")) {
    setWarn("host が広すぎます（例: example.com）");
    return;
  }

  const data = await storageGet(STORAGE_KEY);
  const cfg = data[STORAGE_KEY];
  if (!cfg || typeof cfg !== "object") return;

  const rules = Array.isArray(cfg.domainRules) ? cfg.domainRules : [];

  // 既存の同hostルールがあれば更新、なければ追加
  const idx = rules.findIndex((r) => r && typeof r === "object" && String(r.host || "").toLowerCase() === host);
  const newRule = { host, includeSubdomains: !!includeSubdomains, mode: "bypass" };

  if (idx >= 0) rules[idx] = { ...rules[idx], ...newRule };
  else rules.push(newRule);

  cfg.domainRules = rules;
  await storageSet({ [STORAGE_KEY]: cfg });

  setStatus("bypass を追加しました");
  await loadAndRender();
}

async function removeAppliedRule() {
  const tab = await getActiveTab();
  const url = tab?.url || tab?.pendingUrl || "";
  const hostname = safeHostnameFromUrl(url);
  if (!hostname) {
    setWarn("このページでは適用中ルールを判定できません");
    return;
  }

  const data = await storageGet(STORAGE_KEY);
  const cfg = data[STORAGE_KEY];
  if (!cfg || typeof cfg !== "object") return;

  const rules = Array.isArray(cfg.domainRules) ? cfg.domainRules : [];
  const applied = pickDomainRule(hostname, rules);
  if (!applied) {
    setWarn("適用中ルールがありません");
    return;
  }

  rules.splice(applied.index, 1);
  cfg.domainRules = rules;
  await storageSet({ [STORAGE_KEY]: cfg });

  setStatus("削除しました");
  await loadAndRender();
}

async function copyCurrentUrl() {
  const tab = await getActiveTab();
  const url = tab?.url || tab?.pendingUrl || "";
  if (!url) {
    setWarn("URLを取得できません（Chromeの内部ページ等）");
    return;
  }

  try {
    await navigator.clipboard.writeText(url);
    setStatus("コピーしました");
  } catch {
    // フォールバック（古典的）
    const ta = document.createElement("textarea");
    ta.value = url;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    setStatus("コピーしました");
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  document.getElementById("enabled").addEventListener("change", (e) => {
    updateEnabled(e.target.checked).catch(() => {});
  });

  document.getElementById("openOptions").addEventListener("click", () => {
    chrome.runtime.openOptionsPage();
  });

  document.getElementById("addBypass").addEventListener("click", () => {
    const host = document.getElementById("hostInput").value;
    const include = document.getElementById("includeSubdomains").checked;
    addOrUpdateBypass(host, include).catch(() => {});
  });

  document.getElementById("removeApplied").addEventListener("click", () => {
    removeAppliedRule().catch(() => {});
  });

  document.getElementById("copyUrl").addEventListener("click", () => {
    copyCurrentUrl().catch(() => {});
  });

  await loadAndRender();
});