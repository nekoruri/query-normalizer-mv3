async function main() {
  if (!location.search) return;

  // SPA が待機中に移動した先の URL を書き換えない。
  const initialHref = location.href;
  while (document.hidden) {
    await new Promise(resolve => {
      document.addEventListener("visibilitychange", resolve, { once: true });
    });
    if (location.href !== initialHref) return;
  }

  const config = await getConfig();
  const currentHref = location.href;
  if (config.enabled === false || currentHref !== initialHref) return;

  const url = new URL(currentHref);
  const rule = pickDomainRule(url.hostname, config.domainRules);
  if (rule?.mode === "bypass") return;

  const matchKey = key => config.keyMatch === "case_insensitive" ? key.toLowerCase() : key;
  const keySet = list => new Set(list.map(key => key.trim()).filter(Boolean).map(matchKey));
  const custom = rule?.mode === "custom" ? rule : null;
  let removeList = config.globalRemoveAllowlist;
  if (custom?.removeAllowlist) {
    removeList = custom.mergeStrategy === "extend"
      ? [...removeList, ...custom.removeAllowlist]
      : custom.removeAllowlist;
  }
  const remove = keySet(removeList);
  const protect = keySet([...config.globalProtectList, ...(custom?.protectList ?? [])]);

  // 署名の対象に削除候補のパラメーターが含まれる場合がある。
  for (const key of url.searchParams.keys()) {
    if (/^(sig|signature|x-amz-signature|x-goog-signature)$/i.test(key)) return;
  }

  // URLSearchParams で削除すると、残した値の %20 や ~ まで再エンコードされる。
  const parts = url.search.slice(1).split("&");
  const keys = url.searchParams.keys();
  const kept = parts.filter(part => {
    if (!part) return true;
    const key = matchKey(keys.next().value);
    return protect.has(key) || !remove.has(key);
  });
  if (kept.length === parts.length) return;

  const query = kept.join("&");
  url.search = query ? "?" + query : "";
  history.replaceState(history.state, "", url.href);
}

main().catch(() => {
  // 設定を取得できないページでは URL を変えない。
});
