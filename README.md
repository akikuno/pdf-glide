# PDF Glide for Paseo

A PDF-only file panel for [Paseo](https://github.com/getpaseo/paseo), with full-document text search, highlighted matches, continuous vertical scrolling, and a responsive React Native interface with an in-app full-screen reading mode.

- Search and navigate matches across all pages.
- On-demand document outline, page thumbnails and selectable/copyable page text.
- Enter and exit full screen with a single button (Escape on desktop/web, Android Back, or the on-screen exit button).
- Restore the reading position, zoom and rotation when the PDF reloads; fit the full page or rotate it without modifying the file.
- Continuous vertical scroll, a shared horizontal scrollbar when zoomed, page jump, fit-to-width, and zoom controls.
- Priority rendering of visible pages, adjacent-page prefetch, and bounded in-memory page caching; no Office converter or external PDF command.
- Designed for desktop, web, iPhone and Android. Native-device testing is still pending.

## Install directly from GitHub

Enable plugins in Paseo Settings → Plugins, then run on the daemon host:

```sh
paseo plugin install https://github.com/akikuno/pdf-glide.git
```

Or paste `https://github.com/akikuno/pdf-glide.git` into **Plugin source** in Settings → Plugins and select **Install plugin**. Paseo runs the manifest's pinned dependency installation automatically. Open a PDF in Files → Open with → PDF Glide.

For an existing installation, update it with:

```sh
paseo plugin update paseo-pdf-reader
```

The internal plugin ID remains `paseo-pdf-reader` for compatibility with existing installations.

The human-readable version appears at the start of the plugin description. Paseo's Version field for a direct Git installation shows the exact Git commit instead of the package version. The custom PNG icon is included for registry listings; Paseo currently uses an initial for the header of unlisted Git installations.

Requires Paseo 0.13.0 or later and Node.js 22+ with npm on the daemon. The initial installation needs internet access. See [verification](docs/VERIFICATION.md) and the limitations below.

| Desktop | Mobile-width browser |
| --- | --- |
| ![Desktop search](docs/desktop-preview.png) | ![Mobile search](docs/mobile-preview.png) |

[Open desktop screenshot](https://raw.githubusercontent.com/akikuno/pdf-glide/main/docs/desktop-preview.png) · [Open mobile screenshot](https://raw.githubusercontent.com/akikuno/pdf-glide/main/docs/mobile-preview.png)

## 日本語

PDF専用のPaseoファイルパネルです。PDFをエージェントのワークスペース内から直接閲覧できます。

PaseoのSettings → PluginsのPlugin sourceに上記のGitHub URLを入力してInstall pluginを押すだけで導入できます。CLIでは上記コマンドを実行してください。

## 機能

- PDF全ページの文字列検索（大文字・小文字を区別せず、空白や改行をまたぐ語句も検索）
- 検索件数、検索箇所のハイライト、前後の一致へのジャンプ、ページ番号と抜粋
- ページ間を途切れずに縦スクロール・ページジャンプ・幅に合わせた表示・拡大/縮小（100〜250%）、拡大時の画面下部の横スクロールバー（全ページ共通）
- 目次（PDF内のしおり）、サムネイル、現在のページのテキスト抽出・コピー（⋯から選択）。必要時のみ読み込み
- ページ全体表示、90°単位の回転、再読み込み時のページ位置・ズーム・横位置の復元
- React Nativeベースのファイルパネル。PC・Web・iPhone・Androidで同一コードを利用
- 表示中のページを優先して描画し、前後のページを先読み。描画済みの画像をキャッシュし、読み戻しを高速化。PDFの変更を監視し、再読み込み
- WindowsでOffice変換ツールや外部PDFコマンドをインストールする必要なし

## Windows (PowerShell)のローカルインストール（任意）

Paseo 0.13.0以降、Node.js 22以上、npmが必要です。
実際にはPaseo本体・daemon・モバイルクライアントを最新版にそろえることを推奨します。

1. ZIPを展開して、pdf-glideフォルダーを任意の固定場所に置きます。
2. PowerShellでそのフォルダーに移動し、次のコマンドを実行します。

```powershell
cd "C:\Users\<ユーザー名>\Documents\pdf-glide"
npm ci --omit=dev --ignore-scripts
paseo plugin install (Get-Location).Path
paseo plugin ls
```

PaseoのSettings → PluginsでEnable pluginsが有効になっている必要があります。
インストール後もプラグインソースのフォルダーを消さないでください。更新後は再インストールまたはPaseoのプラグインのReloadを行います。
PowerShellでpaseoコマンドが使えない場合は、npmで導入済みCLIを使うか、npm依存関係をインストールしたうえでPaseoのSettings → PluginsのPlugin sourceに展開フォルダーの絶対パスを入力し、Install pluginを押します。

3. FilesからPDFを開きます。複数のプラグインがPDFを扱う場合は、Open with → PDF Glideを選択してください。既定のビューアにする場合はSettingsのFilesでPDF Glideを選択します。

## スマホ

iPhone・Android側にはプラグインを別途インストールする必要はありません。
インストール済みのWindows等のPaseo daemonにスマホアプリから接続し、FilesからPDFを開きます。
スマホから見えるPaseoホストとプラグインのインストール先が同じことを確認してください。

- Find：文書全体を検索
- Search：検索開始（結果数は検索が完了するまで増加）
- ‹ / ›：前/次の検索結果
- Go：入力したページへジャンプ
- Fit：ページ幅に合わせる
- − / +：拡大・縮小。拡大時は画面下部の横スクロールバーで左右に移動できます。横位置はページ間で共通です
- ↻：再読み込み（閲覧位置を保持）
- ⋯：Contents（目次）、Pages（サムネイル）、Text（ページの文字選択・コピー）、Fit page（全体表示）、Rotate ↻（回転）

## v0.6.3の改善

- PDFiumのラッパーを3.0.1に更新し、PDFiumと同梱コンポーネントの第三者ライセンス文書を収録しました。
- 上流のpaseo-file-viewer（DBHQ Consulting Ltd）およびjpeg-jsの著作権・ライセンス表示を補完しました。プラグインの閲覧機能とUIは変更していません。

## v0.6.2の改善

- スマホなどコンパクト表示では、全画面表示・解除の切替ボタンを同じツールバー右端に統一しました。狭い画面では操作グループごと折り返し、解除ボタンは右寄せを維持します。PCのボタン配置とAndroidのステータスバー対策は変更していません。

## v0.6.1の修正

- Androidの全画面表示でステータスバーが操作ボタンに重なる問題を修正。上部の安全な余白を確保し、コンパクト表示では解除ボタン「Exit」を2段目に移動しました。
- ネイティブ実機での再確認が必要です。PDF描画エンジン・画質・キャッシュは変更していません。

## v0.6.0の改善

- ツールバーの「⛶」でPaseoアプリ内の全画面表示に切り替え、終了ボタンで戻れます。PCではEscキー、Androidでは戻る操作にも対応する設計です。OSのタスクバーやブラウザの枠まで非表示にする機能ではありません。
- 全画面切替時に検索結果・ズーム・読み位置を維持し、既存のページ画像キャッシュを再利用します。新しい表示幅に必要な解像度の画像のみ通常の優先順位で描画します。
- 実機の互換性確認と検証結果は[検証結果](docs/VERIFICATION.md)を参照してください。

## v0.5.0の改善

- PNG画像の生成を高速化し、中間画像のメモリ確保を削減しました。画質、JPEG品質、レンダリング解像度、PNG圧縮方式は変更していません。

## v0.4.0の改善

- 高速スクロール中は新規描画要求を抑制し、停止後の表示範囲を優先します。描画済み画像はスクロール中も表示されます。
- キャッシュ済み画像の取得が他ページの描画待ちになりにくくなりました。
- PDFファイル変更後の再表示、拡大時の検索結果への水平移動、ページ番号、検索ハイライトの座標変換、ツールバーの見切れを修正しました。
- 日本語の非埋め込みフォント対策を追加しました。

[検証結果](docs/VERIFICATION.md)

## 開発・検証

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
```

テストは合成PDFをPDFiumで実際にレンダリングし、PNG/JPEGと文字列・検索座標、キャッシュ、回転・切り抜きページの寸法を確認します。
Paseoの設定やユーザーワークスペースのファイルを書き換えません。

## 安全性・制約

- PDFの処理はdaemon内のPDFium WebAssemblyワーカーで行います。PDFを変換用の外部サービスへ送信しません。閲覧ページの画像と検索結果はPaseoの既存接続でクライアントに届きます。
- npm依存はロックファイルによって固定し、インストール時のnpm lifecycle scriptsは無効化しています。
- ワークスペース内のPDFのみアクセス可能。realpathでワークスペース外へのパス、シンボリックリンクを拒否します。Paseoプラグイン自体は信頼されたコードとしてdaemon権限で動く点に注意してください。
- 1ファイル64 MiB、3000ページまで。極端なページ寸法は非対応。レンダリングサイズと同時要求を制限しています。
- 文字検索はPDF内のテキスト層が対象です。OCRを実装していないため、画像だけのスキャンPDFは検索できません。暗号化・パスワード保護PDFには非対応です。
- 1回の検索で全ページを走査します。非常に多い一致は全件数を集計しますが、先頭3000件まで表示・移動・ハイライトできます。
- PDFの内部文字順や文字マッピングによって検索できない箇所、分割された語句があります。回転・切り抜きに対応していますが、特殊なPDFのハイライト位置にはずれが生じる可能性があります。
- 日本語フォントが埋め込まれていない一部のPDFでは、daemonホストの既存フォントをWASMに読み込んで代用します（WindowsのMS Gothic・游ゴシック・メイリオ、LinuxのNoto Sans CJK等が候補）。フォントの追加ダウンロードはしません。フォントがない場合や、PDFの圧縮オブジェクト内にのみフォント情報がある場合などは、依然として文字が表示されない可能性があります。
- 本版は0.6.3です。目次はPDF内にしおりがある場合のみ表示します。ページ画像上の直接文字選択やリンク操作、OCR、注釈編集はありません。Textパネルから現在のページのテキストをコピーできます。閲覧位置は現在のクライアント内とPaseoのタブ状態に保存し、PDF本体は変更しません。画像の多いページは転送量を削減するためJPEGを選択する場合があり、一部の細部に圧縮による画質低下が生じる可能性があります。Windows、iPhone、Androidの実機上の最終確認は利用者環境で行ってください。ズームはボタン操作で、ピンチジェスチャーには対応していません。
- プラグイン本体と依存関係の初回取得にはインターネット接続が必要です。

## ライセンス

MIT。PDFium workerとワークスペースのパス解決処理の一部にはMITライセンスの[nkwib/paseo-doc-viewer](https://github.com/nkwib/paseo-doc-viewer)を利用しています。パス解決処理の上流には[DBHQ paseo-file-viewer](https://github.com/dbhq-uk/paseo-file-viewer)のコードがあります。
[LICENSE](LICENSE)、[NOTICE](NOTICE)、[第三者ライセンス文書](third-party-licenses/)を参照してください。PDFiumおよび同梱コンポーネント、jpeg-js、pngjsにはそれぞれのライセンスが適用されます。
