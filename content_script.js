const STORAGE_KEY = "config";

/**
 * 最低限のフォールバック（sw.jsが走らないケースもあるため）
 */
const FALLBACK_CONFIG = {
  schemaVersion: 1,
  enabled: true,
  keyMatch: "case_sensitive",
  globalRemoveAllowlist: [],
  globalProtectList: [],
  domainRules: []
};

function storageGet(key) {
  return new Promise((resolve) => chrome.storage.sync.get(key, resolve));
}

function isStringArray(v) {
  return Array.isArray(v) && v.every((x) => typeof x === "string");
}

function normalizeList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    const s = String(raw).trim();
    if (!s) continue;
    if (!seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

function validateConfig(cfg) {
  if (!cfg || typeof cfg !== "object") return FALLBACK_CONFIG;

  const schemaVersion = cfg.schemaVersion === 1 ? 1 : 1;
  const enabled = cfg.enabled !== false;
  const keyMatch = cfg.keyMatch === "case_insensitive" ? "case_insensitive" : "case_sensitive";

  const globalRemoveAllowlist = normalizeList(isStringArray(cfg.globalRemoveAllowlist) ? cfg.globalRemoveAllowlist : []);
  const globalProtectList = normalizeList(isStringArray(cfg.globalProtectList) ? cfg.globalProtectList : []);

  const domainRules = Array.isArray(cfg.domainRules) ? cfg.domainRules : [];

  return {
    schemaVersion,
    enabled,
    keyMatch,
    globalRemoveAllowlist,
    globalProtectList,
    domainRules
  };
}

/**
 * host の安全な比較（部分一致禁止）
 */
function hostMatches(hostname, ruleHost, includeSubdomains) {
  const h = hostname.toLowerCase();
  const r = String(ruleHost || "").trim().toLowerCase();
  if (!r) return false;

  if (h === r) return true;
  if (includeSubdomains && h.endsWith("." + r)) return true;
  return false;
}

/**
 * マッチする rule の中で、最も具体的（hostが長い）ものを採用
 */
function pickDomainRule(hostname, domainRules) {
  const matches = [];
  for (const rule of domainRules) {
    if (!rule || typeof rule !== "object") continue;
    const host = rule.host;
    const includeSubdomains = rule.includeSubdomains === true;
    if (hostMatches(hostname, host, includeSubdomains)) {
      matches.push(rule);
    }
  }
  if (matches.length === 0) return null;

  matches.sort((a, b) => {
    const al = String(a.host || "").length;
    const bl = String(b.host || "").length;
    return bl - al;
  });
  return matches[0];
}

function keyEquals(a, b, keyMatch) {
  if (keyMatch === "case_insensitive") {
    return a.toLowerCase() === b.toLowerCase();
  }
  return a === b;
}

function setHasKey(set, key, keyMatch) {
  if (keyMatch === "case_sensitive") return set.has(key);
  // case_insensitive: setはlowerで持つ
  return set.has(key.toLowerCase());
}

function buildKeySet(list, keyMatch) {
  const s = new Set();
  for (const k of list) {
    if (keyMatch === "case_insensitive") s.add(k.toLowerCase());
    else s.add(k);
  }
  return s;
}

function mergeLists(globalList, domainList, mergeStrategy) {
  const g = normalizeList(globalList);
  const d = normalizeList(domainList);
  if (mergeStrategy === "extend") return normalizeList([...g, ...d]);
  // override（デフォルト）
  return d;
}

async function main() {
  // Chromeの制約で chrome:// や Web Store などには注入されないので、そのままでOK
  let url;
  try {
    url = new URL(location.href);
  } catch {
    return;
  }

  const data = await storageGet(STORAGE_KEY);
  const cfg = validateConfig(data[STORAGE_KEY]);

  if (!cfg.enabled) return;

  const hostname = url.hostname;
  const rule = pickDomainRule(hostname, cfg.domainRules);

  if (rule && rule.mode === "bypass") {
    return;
  }

  // 対象リスト確定
  let removeAllowlist = cfg.globalRemoveAllowlist;
  let protectList = cfg.globalProtectList;

  if (rule && rule.mode === "custom") {
    const mergeStrategy = rule.mergeStrategy === "extend" ? "extend" : "override";
    if (Array.isArray(rule.removeAllowlist)) {
      removeAllowlist = mergeLists(cfg.globalRemoveAllowlist, rule.removeAllowlist, mergeStrategy);
    }
    if (Array.isArray(rule.protectList)) {
      protectList = mergeLists(cfg.globalProtectList, rule.protectList, mergeStrategy);
    }
  }

  const removeSet = buildKeySet(removeAllowlist, cfg.keyMatch);
  const protectSet = buildKeySet(protectList, cfg.keyMatch);

  // keysをスナップショット（削除しながらの反復で事故らない）
  const keys = Array.from(new Set(Array.from(url.searchParams.keys())));

  let changed = false;

  for (const key of keys) {
    // 保護優先
    if (setHasKey(protectSet, key, cfg.keyMatch)) continue;

    if (setHasKey(removeSet, key, cfg.keyMatch)) {
      url.searchParams.delete(key);
      changed = true;
    }
  }

  if (!changed) return;

  const newUrl = url.toString();
  // 余計なreplaceStateを避ける（serialize差分対策でURLで比較）
  const current = new URL(location.href).toString();
  if (newUrl !== current) {
    history.replaceState(null, "", newUrl);
  }
}

main().catch(() => {
  // 例外は握りつぶし（ページ体験を壊さない）
});