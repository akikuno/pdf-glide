# PDF Glide for Paseo

[English](README.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | [繁體中文（台灣）](README.zh-TW.md) | [한국어](README.ko.md) | [Tiếng Việt](README.vi.md)

[Paseo](https://github.com/getpaseo/paseo)のPDF専用ファイルパネルです。エージェントのワークスペース内でPDFを直接閲覧でき、文書全体の検索、連続スクロール、アプリ内の全画面表示に対応しています。

| デスクトップ | スマホ幅のブラウザ |
| --- | --- |
| ![デスクトップでの検索](docs/desktop-preview.png) | ![スマホ幅での検索](docs/mobile-preview.png) |

## 機能

- PDF全ページを検索。大文字・小文字を区別せず、空白や改行をまたぐ語句にも対応。検索件数、ハイライト、ページ番号、抜粋を表示し、前後の一致へ移動。
- ページ間の連続縦スクロール、ページジャンプ、幅に合わせる表示、拡大・縮小（100〜250%）、全ページ共通の横スクロールバー。
- デスクトップ・Webでは、同じページ内の本文をマウスでドラッグし、**Ctrl+C**（Macは **⌘C**）または **Copy** でコピーできます。Escで選択を解除します。
- 目次（PDF内のしおり）、サムネイル、現在のページの全文表示・コピーは「⋯」から開けます。画像のみのページでは文字を選択できません。1ページが3万文字を超える場合は「Text」を使ってください。
- ページ全体表示、90°単位の回転、再読み込み時の閲覧位置・ズーム・回転・横位置の復元。
- ボタン1つでPaseo内の全画面表示を切り替え。PC・WebではEscキー、Androidでは戻る操作でも解除可能。
- 表示中のページを優先して描画し、前後のページを先読み。描画済み画像を上限付きのメモリキャッシュに保持し、PDFの変更時は再読み込み。
- React NativeベースでPC・Web・iPhone・Androidに対応。Office変換ツールや外部PDFコマンドは不要。

## インストール

Paseo 0.13.0以上と、daemonホスト上のNode.js 22以上・npmが必要です。Paseo本体・daemon・モバイルクライアントを最新版にそろえることを推奨します。初回インストールにはインターネット接続が必要です。

PaseoのSettings → Pluginsでプラグインを有効化し、**Plugin source** に以下のURLを入力して **Install plugin** を選択します。

`https://github.com/akikuno/pdf-glide.git`

またはdaemonホストで以下を実行します。

```sh
paseo plugin install https://github.com/akikuno/pdf-glide.git
```

Paseoが固定された依存関係を自動でインストールします。既存のインストールを更新するには以下を実行します。

```sh
paseo plugin update paseo-pdf-reader
```

互換性のため、内部IDは`paseo-pdf-reader`のままです。バージョン番号はプラグイン説明の先頭に表示されます。Gitから直接インストールした場合、Version欄には正確なGitコミットが表示されます。独自のPNGアイコンはレジストリ掲載用です。未掲載のGitインストールでは、現在Paseoのヘッダーに頭文字が表示されます。

### Windowsでのローカルインストール（任意・PowerShell）

1. ZIPを展開し、固定フォルダーに保存します。
2. PowerShellでそのフォルダーに移動し、次を実行します。

```powershell
cd "C:\Users\<username>\Documents\pdf-glide"
npm ci --omit=dev --ignore-scripts
paseo plugin install (Get-Location).Path
paseo plugin ls
```

Settings → Pluginsでプラグインを有効化してください。インストール後もソースフォルダーを消さず、更新後は再インストールまたはReloadを行います。`paseo`コマンドが使えない場合は、npmで導入済みのCLIを使うか、上記の方法で依存関係をインストールしたうえでPlugin sourceにフォルダーの絶対パスを入力し、Install pluginを選択します。

## 使い方

FilesからPDFを開きます。複数のプラグインがPDFを扱う場合は、Open with → PDF Glideを選択してください。Settings → Filesで既定のビューアに設定できます。

iPhone・Androidには別途プラグインをインストールする必要はありません。PDF Glideをインストールしたdaemonホストにスマホアプリから接続し、FilesからPDFを開きます。

| 操作 | 機能 |
| --- | --- |
| Find / Search | 検索語を入力し、文書全体を検索。検索中は件数が増加します。 |
| ‹ / › | 前・次の一致へ移動 |
| Go | 入力したページに移動 |
| Fit | ページ幅に合わせる |
| Ctrl＋マウスホイール | PDF本文の上で上に回すと拡大、下に回すと縮小（10ポイント刻み、100〜250%）。通常表示・全画面表示に対応。 |
| − / + | 拡大・縮小。拡大時は下部の共通横スクロールバーで移動。 |
| ↻ | 閲覧位置を保持して再読み込み |
| ⛶ / Exit | アプリ内の全画面表示・解除 |
| ⋯ | Contents（目次）、Pages（サムネイル）、Text（選択・コピー）、Fit page（全体表示）、Rotate ↻（回転） |

全画面表示はPaseoアプリ内の機能です。OSのタスクバーやブラウザの枠までは非表示にしません。

## 更新履歴

- v0.6.3：PDFiumラッパーを3.0.1に更新し、PDFiumと同梱コンポーネントの第三者ライセンス文書を収録。上流のpaseo-file-viewer（DBHQ Consulting Ltd）とjpeg-jsの著作権・ライセンス表示を補完。閲覧機能とUIは変更なし。
- v0.6.2：コンパクト表示の全画面表示・解除ボタンをツールバー右端に統一。操作グループが折り返す場合も解除ボタンを右寄せ。PCの配置とAndroidのステータスバー対策は変更なし。
- v0.6.1：全画面表示時のAndroidステータスバーとの重なりを防ぐ上部余白を追加。コンパクト表示のExitを2段目に移動。
- v0.6.0：アプリ内全画面表示を追加。切り替え時に検索結果・ズーム・閲覧位置・既存のページキャッシュを保持。
- v0.5.0：ロスレスPNG生成を高速化し、中間画像のメモリ確保を削減。JPEG品質、描画解像度、PNG圧縮方式は変更なし。
- v0.4.0：スクロール、キャッシュ、変更時の再読み込み、検索結果への横移動、ページ番号、ハイライト座標、ツールバーの見切れを改善。日本語の非埋め込みフォント対策を追加。

## 開発・検証

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
```

テストでは合成PDFをPDFiumで描画し、PNG/JPEG出力、テキスト、検索座標、キャッシュ、回転・切り抜き後の寸法、ライセンス文書を確認します。Paseoの設定やユーザーワークスペースのファイルを変更しません。[検証結果](docs/VERIFICATION.md)（英語）を参照してください。Windows・iPhone・Androidの実機上での最終確認は利用者環境で行ってください。

## 安全性・制約

- PDFはdaemon内のPDFium WebAssemblyワーカーで処理し、外部変換サービスには送信しません。ページ画像と検索結果はPaseoの既存接続でクライアントに届きます。
- npm依存関係はロックファイルで固定し、インストール時のnpm lifecycle scriptsは無効化しています。
- ワークスペース内のPDFのみにアクセスできます。realpathによる検証でワークスペース外に解決されるパスやシンボリックリンクを拒否します。Paseoプラグインは信頼されたコードとしてdaemonの権限で動作します。
- 1ファイル64 MiB・3,000ページまで。描画サイズ・同時要求数に上限があり、極端なページ寸法は非対応です。
- 文字検索はPDFのテキスト層が対象で、OCRはありません。画像のみのスキャンPDFは検索できず、暗号化・パスワード保護PDFの閲覧には対応していません。
- 検索ごとに全ページを走査し、全一致件数を集計します。表示・移動・ハイライトは先頭3,000件まで。PDF内部の文字順・文字マッピングによって検索結果が変わることがあり、特殊なPDFではハイライトがずれる可能性があります。
- 一部の日本語非埋め込みフォントPDFでは、daemonホスト上の既存フォント（MS Gothic、游ゴシック、メイリオ、Noto Sans CJK等）を代用します。追加ダウンロードはせず、フォントがない場合や情報が圧縮オブジェクト内にのみある場合は文字が表示されないことがあります。
- 目次はPDF内にしおりがある場合のみ表示。ページ画像上の直接文字選択、リンク操作、OCR、注釈編集は非対応です。Textパネルで現在のページのテキストを選択・コピーできます。閲覧位置はクライアント内とPaseoのタブ状態に保持し、PDF本体は変更しません。
- 画像の多いページは転送量削減のためJPEGを選択する場合があり、細部の画質が低下することがあります。ズームにはボタンまたはCtrl＋マウスホイールを使えます。

## ライセンス

PDF GlideはMITライセンスです。PDFiumワーカーとワークスペースのパス解決処理の一部は[nkwib/paseo-doc-viewer](https://github.com/nkwib/paseo-doc-viewer)（MIT）を利用しています。パス解決処理の上流には[DBHQ paseo-file-viewer](https://github.com/dbhq-uk/paseo-file-viewer)（MIT）のコードがあります。

[LICENSE](LICENSE)、[NOTICE](NOTICE)、[第三者ライセンス文書](third-party-licenses/)を参照してください。PDFiumと同梱コンポーネント、jpeg-js、pngjsにはそれぞれのライセンスが適用されます。コンパイル済みまたはバンドル済みのコピーを配布する際は、該当する著作権表示とライセンス文書を同梱してください。
