# Query Normalizer (MV3)

ブックマークや共有の前に、アドレスバーの URL から `utm_source` や `gclid` などを取り除く Chrome 拡張です。
たとえば初期設定では、検索語の `q=red%20fox` とページ内のリンク先 `#results` が残ります。

| タイミング | アドレスバーの URL |
| --- | --- |
| ページを開いたとき | `https://example.com/search?q=red%20fox&utm_source=mail&gclid=123#results` |
| 拡張が処理した後 | `https://example.com/search?q=red%20fox#results` |

**最初のリクエストには削除前のクエリが含まれます。**
拡張はページの読み込み後に一度だけクエリを処理します。URL を書き換えてもページは再読み込みされません。
バックグラウンドで開いたタブでは、初めて表示するまで設定の読み込みと URL の変更を待ちます。表示前にまとめてブックマークすると、削除前のクエリが残ります。

初回表示時や設定の取得後に URL が処理開始時と異なれば、そのページの処理を中止します。
タブを表示し直したり、同じページ内で別の画面に移動したりしても、再処理しません。

## Chrome に読み込む

Chrome ウェブストアには公開していません。デスクトップ版 Chrome のデベロッパー モードで使います。

1. アドレスバーに `chrome://extensions/` と入力して、デベロッパー モードをオンにします。
2. 手元にあるファイルに合わせて、下の表の方法で読み込みます。
3. 拡張機能の一覧に「Query Normalizer (MV3)」が表示されたら、使いたいページを開き直します。

| 手元にあるもの | 読み込み方 |
| --- | --- |
| 直下に `manifest.json` がある[拡張用 ZIP](#開発と-zip-の作成) | ZIP をそのまま拡張機能の管理画面にドロップします。 |
| GitHub の「Download ZIP」で取得したソース | 展開して、`manifest.json` があるフォルダーを選びます。 |
| Git でクローンしたリポジトリ | リポジトリのルートフォルダーを選びます。ビルドは不要です。 |

フォルダーを選ぶときは、管理画面で「パッケージ化されていない拡張機能を読み込む」を使います。
更新を繰り返す場合は、同じフォルダーのファイルを更新してください。管理画面で拡張を再読み込みしてから、対象のページも再読み込みします。

Chrome 公式ガイドにも [ZIP のドロップ](https://developer.chrome.com/docs/extensions/develop/concepts/permission-warnings) と [フォルダーからの読み込み・更新](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world?hl=ja) の手順があります。

## URL をコピーする

拡張アイコンを押し、ポップアップの「現在」に表示された URL を確認して「現在の URL をコピー」を押します。
コピー時には削除ルールを再適用しません。表示後に URL が変わるとコピーを中止するので、更新された URL を確認してからもう一度押してください。

**ログイン用のコードや共有用のトークンが残ることがあります。** 共有前にクエリと `#` 以降の内容を確認してください。

## 設定を変える

自動処理を一時的に止めるには、ポップアップで「有効」のチェックを外します。
設定の変更は、これから開くページと、バックグラウンドで初回表示を待っているタブに反映されます。

### 特定のサイトを除外する

サイトが `ref` などを機能の一部に使っていると、ブックマークを開き直したときに元の表示を再現できないことがあります。

1. 対象のサイトで拡張アイコンを押し、「ホスト名」を確認します。`example.com` のように入力し、`https://`、ポート番号、パスは省きます。
2. `shop.example.com` なども除外する場合は、`example.com` を指定して「サブドメインも含める」をオンにします。
3. 「除外ルールを追加・更新」を押し、削除前の URL を開き直します。すでに削除した値は自動で復元されません。

複数のルールが一致すると、ホスト名が最も長いルールを使います。
「適用中ルールを削除」を押すときは、ほかのサブドメインにも適用される親ドメインのルールかどうかを確認してください。

### 削除するキーと残すキーを選ぶ

ポップアップから「オプション」を開きます。「グローバル削除 allowlist」に削除したいキー名を1行に1つずつ入力し、「保存」を押します。
たとえば `ref` を全サイトで残すには、「グローバル保護リスト」に `ref` を追加します。

- 削除リストと保護リストの両方にあるキーは残します。削除対象のキーが複数回現れた場合はすべて取り除きます。
- `keyMatch` の初期値は `case_sensitive` です。`case_insensitive` にすると、キー名の大文字と小文字を区別しません。
- `sig`、`signature`、`X-Amz-Signature`、`X-Goog-Signature` のいずれかがクエリにあれば、大文字と小文字を問わず URL 全体を変更しません。ほかの形式の署名付き URL は、必要に応じてサイトを除外してください。

初期設定の一覧は [sw.js の DEFAULT_CONFIG](sw.js) にあります。

### ドメイン別ルールの使い分け

| ドメイン別ルールのモード | 動作 |
| --- | --- |
| `bypass` | このホストの URL を変更しません。 |
| `inherit` | グローバル設定を使います。親ドメインの除外から特定のホストだけを外すときに使えます。 |
| `custom` | 保存済みのドメイン別リストを使います。リストがなければグローバル設定を使います。現在の画面では、ドメイン別のキー一覧は編集できません。 |

## 権限とデータの扱い

[manifest.json](manifest.json) の `content_scripts.matches` で、自動処理の対象をクエリ付きの HTTP・HTTPS ページに絞っています。
URL はブラウザー内で処理します。拡張が閲覧履歴を独自に記録したり、開発者のサーバーへ送信したりすることはありません。

- [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) を使い、ポップアップを開いたときに現在のタブの URL を取得します。クリップボードへの書き込みはコピーボタンを押したときだけです。
- [storage](https://developer.chrome.com/docs/extensions/reference/api/storage) を使い、有効状態、キー名、ホスト名を含むルールを `chrome.storage.sync` に保存します。Chrome の同期が有効な場合は、ほかの端末にも設定が同期されます。

設定は `config` という1項目にまとめて保存します。1項目の上限は 8,192 バイトです。容量を超えたらキーやルールを減らして保存し直してください。

## 開発と ZIP の作成

リポジトリのルートで次のコマンドを実行します。[回帰テスト](test/content_script.test.cjs) は Node.js 24 の標準機能だけで実行できます。

```sh
node --test --test-isolation=none
```

手元の変更を含めて拡張用 ZIP を作るには、`mktemp`、`zip`、`unzip` を使います。
新しい一時フォルダーに、拡張に必要なファイルと `LICENSE` だけをまとめます。

```sh
out=$(mktemp -d) &&
  zip -X "$out/query-normalizer-mv3.zip" LICENSE manifest.json config.js sw.js \
    content_script.js options.html options.js popup.html popup.js &&
  unzip -t "$out/query-normalizer-mv3.zip" &&
  printf '%s\n' "$out/query-normalizer-mv3.zip"
```

最後に表示されたパスの ZIP を `chrome://extensions/` にドロップできます。

## 不具合の報告

不具合を [Issues](https://github.com/nekoruri/query-normalizer-mv3/issues) に報告するときは、実際のホスト名やトークンを架空の値に置き換えてください。

## ライセンス

[MIT License](LICENSE)
