# PDF Glide for Paseo

[English](README.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | [繁體中文（台灣）](README.zh-TW.md) | [한국어](README.ko.md) | [Tiếng Việt](README.vi.md)

Search every page of a workspace PDF, highlight text and jump between bookmarks or thumbnails without leaving Paseo.

![Full-document search](docs/desktop-preview.png)

| Highlight mode | Bookmarks and thumbnails |
| --- | --- |
| ![Highlight mode](docs/mobile-preview.png) | ![Bookmarks and thumbnails](docs/navigation.png) |

The reader follows Paseo’s language setting and supports English, Japanese, Simplified Chinese, Korean, Spanish, French, Brazilian Portuguese, Russian and Arabic. Other languages fall back to English. PDF text and bookmark titles stay in their original language.

## Features

- Search all pages without case sensitivity, including phrases spanning whitespace or line breaks. View match counts, highlights, page numbers and excerpts; jump between matches.
- Drag the right-hand scrollbar to move through the document in normal or full-screen mode, jump to a page, fit to width, zoom (50–200%), and use a shared horizontal scrollbar when zoomed.
- On touchscreens, hold until the text is selected, then slide in either direction or across lines on the same page. Hold an English word to select it. Drag either handle to refine the range. Tap outside to clear. The selection menu **⋯** includes **Select all** for the current page. Choose **Copy** or **Highlight**. Tap a yellow highlight and choose **Remove** to clear it. Overlapping highlights merge. Up to 200 ranges are kept as offsets in Paseo tab state, without the text. Restoring them requires the same file revision and retained tab state.
- On desktop and web, drag across text on one page and press **Ctrl+C** (**⌘C** on Mac) or click **Copy**. Press Esc to clear. Image-only scans have no text layer. For pages exceeding 30,000 characters, use **» → Read page text**.
- Load the document outline (PDF bookmarks), page thumbnails and selectable/copyable page text on demand.
- Fit the whole page, rotate by 90°, and restore the reading position, zoom, rotation and horizontal position on reload.
- Enter or leave full screen in Paseo with one button; use Escape on desktop/web or Android Back to exit.
- Keep page images stable while scrolling and reuse extracted text for repeat searches. Opaque grayscale pages can use single-channel PNG without losing detail.
- Render visible pages first, prefetch adjacent pages, cache rendered images in bounded memory, and reload when the PDF changes.
- Responsive React Native interface for desktop, web, iPhone and Android; no Office converter or external PDF command required.

## Installation

Requires Paseo 0.13.0+ and Node.js 22+ with npm on the daemon host. Keep Paseo, the daemon and the mobile client up to date. The first installation requires internet access.

Enable plugins in Paseo Settings → Plugins, paste the following URL into **Plugin source**, and select **Install plugin**:

`https://github.com/akikuno/pdf-glide.git`

Alternatively, run on the daemon host:

```sh
paseo plugin install https://github.com/akikuno/pdf-glide.git
```

Paseo installs the pinned dependencies automatically. For an existing installation, run:

```sh
paseo plugin update paseo-pdf-reader
```

The internal ID remains `paseo-pdf-reader` for compatibility. The human-readable version appears at the start of the plugin description; the Version field for direct Git installations shows the exact Git commit. The custom PNG icon is included for registry listings; unlisted Git installations currently use an initial in Paseo's header.

### Optional local installation on Windows (PowerShell)

1. Extract the ZIP into a permanent folder.
2. Open PowerShell in that folder and run:

```powershell
cd "C:\Users\<username>\Documents\pdf-glide"
npm ci --omit=dev --ignore-scripts
paseo plugin install (Get-Location).Path
paseo plugin ls
```

Enable plugins in Settings → Plugins. Keep the source folder after installation; reinstall or use Reload after updating it. If the `paseo` command is unavailable, use the installed npm CLI or install the dependencies as above, then enter the folder's absolute path in Plugin source and select Install plugin.

## Usage

In Files, open a PDF. If several plugins handle PDFs, choose Open with → PDF Glide. You can set it as the default viewer in Settings → Files.

On iPhone and Android, no separate plugin installation is needed. Connect the mobile app to the daemon host where PDF Glide is installed, then open a PDF in Files.

The toolbar groups page controls on the left, zoom in the center and tools on the right. On narrow screens, open **»** for tools that do not fit. Full screen stays on the toolbar.

| Control | Action |
| --- | --- |
| Page number | Enter a page number and press **Enter** or tap outside the field. On wider screens, the up and down arrows move to the previous and next pages. |
| Sidebar / » → Page thumbnails | Switch between **Pages** (thumbnails) and **Outline** (PDF bookmarks). The sidebar button reopens the last tab you used while the same document is open. |
| Zoom menu | Choose **Fit page to width**, **Fit whole page** or a preset from 50% to 200% in 25-point steps. |
| Highlighter | Turn on the marker and drag across text to highlight it. On touch devices, long-press and select. Tap a highlight to remove it. |
| » → Outline | Use the arrows to fold bookmark branches and the titles to jump to pages. |
| Magnifier / Search | On desktop and web, Ctrl+F or ⌘+F opens PDF search, including in full screen. Press Enter to search all pages and Enter again for the next match. Search also matches English words split by a hyphen at a line break. |
| ‹ / › | Previous / next match |
| ↓ Download (iOS / Android) | Choose Save to Files on iPhone or iPad, or a file manager or storage app on Android. The system may suggest a generated filename. Only the original PDF is shared. |
| ↓ Download | Save the original PDF on desktop or web. Highlights added in the reader are excluded. |
| 🖨 / Ctrl+P / Cmd+P | Print the original PDF on desktop or web. If the dialog does not appear, choose Save PDF. Viewer highlights are not included. |
| Pinch | Spread two fingers on a page to zoom in, pinch to zoom out (50–200%). Scroll with one finger. |
| Ctrl + mouse wheel | Scroll up over the PDF to zoom in, down to zoom out (10 percentage points per step, 50–200%). Works in normal and full-screen views. |
| − / + | Zoom out or in. Use the shared horizontal scrollbar at the bottom when zoomed. |
| Rotate | Turn the view 90° clockwise. |
| ⛶ / Exit | Full screen hides the toolbar. Double-tap to return to 100% or zoom to 150% from 100%. Tap Exit at the top right to return. |
| » | Choose **Read page text** to select and copy the current page, or **Reload PDF** to refresh the file without losing your place. |

Full screen is within Paseo; it does not hide the OS taskbar or browser chrome.

## Version history

- v0.6.3: Updated the PDFium wrapper to 3.0.1 and included third-party license notices for PDFium and its embedded components. Added missing copyright and license notices for the upstream paseo-file-viewer (DBHQ Consulting Ltd) and jpeg-js. Reading features and UI are unchanged.
- v0.6.2: Unified the full-screen and exit controls at the right end of the compact toolbar, keeping the exit control right-aligned when groups wrap. Desktop positioning and Android status-bar handling are unchanged.
- v0.6.1: Added safe top spacing to avoid overlap with the Android status bar in full screen; moved Exit to a second row in the compact layout.
- v0.6.0: Added in-app full screen, retaining search results, zoom, reading position and the existing page cache across transitions.
- v0.5.0: Accelerated lossless PNG encoding and reduced intermediate memory allocations without changing JPEG quality, rendering resolution or PNG compression.
- v0.4.0: Improved scrolling, cache access, reloading changed PDFs, horizontal navigation to matches, page numbers, highlight coordinates and toolbar clipping; added fallback for non-embedded Japanese fonts.

## Development and verification

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
```

Tests render synthetic PDFs with PDFium and check PNG/JPEG output, text, search coordinates, caching, rotation/crop geometry and license copies. They do not modify Paseo settings or user workspace files. See [verification results](docs/VERIFICATION.md) (English). Native-device testing on Windows, iPhone and Android is still pending; verify in your own environment.

## Security and limitations

- PDFs are processed by a PDFium WebAssembly worker inside the daemon, not sent to an external conversion service. Page images and search results reach the client through Paseo's existing connection.
- Dependencies are pinned in the npm lockfile; npm lifecycle scripts are disabled during installation.
- Access is limited to PDFs within the workspace; realpath containment rejects paths and symbolic links resolving outside it. Paseo plugins run as trusted code with daemon privileges.
- Limits: 64 MiB per PDF, 3,000 pages, rendering dimensions and concurrent requests. Extreme page dimensions are unsupported.
- Search uses the PDF text layer, not OCR. Image-only scans cannot be searched. Encrypted or password-protected PDFs cannot be viewed.
- Every search scans all pages and counts all matches; only the first 3,000 matches can be displayed, navigated to and highlighted. PDF text order and character mappings can affect results; highlights may be offset in unusual PDFs.
- Some PDFs with non-embedded Japanese fonts use an existing font on the daemon host (e.g., MS Gothic, Yu Gothic, Meiryo or Noto Sans CJK). No fonts are downloaded; missing fonts or compressed-only font metadata can still cause missing text.
- Outline requires embedded PDF bookmarks. Link interaction, OCR and editing annotations in the PDF are unsupported. The Text panel also supports copying. Reading position is stored in client/tab state; the PDF itself remains unchanged.
- Pages appear as a preview first. When needed, visible regions are rendered again from the PDF at higher resolution. Text may briefly look soft after scrolling or zooming. Scans retain the limitations of their original resolution.
- Image-heavy pages may use JPEG to reduce transfer size, with some loss of fine detail. Pinch, use the zoom buttons or hold Ctrl while scrolling.

## License

PDF Glide is licensed under MIT. The PDFium worker and parts of workspace path resolution are adapted from [nkwib/paseo-doc-viewer](https://github.com/nkwib/paseo-doc-viewer) (MIT); the path resolution logic also derives from [DBHQ paseo-file-viewer](https://github.com/dbhq-uk/paseo-file-viewer) (MIT).

See [LICENSE](LICENSE), [NOTICE](NOTICE) and [third-party licenses](third-party-licenses/). PDFium and its embedded components, jpeg-js and pngjs retain their respective licenses. Include the applicable notices and licenses when distributing a compiled or bundled copy.
