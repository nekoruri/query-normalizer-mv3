function isKeyList(list) {
  return Array.isArray(list) && list.every(key => typeof key === "string");
}

async function getConfig() {
  const { config } = await chrome.storage.sync.get("config");
  if (config?.schemaVersion !== 1 ||
      !isKeyList(config.globalRemoveAllowlist) ||
      !isKeyList(config.globalProtectList) ||
      !Array.isArray(config.domainRules) ||
      !config.domainRules.every(rule => typeof rule?.host === "string" &&
        (rule.removeAllowlist == null || isKeyList(rule.removeAllowlist)) &&
        (rule.protectList == null || isKeyList(rule.protectList)))) {
    throw new Error("保存済みの設定が見つからないか、形式が正しくありません。");
  }
  return config;
}

function saveErrorMessage(error) {
  if (/quota.?bytes/i.test(error.message)) {
    return "保存できませんでした。同期できる容量を超えています。キーやルールを減らしてください。";
  }
  return `保存できませんでした。${error.message}`;
}

function isHostnameLike(host) {
  if (!host.includes(".") || host.length > 253) return false;
  return host.split(".").every(label =>
    label.length <= 63 && /^[a-z0-9-]+$/i.test(label) &&
    !label.startsWith("-") && !label.endsWith("-")
  );
}

function pickDomainRule(hostname, rules) {
  let best = null;
  let longest = 0;
  for (const rule of rules) {
    const host = rule.host.trim().toLowerCase();
    if (host.length <= longest) continue;
    if (hostname === host || (rule.includeSubdomains === true && hostname.endsWith("." + host))) {
      best = rule;
      longest = host.length;
    }
  }
  return best;
}
