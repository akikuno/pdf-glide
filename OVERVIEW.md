PDF Glide opens PDF files directly in Paseo's file panel. Read multi-page documents in a continuous vertical view, search the entire document, and jump between highlighted matches.

## Reading and navigation

- Fit a page to the available width or height, zoom, rotate, and scroll horizontally when zoomed.
- Jump to a page, open the document's bookmarks, browse page thumbnails, or copy text from the current page.
- Resume your reading position when a document is reloaded. The PDF itself is not modified.
- Visible pages are rendered first. Adjacent pages are prefetched, and recently rendered pages are cached in memory.

## Setup

Requires Paseo 0.13.0 or later and Node.js 22 or later with npm on the daemon host. Dependency installation needs internet access. No separate PDF application, Office converter, account, or API key is required. Desktop and mobile clients use the same file panel through their connected daemon. Native iOS, Android, and Windows device testing is pending; desktop and mobile-width web layouts have been tested.

## Data access and limitations

PDF Glide resolves PDF paths within the selected workspace and reads the file on the Paseo daemon. The PDF is rendered locally with PDFium WebAssembly. Page images, extracted text and search results travel to the connected Paseo client through Paseo's existing connection; the plugin does not send documents to an independent conversion service or an AI provider. It does not edit PDFs or write reading data into the workspace. Reading position is saved in the client tab state. The plugin may read supported fonts already installed on the daemon host for non-embedded Japanese text; no fonts or software are downloaded during reading.

Search requires a PDF text layer; image-only scans need OCR elsewhere. Password-protected PDFs are not supported. Files are limited to 64 MiB and 3,000 pages. Text and line art are generally encoded as lossless PNG; photographic or complex pages can use JPEG and very large page rasters may be scaled to bound the transfer size. On touchscreens, hold the first character and tap the last on a page. On desktop, drag to select. Copy the selection or highlight it in yellow. Highlight locations are saved in tab state, without modifying the PDF. Pinch to zoom on touchscreens, or hold Ctrl while scrolling with a mouse wheel. Annotation editing is not supported.
