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

function openPage(query, { hidden = false, settings = {}, nextUrl } = {}) {
  const location = new URL(base + query);
  const document = Object.assign(new EventTarget(), { hidden });
  let reads = 0;
  const writes = [];
  const history = {
    state: { page: 2 },
    replaceState(state, title, url) { writes.push({ state, url }); }
  };
  const sync = {
    async get() {
      reads++;
      if (nextUrl) location.href = nextUrl;
      return { config: { ...defaults, ...settings } };
    }
  };
  const done = vm.runInNewContext(script, { URL, document, location, history, chrome: { storage: { sync } } });
  return {
    done, location, writes,
    get reads() { return reads; },
    setHidden(value) {
      document.hidden = value;
      document.dispatchEvent(new Event("visibilitychange"));
    }
  };
}

async function normalize(query, settings = {}, nextUrl) {
  const page = openPage(query, { settings, nextUrl });
  await page.done;
  return page.writes;
}

test("クエリが空なら設定を取得しない", async () => {
  for (const query of ["", "?", "#?ref=1"]) {
    const page = openPage(query);
    await page.done;
    assert.equal(page.reads, 0);
    assert.deepEqual(page.writes, []);
  }
});

test("非表示のタブでは初回表示時に一度だけ設定を取得して URL を変更する", async () => {
  const page = openPage("?ref=1", { hidden: true });
  assert.equal(page.reads, 0);
  assert.deepEqual(page.writes, []);
  page.setHidden(false);
  await page.done;
  page.setHidden(true);
  page.setHidden(false);
  assert.equal(page.reads, 1);
  assert.deepEqual(page.writes, [{ state: { page: 2 }, url: base }]);
});

test("初回表示までに URL が変わったら設定を取得せず、移動先のクエリを残す", async () => {
  const page = openPage("?ref=1", { hidden: true });
  page.location.href = base + "next?ref=2";
  page.setHidden(false);
  await page.done;
  assert.equal(page.reads, 0);
  assert.deepEqual(page.writes, []);
});

test("初回表示までに追加された除外ルールを適用する", async () => {
  const settings = { domainRules: [] };
  const page = openPage("?ref=1", { hidden: true, settings });
  settings.domainRules = [{ host: "example.test", includeSubdomains: true, mode: "bypass" }];
  page.setHidden(false);
  await page.done;
  assert.equal(page.reads, 1);
  assert.deepEqual(page.writes, []);
});

test("設定取得中にフラグメントだけが変わってもクエリを削除しない", async () => {
  assert.deepEqual(await normalize("?ref=1#old", {}, base + "?ref=1#new"), []);
});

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
