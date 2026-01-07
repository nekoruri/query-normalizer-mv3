const STORAGE_KEY = "config";

const DEFAULT_CONFIG = {
  schemaVersion: 1,
  enabled: true,
  keyMatch: "case_sensitive",
  globalRemoveAllowlist: [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "utm_id",
    "utm_source_platform",
    "utm_creative_format",
    "utm_marketing_tactic",

    "gclid",
    "dclid",
    "gbraid",
    "wbraid",

    "fbclid",
    "igshid",

    "msclkid",
    "ttclid",
    "twclid",

    "yclid",

    "mc_cid",
    "mc_eid",

    "ref",
    "ref_"
  ],
  globalProtectList: [
    "code",
    "state",
    "session_state",

    "id_token",
    "access_token",
    "refresh_token",
    "token",

    "nonce",
    "client_id",
    "redirect_uri",
    "response_type",
    "scope",

    "sig",
    "signature",
    "expires",
    "expiry",
    "exp",
    "key",
    "keyid",
    "policy",

    "csrf",
    "_csrf",
    "xsrf",

    "auth",
    "authorization",

    "session",
    "sessionid",
    "sid",

    "checkout",
    "payment_intent",
    "client_secret"
  ],
  domainRules: []
};

function storageGet(key) {
  return new Promise((resolve) => chrome.storage.sync.get(key, resolve));
}
function storageSet(obj) {
  return new Promise((resolve) => chrome.storage.sync.set(obj, resolve));
}

chrome.runtime.onInstalled.addListener(async () => {
  const data = await storageGet(STORAGE_KEY);
  const cfg = data[STORAGE_KEY];

  // 初回 or 壊れた設定は初期化（最小限）
  if (!cfg || cfg.schemaVersion !== 1) {
    await storageSet({ [STORAGE_KEY]: DEFAULT_CONFIG });
  }
});