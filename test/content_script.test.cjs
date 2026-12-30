const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");
const manifest = require("../manifest.json");

const script = manifest.content_scripts[0].js
  .map(file => readFileSync(join(__dirname, "..", file), "utf8")).join("\n");
const base = "https://sub.example.test/";
const defaults = {
  schemaVersion: 1,
  enabled: true,
  keyMatch: "case_sensitive",
  globalRemoveAllowlist: ["utm_source", "ref"],
  globalProtectList: ["state"],
  domainRules: []
};

async function normalize(query, settings = {}, nextUrl) {
  const location = { href: base + query };
  const writes = [];
  const history = {
    state: { page: 2 },
    replaceState(state, title, url) { writes.push({ state, url }); }
  };
  const sync = {
    async get() {
      if (nextUrl) location.href = nextUrl;
      return { config: { ...defaults, ...settings } };
    }
  };
  await vm.runInNewContext(script, { URL, location, history, chrome: { storage: { sync } } });
  return writes;
}

test("設定取得中にページが消したクエリとフラグメントを復元しない", async () => {
  const writes = await normalize("?utm_source=a&state=old#old", {}, base + "next");
  assert.deepEqual(writes, []);
});

test("削除対象だけを取り除き、残るクエリの表記、順序、履歴状態を保つ", async () => {
  const writes = await normalize("?%75tm_source=x&x=a%20b&x=~%2f&flag&&ref&ref=2&z=+#part");
  assert.deepEqual(writes, [{ state: { page: 2 }, url: base + "?x=a%20b&x=~%2f&flag&&z=+#part" }]);
  assert.deepEqual(await normalize("?ref=1#part"), [{ state: { page: 2 }, url: base + "#part" }]);
});

test("最も具体的なドメインの override でもグローバルの保護を維持する", async () => {
  const writes = await normalize("?ref=1&STATE=2&drop=3&keep=4", {
    keyMatch: "case_insensitive",
    domainRules: [
      { host: "example.test", includeSubdomains: true, mode: "bypass" },
      { host: "sub.example.test", mode: "custom", mergeStrategy: "override",
        removeAllowlist: ["drop", "keep", "state"], protectList: ["keep"] }
    ]
  });
  assert.equal(writes[0].url, base + "?ref=1&STATE=2&keep=4");
});

test("extend では削除対象を追加し、ホスト名の部分一致では除外しない", async () => {
  const writes = await normalize("?ref=1&drop=2&keep=3", {
    domainRules: [
      { host: "ub.example.test", includeSubdomains: true, mode: "bypass" },
      { host: "example.test", includeSubdomains: true, mode: "custom",
        mergeStrategy: "extend", removeAllowlist: ["drop"] }
    ]
  });
  assert.equal(writes[0].url, base + "?keep=3");
});

test("無効、除外、署名付き、削除対象なしの場合は履歴を変更しない", async () => {
  assert.deepEqual(await normalize("?ref=1", { enabled: false }), []);
  const rule = { host: "example.test", includeSubdomains: true, mode: "bypass" };
  assert.deepEqual(await normalize("?ref=1", { domainRules: [rule] }), []);
  for (const key of ["sig", "Signature", "X-Amz-Signature", "X-Goog-Signature"]) {
    assert.deepEqual(await normalize("?ref=1&" + key + "=test"), []);
  }
  assert.deepEqual(await normalize("?REF=1"), []);
});
