# PDF Glide for Paseo

[English](README.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | [繁體中文（台灣）](README.zh-TW.md) | [한국어](README.ko.md) | [Tiếng Việt](README.vi.md)

專為 [Paseo](https://github.com/getpaseo/paseo) 設計的 PDF 檔案面板。在 AI 代理程式的工作區中直接閱讀 PDF，支援全文搜尋、連續捲動與應用程式內的全螢幕閱讀。

![全文搜尋](docs/desktop-preview.png)

| 螢光筆 | 目錄與縮圖 |
| --- | --- |
| ![螢光筆](docs/mobile-preview.png) | ![目錄與縮圖](docs/navigation.png) |

## 功能

- 搜尋 PDF 的所有頁面，不區分大小寫，支援跨越空白字元或換行的詞句。顯示符合項目數量、醒目提示、頁碼及摘錄，可在符合項目之間跳轉。
- 跨頁連續垂直捲動、跳轉至指定頁面、符合頁面寬度、縮放（50–200%）；放大後可使用所有頁面共用的水平捲軸。
- 視需要載入文件目錄（PDF 書籤）、頁面縮圖及可選取、複製的頁面文字。
- 顯示完整頁面、以 90° 為單位旋轉，重新載入時還原閱讀位置、縮放比例、旋轉角度和水平位置。
- 一鍵進入或離開 Paseo 應用程式內的全螢幕模式；桌面版與網頁版可按 Esc 離開，Android 可使用返回操作。
- 優先轉譯可見頁面，預先載入相鄰頁面，將已轉譯的影像存入有容量上限的記憶體快取，並在 PDF 變更時重新載入。
- 採用 React Native 的響應式介面，適用於桌面版、網頁版、iPhone 和 Android；不需要 Office 轉換工具或外部 PDF 指令。

## 安裝

需要 Paseo 0.13.0 以上版本，以及背景服務（daemon）主機上的 Node.js 22 以上版本和 npm。建議將 Paseo、背景服務及行動用戶端更新至最新版本。首次安裝需要網路連線。

在 Paseo 的 Settings → Plugins 啟用外掛，將下列網址貼到 **Plugin source**，然後選擇 **Install plugin**：

`https://github.com/akikuno/pdf-glide.git`

也可以在背景服務主機上執行：

```sh
paseo plugin install https://github.com/akikuno/pdf-glide.git
```

Paseo 會自動安裝版本已鎖定的相依套件。若要更新已安裝的外掛，請執行：

```sh
paseo plugin update paseo-pdf-reader
```

為了維持相容性，內部 ID 仍為 `paseo-pdf-reader`。版本號會顯示於外掛說明的開頭；直接從 Git 安裝時，Version 欄位顯示確切的 Git 提交版本。自訂 PNG 圖示供外掛登錄清單使用；目前未列於清單中的 Git 安裝會在 Paseo 標題列顯示首字母。

### Windows 本機安裝（選用，PowerShell）

1. 將 ZIP 解壓縮至固定資料夾。
2. 在 PowerShell 中進入該資料夾並執行：

```powershell
cd "C:\Users\<username>\Documents\pdf-glide"
npm ci --omit=dev --ignore-scripts
paseo plugin install (Get-Location).Path
paseo plugin ls
```

請在 Settings → Plugins 中啟用外掛。安裝後請保留原始碼資料夾；更新後重新安裝或使用 Reload。若無法使用 `paseo` 指令，請使用透過 npm 安裝的 CLI，或依上述方式安裝相依套件，再於 Plugin source 輸入資料夾的絕對路徑並選擇 Install plugin。

## 使用方式

在 Files 中開啟 PDF。如果多個外掛都能處理 PDF，請選擇 Open with → PDF Glide。可在 Settings → Files 將其設為預設檢視器。

iPhone 和 Android 不需要另外安裝外掛。使用手機應用程式連線至已安裝 PDF Glide 的背景服務主機，再於 Files 開啟 PDF。

| 操作 | 功能 |
| --- | --- |
| 放大鏡 / Search | 輸入關鍵字並搜尋全文。符合項目數量會隨搜尋進度增加。 |
| ‹ / › | 上一個 / 下一個符合項目 |
| 🖨 / Ctrl+P / Cmd+P | 桌面版和網頁版可列印原始 PDF。窄螢幕請開啟 »。若未顯示列印對話框，請選擇 Save PDF。不包含閱讀器中的醒目提示。 |
| 頁碼 | 輸入頁碼後按 Enter 鍵或輕點輸入框外即可跳頁。螢幕較寬時也可以用上下箭頭翻頁。 |
| 縮放選單 | 選擇 Fit page to width（符合寬度）、Fit whole page（整頁顯示）或 50% 至 200% 的縮放比例。 |
| − / + | 縮放；放大後使用底部共用水平捲軸。 |
| » → Reload PDF | 重新載入並保留閱讀位置 |
| ⛶ / Exit | 進入 / 離開應用程式內的全螢幕 |
| » | 開啟目錄、頁面縮圖、文字（選取與複製）及工具列容納不下的其他工具。 |

全螢幕功能僅作用於 Paseo 應用程式內，不會隱藏作業系統工作列或瀏覽器外框。

## 版本紀錄

- v0.6.3：將 PDFium 包裝函式庫更新至 3.0.1，收錄 PDFium 及其內嵌元件的第三方授權聲明，並補充上游 paseo-file-viewer（DBHQ Consulting Ltd）與 jpeg-js 的著作權及授權聲明。閱讀功能與介面不變。
- v0.6.2：將精簡版面中的全螢幕與離開按鈕統一配置於工具列右端；操作群組換行時，離開按鈕仍靠右對齊。桌面版配置與 Android 狀態列處理不變。
- v0.6.1：新增 Android 全螢幕的頂部安全留白，避免與狀態列重疊；將精簡版面中的 Exit 移至第二列。
- v0.6.0：新增應用程式內的全螢幕模式，切換時保留搜尋結果、縮放比例、閱讀位置及現有頁面快取。
- v0.5.0：加速無失真 PNG 編碼，減少中間影像的記憶體配置；JPEG 品質、轉譯解析度與 PNG 壓縮方式不變。
- v0.4.0：改善捲動、快取、PDF 變更後重新載入、符合項目的水平定位、頁碼、醒目提示座標及工具列截斷問題；新增未內嵌日文字型的替代方案。

## 開發與驗證

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
```

測試以 PDFium 轉譯合成 PDF，檢查 PNG/JPEG 輸出、文字、搜尋座標、快取、旋轉與裁切後的尺寸以及授權文件。不會修改 Paseo 設定或使用者工作區檔案。請參閱[驗證結果](docs/VERIFICATION.md)（英文）。Windows、iPhone 和 Android 的實機最終測試尚未完成，請於自己的環境中確認。

## 安全性與限制

- PDF 由背景服務內的 PDFium WebAssembly 工作執行緒處理，不會傳送至外部轉換服務。頁面影像及搜尋結果透過 Paseo 既有的連線傳送至用戶端。
- npm 相依套件的版本由鎖定檔固定；安裝時停用 npm 生命週期指令碼。
- 僅能存取工作區內的 PDF；透過 realpath 檢查拒絕解析至工作區外的路徑與符號連結。Paseo 外掛會以受信任程式碼身分、使用背景服務的權限執行。
- 每份 PDF 上限為 64 MiB、3,000 頁；轉譯尺寸與同時請求數量也有限制，不支援極端頁面尺寸。
- 文字搜尋依賴 PDF 的文字層，未實作 OCR。只有影像的掃描檔無法搜尋；不支援檢視加密或受密碼保護的 PDF。
- 每次搜尋皆掃描所有頁面並統計全部符合項目，但只有前 3,000 項可顯示、跳轉及醒目提示。PDF 內部文字順序與字元對應可能影響搜尋結果；特殊 PDF 的醒目提示位置可能偏移。
- 部分未內嵌日文字型的 PDF 會使用背景服務主機上既有的字型（如 MS Gothic、Yu Gothic、Meiryo、Noto Sans CJK）。不會額外下載字型；若缺少字型，或字型資訊僅存在於壓縮物件內，文字仍可能無法顯示。
- 目錄需要 PDF 內嵌書籤。長按後在同一頁內左右或跨行拖曳，用兩端的控制點調整範圍，即可複製或標記。暫不支援連結操作、OCR 或註解編輯；可在 Text 面板選取並複製當前頁面的文字。閱讀位置保存在用戶端與 Paseo 分頁狀態中，不會修改 PDF 原始檔。
- 影像較多的頁面可能使用 JPEG 以減少傳輸量，部分細節可能失真。可用雙指張開或捏合來縮放頁面。

## 授權

PDF Glide 採用 MIT 授權。PDFium 工作執行緒及部分工作區路徑解析邏輯源自 [nkwib/paseo-doc-viewer](https://github.com/nkwib/paseo-doc-viewer)（MIT）；路徑解析邏輯的上游程式碼亦來自 [DBHQ paseo-file-viewer](https://github.com/dbhq-uk/paseo-file-viewer)（MIT）。

請參閱 [LICENSE](LICENSE)、[NOTICE](NOTICE) 與[第三方授權文件](third-party-licenses/)。PDFium 及其內嵌元件、jpeg-js 和 pngjs 各自保有其授權條款。散布已編譯或已封裝的副本時，請隨附適用的著作權聲明及授權文件。
