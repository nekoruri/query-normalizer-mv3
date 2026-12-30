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

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const { config } = await chrome.storage.sync.get("config");
    if (config == null) {
      await chrome.storage.sync.set({ config: DEFAULT_CONFIG });
    }
  } catch (error) {
    console.error("設定を初期化できませんでした。", error);
  }
});
