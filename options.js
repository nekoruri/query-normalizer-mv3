const STORAGE_KEY = "config";

function storageGet(key) {
  return new Promise((resolve) => chrome.storage.sync.get(key, resolve));
}
function storageSet(obj) {
  return new Promise((resolve) => chrome.storage.sync.set(obj, resolve));
}

function normalizeListFromTextarea(text) {
  const lines = String(text || "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  const out = [];
  const seen = new Set();
  for (const s of lines) {
    if (!seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

function isHostnameLike(host) {
  const s = String(host || "").trim();
  if (!s) return false;
  if (s.length > 253) return false;
  if (s.includes("/") || s.includes(":") || s.includes("@")) return false; // scheme/port/userinfo禁止
  // 最低限「ドットを含む」くらいは要求（PSLは見ない方針）
  if (!s.includes(".")) return false;

  // 簡易チェック：ラベル
  const labels = s.split(".");
  for (const label of labels) {
    if (!label) return false;
    if (label.length > 63) return false;
    if (!/^[a-zA-Z0-9-]+$/.test(label)) return false;
    if (label.startsWith("-") || label.endsWith("-")) return false;
  }
  return true;
}

function renderRules(rules) {
  const root = document.getElementById("rules");
  root.innerHTML = "";

  rules.forEach((rule, idx) => {
    const row = document.createElement("div");
    row.className = "rule";

    const host = document.createElement("input");
    host.type = "text";
    host.placeholder = "example.com";
    host.value = rule.host || "";

    const include = document.createElement("label");
    include.style.display = "flex";
    include.style.alignItems = "center";
    include.style.gap = "6px";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = rule.includeSubdomains === true;
    const span = document.createElement("span");
    span.textContent = "includeSubdomains";
    include.appendChild(cb);
    include.appendChild(span);

    const mode = document.createElement("select");
    ["inherit", "bypass", "custom"].forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m;
      opt.textContent = m;
      mode.appendChild(opt);
    });
    mode.value = rule.mode || "inherit";

    const del = document.createElement("button");
    del.textContent = "削除";
    del.addEventListener("click", () => {
      rules.splice(idx, 1);
      renderRules(rules);
    });

    host.addEventListener("input", () => (rule.host = host.value));
    cb.addEventListener("change", () => (rule.includeSubdomains = cb.checked));
    mode.addEventListener("change", () => (rule.mode = mode.value));

    row.appendChild(host);
    row.appendChild(include);
    row.appendChild(mode);
    row.appendChild(del);

    root.appendChild(row);
  });
}

async function load() {
  const data = await storageGet(STORAGE_KEY);
  const cfg = data[STORAGE_KEY];

  document.getElementById("enabled").checked = cfg?.enabled !== false;
  document.getElementById("keyMatch").value = cfg?.keyMatch === "case_insensitive" ? "case_insensitive" : "case_sensitive";

  document.getElementById("globalRemoveAllowlist").value = (cfg?.globalRemoveAllowlist || []).join("\n");
  document.getElementById("globalProtectList").value = (cfg?.globalProtectList || []).join("\n");

  const rules = Array.isArray(cfg?.domainRules) ? cfg.domainRules : [];
  window.__rules = rules;
  renderRules(window.__rules);
}

async function save() {
  const enabled = document.getElementById("enabled").checked;
  const keyMatch = document.getElementById("keyMatch").value === "case_insensitive" ? "case_insensitive" : "case_sensitive";

  const globalRemoveAllowlist = normalizeListFromTextarea(document.getElementById("globalRemoveAllowlist").value);
  const globalProtectList = normalizeListFromTextarea(document.getElementById("globalProtectList").value);

  // domainRulesの最低限バリデーション
  const domainRules = (window.__rules || [])
    .map((r) => ({
      host: String(r.host || "").trim().toLowerCase(),
      includeSubdomains: r.includeSubdomains === true,
      mode: (r.mode === "bypass" || r.mode === "custom" || r.mode === "inherit") ? r.mode : "inherit",
      mergeStrategy: (r.mergeStrategy === "extend") ? "extend" : "override",
      removeAllowlist: Array.isArray(r.removeAllowlist) ? r.removeAllowlist : undefined,
      protectList: Array.isArray(r.protectList) ? r.protectList : undefined
    }))
    .filter((r) => isHostnameLike(r.host));

  const newCfg = {
    schemaVersion: 1,
    enabled,
    keyMatch,
    globalRemoveAllowlist,
    globalProtectList,
    domainRules
  };

  await storageSet({ [STORAGE_KEY]: newCfg });

  const status = document.getElementById("status");
  status.textContent = "保存しました";
  setTimeout(() => (status.textContent = ""), 1200);
}

document.getElementById("addRule").addEventListener("click", () => {
  window.__rules = window.__rules || [];
  window.__rules.push({ host: "", includeSubdomains: true, mode: "bypass" });
  renderRules(window.__rules);
});

document.getElementById("save").addEventListener("click", save);

load().catch(() => {});