const saveButton = document.getElementById("save");
const addButton = document.getElementById("addRule");
const statusText = document.getElementById("status");
let rules = [];

function normalizeListFromTextarea(text) {
  return [...new Set(text.split("\n").map(key => key.trim()).filter(Boolean))];
}

function renderRules() {
  statusText.textContent = "";
  const root = document.getElementById("rules");
  root.innerHTML = "";

  rules.forEach((rule, idx) => {
    const row = document.createElement("div");
    row.className = "rule";

    const host = document.createElement("input");
    host.type = "text";
    host.setAttribute("aria-label", `ルール ${idx + 1} のホスト名`);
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
    mode.setAttribute("aria-label", `ルール ${idx + 1} のモード`);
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
      renderRules();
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
  const config = await getConfig();
  document.getElementById("enabled").checked = config.enabled !== false;
  document.getElementById("keyMatch").value = config.keyMatch === "case_insensitive" ? "case_insensitive" : "case_sensitive";
  document.getElementById("globalRemoveAllowlist").value = config.globalRemoveAllowlist.join("\n");
  document.getElementById("globalProtectList").value = config.globalProtectList.join("\n");
  rules = config.domainRules;
  renderRules();
  saveButton.disabled = false;
  addButton.disabled = false;
}

async function save() {
  const domainRules = rules.map(rule => ({
    ...rule,
    host: rule.host.trim().toLowerCase(),
    includeSubdomains: rule.includeSubdomains === true,
    mode: ["bypass", "custom"].includes(rule.mode) ? rule.mode : "inherit"
  }));
  const invalid = domainRules.findIndex(rule => !isHostnameLike(rule.host));
  if (invalid !== -1) {
    statusText.textContent = `ルール ${invalid + 1} のホスト名を確認してください（例: example.com）。保存していません。`;
    document.querySelectorAll('#rules input[type="text"]')[invalid].focus();
    return;
  }

  const config = {
    schemaVersion: 1,
    enabled: document.getElementById("enabled").checked,
    keyMatch: document.getElementById("keyMatch").value === "case_insensitive" ? "case_insensitive" : "case_sensitive",
    globalRemoveAllowlist: normalizeListFromTextarea(document.getElementById("globalRemoveAllowlist").value),
    globalProtectList: normalizeListFromTextarea(document.getElementById("globalProtectList").value),
    domainRules
  };

  saveButton.disabled = true;
  statusText.textContent = "保存中…";
  try {
    await chrome.storage.sync.set({ config });
    statusText.textContent = "保存しました";
  } catch (error) {
    statusText.textContent = saveErrorMessage(error);
  } finally {
    saveButton.disabled = false;
  }
}

addButton.addEventListener("click", () => {
  rules.push({ host: "", includeSubdomains: false, mode: "bypass" });
  renderRules();
});

document.addEventListener("input", () => { statusText.textContent = ""; });
saveButton.addEventListener("click", save);
load().catch(error => {
  statusText.textContent = `設定の読み込みに失敗しました。${error.message}`;
});
