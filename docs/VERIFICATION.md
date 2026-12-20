# Verification — 0.4.0 (2026-12-19)

## Automated regression tests

- TypeScript typecheck and all 12 backend tests passed, including actual PDFium
  PNG/JPEG rendering, revision invalidation, full-document search, outline and
  text extraction, page geometry, file access checks, and three new regression
  tests.
- Search boxes for the same word were compared with its rendered pixels on
  normal, rotated, cropped, and cropped + rotated pages. All six cases passed.
- A cache hit was served while an uncached page was being rendered.
- An unembedded Japanese CID-font PDF rendered with the daemon's installed
  Noto Sans CJK font. The font-specific test is skipped on machines without its
  supported test fonts. No font is downloaded or distributed by the plugin.
- Clean production-only installation and compilation with the Paseo 0.22.0
  compiler passed. The actual compiled server bundle rendered both unembedded
  Heisei and Gothic Japanese-font fixtures, including switching documents.
- All 19 additional React Native Web regression checks passed at 390, 460 and
  1200 CSS pixels. They cover clipped toolbar buttons, late-page jumps,
  horizontal navigation to search matches, revision changes and reopening a
  document. The browser tests use a local harness with a simulated Paseo
  workspace API.

## Fast-scroll benchmark

The same synthetic 120-page PDF containing images and vector objects was
rendered with the actual compiled server and client bundles for v0.3.1 and
v0.4.0. The browser viewport was 390 × 844 CSS pixels, device scale factor 2.
The browser scrolled forward one page approximately every 30 ms for 30 pages.
Three runs per version were interleaved; the measured latency is from the last
scroll command until the page 31 image is decoded and ready for paint.

| Metric (median of 3) | 0.3.1 | 0.4.0 |
| --- | ---: | ---: |
| Page requests issued | 25 | 4 |
| Wait after scrolling | 1,651 ms | 396 ms |

All runs reached page 31 without a busy error. Latency samples were
2,290 / 1,651 / 1,433 ms for 0.3.1, and 445 / 352 / 396 ms for 0.4.0.
These are local integration measurements, not mobile hardware or remote network
measurements. New raster requests pause briefly during rapid scrolling;
previously fetched images remain available.

A separate three-run daemon test requested an already cached 1500px page
while another uncached page was being rendered. Median cache response time
was 231.14 ms in 0.3.1 and 0.40 ms in 0.4.0. The underlying uncached
render continued to completion. This excludes network/client latency.

## Ordinary rendering benchmark

Three fresh-process paired runs per PDF and width, alternating order between
versions. Time includes opening the document, calculating geometry, rendering
and encoding the first raster. It excludes client decoding and network latency.
The fixtures were synthetic; the encoded image sizes were identical for both
versions in every case.

| PDF | Requested width | 0.3.1 (median) | 0.4.0 (median) |
| --- | ---: | ---: | ---: |
| Text, 20 pages | 900 px | 341 ms | 364 ms |
| Text, 20 pages | 1500 px | 465 ms | 449 ms |
| Charts, 20 pages | 900 px | 316 ms | 326 ms |
| Charts, 20 pages | 1500 px | 393 ms | 416 ms |
| Complex, 120 pages | 900 px | 504 ms | 533 ms |
| Complex, 120 pages | 1500 px | 584 ms | 540 ms |

First-page measurements fluctuate between trials; no uniform improvement is
claimed. The main performance benefit of this release is rapid scrolling and
serving cached images during other rendering work.

For reference, six trials per condition in the earlier v0.1.0 to v0.3.1 audit
showed initial open + render improving by 16.6–45.1% across the six conditions.
For the 120-page fixture at 1500 px, the median was 897 ms to 626 ms and a repeated
page request was 437 ms to 0.69 ms.

## Remaining limitations

- Native Windows, iOS and Android hardware and remote/relay latency remain
  unverified. Browser viewport tests are not native-device tests.
- Japanese fallback requires one of the known font files on the daemon host.
  The plugin checks PDF bytes for Japanese CID font/encoding markers. Documents
  whose marker exists only inside compressed objects may not trigger fallback.
  Embedded fonts remain preferred; fallback is not a guarantee of identical
  typography or support for every PDF.
- OCR, encrypted PDFs and unusual font mappings remain unsupported or may have
  incomplete results. Search highlights are covered for ordinary intrinsic
  rotation/crop cases, not every exotic PDF transform.

## 0.5.0 — Lossless PNG encoding

The RGB conversion and PNG Sub filter are fused into a single pass over the
PDFium RGBA raster. Node's native zlib CRC and the same RLE deflate parameters
are used; older Node 22 installations without native CRC keep the prior
implementation. The output dimensions, JPEG quality, PNG filter/compression,
format-selection heuristic and transfer-size cap remain unchanged.

Three interleaved, fresh-process trials per version used the same synthetic
fixtures and widths as the earlier benchmark. Results below are medians of
daemon-side timings; the next page is uncached and the PDFium document is warm.

| PDF | Width | 0.4.0 first | 0.5.0 first | 0.4.0 next | 0.5.0 next |
| --- | ---: | ---: | ---: | ---: | ---: |
| Charts (PNG) | 900 | 340 ms | 240 ms | 98 ms | 34 ms |
| Charts (PNG) | 1500 | 448 ms | 313 ms | 221 ms | 63 ms |
| Text (JPEG) | 900 | 329 ms | 447 ms | 129 ms | 130 ms |
| Text (JPEG) | 1500 | 541 ms | 526 ms | 378 ms | 339 ms |
| Complex (JPEG) | 900 | 482 ms | 418 ms | 205 ms | 153 ms |
| Complex (JPEG) | 1500 | 628 ms | 682 ms | 345 ms | 339 ms |

PNG workloads improved; JPEG encoding was not changed, and measured timings
for JPEG varied across trials. These are not mobile-device/network timings.
The first and second pages of each of the three fixtures were rendered at
requested widths 384, 900, 1500 and 2200, with the second page rotated by 90°.
All 24 v0.4.0/v0.5.0 outputs matched byte for byte, including their format,
dimensions and base64 image data. The additional PNG regression test confirms
identical PNGs for opaque and partially transparent RGBA, including row
boundaries, against the existing encoder. All 13 backend tests passed.
Production-only dependency installation and compilation with Paseo 0.22.0
passed. Registry screenshots are captures of the actual compiled file panel
using an English synthetic PDF in the React Native Web test harness. They are
not native-device screenshots or captures of the full Paseo application.

## 0.6.0 — Full screen (released 2026-12-20 JST)

[GitHub Actions run 50541415158](https://github.com/akikuno/pdf-glide/actions/runs/50541415158)
verified code commit `4d0990c8e58d2f44f8c89e15ccc6c40741912ceb`.
All six jobs passed.

| Runner | Typecheck | Backend tests | React Native Web full-screen scenarios |
| --- | --- | --- | --- |
| Windows | Pass | 13 passed | 5 passed (Chromium) |
| macOS | Pass | 12 passed, 1 skipped | 5 passed (WebKit) |
| Ubuntu | Pass | 12 passed, 1 skipped | 5 passed (Chromium on Ubuntu 24.04) |

The Japanese non-embedded font fixture was skipped on macOS and Ubuntu because
the particular fonts required by that test were unavailable. A pre-existing
Windows test-harness defect (absolute paths used directly as ESM import
specifiers) was fixed with `pathToFileURL`; the renderer itself is unchanged.

The browser harness uses React Native Web and a simulated Paseo client transport
backed by the real PDFium document service. It tested 1200×850, 320×640,
390×844, 820×1180, and 844×390 viewports, including a portrait-to-landscape
resize while full screen. It checked the page number, zoom, search query and
matched result, an app-window-sized modal, exit by the visible button or desktop
Escape, and zero new document-open or search RPCs during the mode switches.
No extra full-document search or reopen was observed in any of the 15 scenarios.

### Performance

Normal read: elapsed time from browser navigation to a visible first-page
image element, using a warm daemon cache and alternating fresh client
contexts; median of 3 measured trials per version after one warm-up.

| Runner | v0.5.0 (ms) | Candidate (ms) | Change |
| --- | ---: | ---: | ---: |
| Windows / Chromium | 304 | 313 | +3.2% |
| Ubuntu / Chromium | 227 | 236 | +3.7% |
| macOS / WebKit | 1,002 | 1,040 | +3.8% |

These small measured increases passed the test's regression threshold
(candidate ≤ baseline × 1.35 + 100 ms); they are not proof of identical
performance. The five measured full-screen entry times ranged from 59–93 ms
on Windows, 51–113 ms on Ubuntu, and 116–498 ms on macOS; exits ranged
30–65, 17–75, and 103–338 ms respectively. These are test-harness interaction
times to a visible page element, not native-device or network benchmarks.
The candidate keeps the original PDFium image dimensions, encoding, quality,
priority rendering and prefetch policies. Cache lookups for an alternate
resolution are restricted to list mounts during mode switching; a cached
raster can temporarily be scaled until the target-resolution image arrives.

### Remaining verification

This is in-app full-screen reading (the Paseo application viewport), not
operating-system or browser chrome fullscreen. Actual Paseo Electron
and native Android/iOS application behavior, including system Back and safe
areas, remains unverified. Mobile browser emulation is not an actual phone or
tablet test. The release owner accepted this limitation on 2026-12-20 JST.

### Final release checks

[GitHub Actions run 50550264031](https://github.com/akikuno/pdf-glide/actions/runs/50550264031)
verified `b402f93790ddc2dd85fc65c3adf0efcf4cccd1a6`, including the final
version metadata and PNG icon. All six jobs passed. Windows passed all 14
backend/metadata tests; macOS and Ubuntu each passed 13 with the font fixture
skipped. All 15 browser viewport scenarios passed again.

| Runner | v0.5.0 (ms) | v0.6.0 (ms) | Change |
| --- | ---: | ---: | ---: |
| Windows / Chromium | 263 | 278 | +5.6% |
| Ubuntu / Chromium | 227 | 239 | +5.1% |
| macOS / WebKit | 1,252 | 920 | −26.5% |

These are warm-cache browser-harness medians, not native-device measurements.
All three met the existing regression threshold. Two runs give variable
measurements, so a general speedup is not claimed. The only subsequent
change before promoting `main` is this documentation update.


## 0.6.1 — Mobile full-screen exit hotfix (2026-12-20 JST)

A real Android user reported that the system status bar covered the top toolbar,
including the exit button. The modal now reserves Android top/bottom clearance;
the compact layout places a labeled Exit button on its second toolbar row.
Android and iOS native hardware still require confirmation after the fix.

[GitHub Actions run 50551317759](https://github.com/akikuno/pdf-glide/actions/runs/50551317759)
verified fb3908c6c8531182c8ef541918d57a070c21d505. All six jobs passed, including 15 full-screen scenarios.
The mobile browser tests simulated an Android status bar intercepting touches
in the top 48 CSS pixels and confirmed that page controls and the Exit button
were below it, and that tapping Exit restored zoom, match and page state.
No PDF re-open or repeated search occurred. This is a browser simulation,
not actual device validation. The PDFium backend, raster quality and cache
implementation are unchanged.

| Runner | v0.6.0 (ms) | v0.6.1 (ms) | Change |
| --- | ---: | ---: | ---: |
| Windows / Chromium | 254 | 258 | +1.6% |
| Ubuntu / Chromium | 247 | 244 | −1.0% |
| macOS / WebKit | 955 | 1,090 | +14.1% |

Three-trial warm-cache normal-reading medians. All met the existing regression
threshold; variability and a slower macOS result mean no speedup or identical
latency is claimed. This documentation is the only change after the test run.


## 0.6.2 — Consistent mobile full-screen controls (2026-12-20 JST)

A user confirmed on an Android screenshot that v0.6.1 exposed the Exit
button below the system status bar, but noted that Exit moved to the left
while the entry button was on the right. Both compact-mode controls now
occupy the same fixed-width slot at the right end of the toolbar, below
the top toolbar row. The desktop layout and safe-area treatment are unchanged.

[GitHub Actions run 50552310871](https://github.com/akikuno/pdf-glide/actions/runs/50552310871)
verified `d5bccf2bf5dbd631540a50304aed9954facd1a3d`. All six jobs passed, including 15 browser scenarios.
New assertions at viewport widths of 320 and 390 CSS pixels check the
right-aligned 52-pixel control relative to the More button and pane boundary,
and its position before, during and after full screen. The existing overlay,
rotation, state restoration and no-reopen/no-research checks also passed.
PDFium rendering, quality, transfer and cache policies are unchanged.

| Runner | v0.6.1 (ms) | v0.6.2 (ms) | Change |
| --- | ---: | ---: | ---: |
| Windows / Chromium | 275 | 283 | +3.2% |
| Ubuntu / Chromium | 249 | 244 | −1.8% |
| macOS / WebKit | 888 | 998 | +12.4% |

Warm-cache normal-reading medians of three trials per version. All met the
existing regression threshold; the limited samples, especially on WebKit,
do not establish equal performance. Actual Android/iOS native device
verification of this layout revision remains outstanding. This documentation
is the only change after the test run.

## 0.6.3 — Third-party license compliance (2026-12-20 JST)

- Pinned `@hyzyla/pdfium` 3.0.1 and retained its complete upstream PDFium
  third-party notices and wrapper license. The 3.0.0 and 3.0.1 npm archives
  have identical `dist/pdfium.wasm` SHA-256
  (`beeaf5bbff216d555fecec7cd486072838c4632a2272d31b52ef1fd05008fe7c`);
  the JavaScript wrapper changed, so actual rendering was regression-tested.
- Added the upstream DBHQ Consulting Ltd MIT license, jpeg-js license and
  encoder/decoder acknowledgements including Apache-2.0, and pngjs license.
  New tests verify the copied runtime notices match pinned installed packages.
  `.gitattributes` preserves original license-file bytes during Git checkouts.
- In the local Linux environment, Node.js 24.24.0 passed `npm ci --ignore-scripts`,
  `npm run typecheck`, all 16 tests (none skipped), and a separate clean
  production-only `npm ci --omit=dev --ignore-scripts` with license comparisons.
- [GitHub Actions run 50561752315](https://github.com/akikuno/pdf-glide/actions/runs/50561752315)
  verified `17351fef8fc0444b6329e55686e060513c4c53ab`: all six jobs passed
  on Node.js 22, covering Linux, Windows and macOS backend/type checks and
  Chromium/WebKit browser tests at five viewport sizes each.
- Earlier candidate runs exposed a Windows checkout line-ending mismatch
  in the new exact-license test and a missing toolbar bounding box immediately
  after a landscape viewport change. Those were addressed by preserving the
  license bytes and waiting for the Exit control to be genuinely actionable
  before checking its position (without clicking it). No runtime UI, rendering,
  search or cache code was modified by these fixes.

Native Android/iOS and the actual user's Paseo installation were not tested;
these are automated backend and browser-harness results, not native-device
validation. Only this verification record was added after the passing run.
