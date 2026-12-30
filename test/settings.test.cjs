const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { setImmediate } = require("node:timers/promises");
const { test } = require("node:test");
const vm = require("node:vm");

const host = "example.test";
const bypass = { host, includeSubdomains: true, mode: "bypass" };

function storage(domainRules = []) {
  return {
    config: {
      schemaVersion: 1, enabled: true, keyMatch: "case_sensitive",
      globalRemoveAllowlist: ["ref"], globalProtectList: ["state"], domainRules
    },
    writes: 0,
    async get() { return { config: structuredClone(this.config) }; },
    async set({ config }) {
      this.config = structuredClone(config);
      this.writes++;
    }
  };
}

async function openPage(page, sync, hostname = host) {
  const fields = {};
  function element() {
    return {
      value: "", checked: false, children: [], style: {},
      addEventListener(event, handler) { this[event] = handler; },
      appendChild(child) { this.children.push(child); },
      set innerHTML(value) { this.children = []; },
      setAttribute() {},
      focus() { this.focused = true; }
    };
  }
  const document = {
    ...element(),
    getElementById(id) { return fields[id] ??= element(); },
    createElement: element,
    querySelectorAll() { return fields.rules.children.map(row => row.children[0]); }
  };
  const read = file => readFileSync(join(__dirname, "..", file), "utf8");
  for (const [, id] of read(page + ".html").matchAll(/id="(\w+)"/g)) document.getElementById(id);
  const chrome = { storage: { sync }, tabs: { query: async () => [{ url: `https://${hostname}/` }] } };
  const navigator = { locks: { request: (name, run) => run() } };
  await vm.runInNewContext(read("config.js") + "\n" + read(page + ".js"), { document, chrome, navigator, URL });
  return fields;
}

test("古いオプション画面では追加された除外を上書きせず、編集中の入力を残す", async () => {
  const sync = storage();
  const options = await openPage("options", sync);
  options.globalProtectList.value = "state\nkeep";
  const popup = await openPage("popup", sync);
  popup.addBypass.click();
  await setImmediate();
  await options.save.click();
  assert.equal(sync.writes, 1);
  assert.equal(sync.config.domainRules[0].host, host);
  assert.equal(options.globalProtectList.value, "state\nkeep");
  assert.match(options.status.textContent, /再読み込み/);
});

test("ルールの編集と連続保存を競合と誤判定しない", async () => {
  const sync = storage([bypass]);
  const options = await openPage("options", sync);
  const input = options.rules.children[0].children[0];
  input.value = " Shop.Example.Test ";
  input.input();
  await options.save.click();
  assert.equal(sync.config.domainRules[0].host, "shop.example.test");
  sync.config = Object.fromEntries(Object.entries(sync.config).reverse());
  options.enabled.checked = false;
  await options.save.click();
  assert.equal(sync.writes, 2);
  assert.equal(sync.config.enabled, false);
});

test("ホスト名の大文字と前後の空白だけが違う重複は保存せず、該当行を示す", async () => {
  const sync = storage([bypass]);
  const options = await openPage("options", sync);
  options.addRule.click();
  const input = options.rules.children[1].children[0];
  input.value = " EXAMPLE.TEST ";
  input.input();
  await options.save.click();
  assert.equal(sync.writes, 0);
  assert.match(options.status.textContent, /重複/);
  assert.ok(input.focused);
  input.value = "shop.example.test";
  input.input();
  await options.save.click();
  assert.equal(sync.config.domainRules.length, 2);
});

test("ポップアップで同じホストを再保存してもサブドメインの除外を維持する", async () => {
  const sync = storage([bypass]);
  const popup = await openPage("popup", sync);
  assert.equal(popup.includeSubdomains.checked, true);
  popup.addBypass.click();
  await setImmediate();
  assert.equal(sync.writes, 1);
  assert.deepEqual(sync.config.domainRules, [bypass]);
});

test("ポップアップを開いた後に別の画面で広げた除外範囲を上書きしない", async () => {
  const sync = storage([{ ...bypass, includeSubdomains: false }]);
  const popup = await openPage("popup", sync);
  sync.config.domainRules = [bypass];
  popup.addBypass.click();
  await setImmediate();
  assert.equal(sync.writes, 0);
  assert.match(popup.warn.textContent, /変更/);
  assert.equal(popup.includeSubdomains.checked, true);
});

test("親のルールが適用されていても、チェック欄は入力中のホストと完全一致する設定を使う", async () => {
  const popup = await openPage("popup", storage([bypass]), "shop.example.test");
  assert.equal(popup.includeSubdomains.checked, false);
  popup.hostInput.value = " EXAMPLE.TEST ";
  popup.hostInput.input();
  assert.equal(popup.includeSubdomains.checked, true);
  popup.hostInput.value = "other.test";
  popup.hostInput.input();
  assert.equal(popup.includeSubdomains.checked, false);
});

test("以前の設定に重複があればポップアップで更新・削除せず、オプションで修正できる", async () => {
  const sync = storage([bypass, { host: " EXAMPLE.TEST ", mode: "inherit" }]);
  const popup = await openPage("popup", sync);
  for (const button of [popup.addBypass, popup.removeApplied]) {
    button.click();
    await setImmediate();
    assert.equal(sync.writes, 0);
    assert.match(popup.warn.textContent, /重複/);
  }
  const options = await openPage("options", sync);
  options.rules.children[1].children[3].click();
  await options.save.click();
  assert.deepEqual(sync.config.domainRules, [bypass]);
});
