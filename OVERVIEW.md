PDF Glide opens PDFs in Paseo’s file panel. Keep a paper beside your work, find a passage and mark it for later. Switch to full screen to read without the toolbar.

The reader follows Paseo’s language setting and supports English, Japanese, Simplified Chinese, Korean, Spanish, French, Brazilian Portuguese, Russian and Arabic. Other languages fall back to English. PDF text and bookmark titles stay in their original language.

## Find a passage

Choose the magnifier or press **Ctrl+F** (**⌘F** on Mac) on desktop and web. Search across pages, read the excerpt and step through matches. For a long report, open **⋯ → Contents** to expand or collapse nested PDF bookmarks. **Pages** opens the thumbnail list at your current page.

## Mark a sentence

Turn on the **highlighter** with the yellow underline. Drag across text on a computer. On a touchscreen, hold a word, slide across the lines on that page and lift your finger. On narrow screens the marker is under **⋯**. Select an existing mark and choose **Remove** to erase it.

## Read and share

- Drag the right scrollbar to move through the document. Pinch or use Ctrl with the mouse wheel to zoom from 50% to 200%. Rotate the view or fit it to the panel.
- Choose **Download** to save the original PDF. On iOS and Android this opens the system share sheet where supported. Desktop and web also support printing.
- Your position and up to 200 highlight ranges stay in Paseo’s tab state. Marks require the same PDF revision and retained tab state. Downloads and prints contain the original pages without these marks.

## Read beside GroupDock cards

With GroupDock 0.7.0 or later on the same host, a PDF link in a conversation card opens here, beside the cards, in the web and desktop apps. Position and marks made there last until the app is reloaded; open the PDF in its workspace to keep them in a tab.

## Requirements and limits

The previews use a browser at desktop and phone widths. Native iOS and Android behavior has not been verified on physical devices.

Use Paseo 0.13.0 or later with Node.js 22 or later and npm on the daemon host. Installation requires internet access. PDF Glide reads workspace PDFs and may use installed Japanese fonts on that host. Page images and text travel over your Paseo connection. No external conversion service or API key is needed.

Files can be up to 64 MiB and 3,000 pages. Password-protected PDFs are unsupported. Search and selection need a text layer. Image-only scans need OCR first. Search counts all matches and lets you navigate the first 3,000.
