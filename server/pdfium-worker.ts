import type { MessagePort } from "node:worker_threads";
import type { SearchBox } from "../shared/search";

// The protocol between server/pdfium.ts and the PDFium worker thread.

export interface PdfiumWorkerInit {
  // Source of the Emscripten factory (PDFiumModule) and the names of the two module-level helpers
  // the bundler left it referring to.
  glue: string;
  importMeta: string;
  defineProperty: string;
  wasm: object;
}

type Clip={x:number;y:number;fullWidth:number;fullHeight:number};
export type PdfiumRequest =
  | { op: "open"; key: string; bytes: Uint8Array; password?: string }
  | { op: "close"; key: string }
  | { op: "size"; key: string; index: number }
  | { op: "sizes"; key: string; count: number }
  | { op: "render"; key: string; index: number; width: number; height: number; rotation?: number; maxBytes:number; clip?:Clip }
  | { op: "outline"; key: string }
  | { op: "selection"; key:string; index:number }
  | { op: "text"; key: string; index: number }
  | { op: "boxes"; key: string; index: number; ranges: [start: number, count: number][] }
  | { op: "stats" };

export interface PdfiumResults {
  open: { pageCount: number };
  close: null;
  size: { width: number; height: number };
  sizes: { width: number; height: number }[];
  render: { raw: Uint8Array } | ReturnType<typeof import("./encode").encodeRaster>;
  outline: { title: string; page: number | null; depth: number }[];
  selection: { glyphs:number[] };
  text: { text: string };
  boxes: { boxes: SearchBox[][] };
  // Handles this worker has loaded and closed, and whether it is keeping one of each.
  stats: { pageLoads: number; pageCloses: number; textLoads: number; textCloses: number; heldPage: boolean; heldText: boolean };
}

// `load` carries FPDF_GetLastError for a document that did not open; `missing` means the worker
// does not hold the document (it was restarted since); `fatal` means the WASM module aborted.
export type PdfiumFailure =
  | { kind: "load"; code: number; certificate: boolean }
  | { kind: "missing" }
  | { kind: "fatal"; message: string }
  | { kind: "error"; message: string };

export type PdfiumResponse = { id: number; ok: true; value: unknown } | { id: number; ok: false; failure: PdfiumFailure };

// The parts of the WebAssembly global used here; the project's type libraries do not declare them.
export interface WasmApi {
  compile(bytes: ArrayBuffer): Promise<object>;
  instantiate(module: object, imports: object): Promise<object>;
  RuntimeError: abstract new (...args: never[]) => Error;
}

// Runs inside the worker from its source text, so it must not refer to anything outside its own
// body except globals: server/pdfium.ts passes the port and init data in.
export function pdfiumWorkerMain(port: MessagePort, init: PdfiumWorkerInit, encode: (data: Buffer, width:number, height:number, maxBytes:number, detail?:boolean)=>PdfiumResults["render"]): void {
  interface Module {
    HEAPU8: Uint8Array;
    FS: { mkdirTree(path: string): void; writeFile(path: string, bytes: Uint8Array): void };
    wasmExports: { malloc(size: number): number; free(ptr: number): void };
    [name: `_${string}`]: (...args: number[]) => number;
  }
  interface Held {
    document: number;
    data: number;
  }
  const RENDER_FLAGS = 1 | 2 | 16; // FPDF_ANNOT | FPDF_LCD_TEXT | FPDF_REVERSE_BYTE_ORDER (RGBA)
  const BGRA = 4;
  const wasm = (globalThis as unknown as { WebAssembly: WasmApi }).WebAssembly;
  const define = (target: object, key: PropertyKey, value: unknown) =>
    Object.defineProperty(target, key, { value, enumerable: true, configurable: true, writable: true });
  const createModule = new Function(init.importMeta, init.defineProperty, `"use strict"; return (${init.glue});`)({}, define) as (
    options: object,
  ) => Promise<Module>;
  let failed: (error: unknown) => void = () => {};
  const instantiation = new Promise<never>((_, reject) => (failed = reject));
  const ready = Promise.race([
    createModule({
      // Abort details reach the host in the failure message; keep the plugin's stderr quiet.
      print() {},
      printErr() {},
      instantiateWasm(imports: object, done: (instance: object, module: object) => void) {
        wasm.instantiate(init.wasm, imports).then((instance) => done(instance, init.wasm), failed);
        return {};
      },
    }),
    instantiation,
  ]).then((module) => {
    module._FPDF_InitLibrary();
    return module;
  });
  const documents = new Map<string, Held>();
  const utf16 = new TextDecoder("utf-16le");

  class Missing extends Error {}

  function held(key: string): Held {
    const entry = documents.get(key);
    if (!entry) throw new Missing();
    return entry;
  }

  // The page used last stays loaded, with its text page once a call needs one, so the tiles of a
  // page and a search's text and highlight boxes share one parse. Another page, a failed call
  // and closing the document each release it; nothing else outlives a call.
  let kept: { key: string; index: number; page: number; text: number } | undefined;
  const counts = { pageLoads: 0, pageCloses: 0, textLoads: 0, textCloses: 0 };

  function release(module: Module): void {
    const entry = kept;
    if (!entry) return;
    kept = undefined;
    if (entry.text) {
      module._FPDFText_ClosePage(entry.text);
      counts.textCloses++;
    }
    module._FPDF_ClosePage(entry.page);
    counts.pageCloses++;
  }

  function withPage<T>(module: Module, key: string, index: number, use: (page: number) => T): T {
    const document = held(key).document;
    let entry = kept;
    if (!entry || entry.key !== key || entry.index !== index) {
      release(module);
      const page = module._FPDF_LoadPage(document, index);
      if (!page) throw new Error(`Page ${index + 1} could not be loaded`);
      counts.pageLoads++;
      entry = kept = { key, index, page, text: 0 };
    }
    try {
      return use(entry.page);
    } catch (error) {
      // Never reuse a page a call failed on. A trapped module cannot close it; the host replaces
      // this worker, so report the original failure.
      try {
        release(module);
      } catch {}
      throw error;
    }
  }

  // Only called inside withPage, for the page it holds.
  function withTextPage<T>(module: Module, page: number, use: (textPage: number) => T): T {
    const entry = kept;
    if (!entry || entry.page !== page) throw new Error("The page text could not be loaded");
    if (!entry.text) {
      const textPage = module._FPDFText_LoadPage(page);
      if (!textPage) throw new Error("The page text could not be loaded");
      counts.textLoads++;
      entry.text = textPage;
    }
    return use(entry.text);
  }

  // PDFium's WASM filesystem cannot see the daemon's OS fonts. Mount a single
  // installed Japanese font when PDF font dictionaries indicate that it may be
  // needed. Never fetch fonts over the network or use paths supplied by a PDF.
  let japaneseFontChecked = false;
  let japaneseFontAvailable = false;
  function prepareJapaneseFont(module: Module, bytes: Uint8Array): boolean {
    if (japaneseFontAvailable) return true;
    const source = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const japanese = ["Japan1", "UniJIS", "HeiseiMin", "HeiseiKakuGo", "90ms-RKSJ", "83pv-RKSJ"].some(marker => source.includes(marker));
    if (!japanese || japaneseFontChecked || documents.size) return false;
    japaneseFontChecked = true;
    const fs = require("node:fs") as typeof import("node:fs");
    const win = process.env.WINDIR || process.env.SystemRoot || "C:\\Windows";
    const candidates = process.platform === "win32" ? [
      win + "/Fonts/msgothic.ttc", win + "/Fonts/YuGothR.ttc", win + "/Fonts/meiryo.ttc",
    ] : process.platform === "darwin" ? [
      "/System/Library/Fonts/ヒラギノ角ゴシック W3.ttc",
      "/System/Library/Fonts/ヒラギノ角ゴシック W4.ttc",
      "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
      "/Library/Fonts/NotoSansCJK-Regular.ttc",
    ] : [
      "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
      "/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc",
      "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
      "/usr/share/fonts/truetype/fonts-japanese-gothic.ttf",
      "/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf",
    ];
    for (const path of candidates) {
      try {
        const stat = fs.statSync(path);
        if (!stat.isFile() || stat.size <= 0 || stat.size > 40 * 1024 * 1024) continue;
        const font = fs.readFileSync(path);
        if (font.length > 40 * 1024 * 1024) continue;
        module.FS.mkdirTree("/usr/share/fonts");
        module.FS.writeFile("/usr/share/fonts/Japanese-" + (path.endsWith(".ttf") ? "fallback.ttf" : "fallback.ttc"), font);
        // There are no live documents at this point, so PDFium can refresh its
        // font list without invalidating any document or page handles.
        release(module);
        module._FPDF_DestroyLibrary();
        module._FPDF_InitLibrary();
        japaneseFontAvailable = true;
        return true;
      } catch {
        // Missing OS fonts are normal for a minimal server. The PDF may
        // still embed all its glyphs; leave its rendering available.
      }
    }
    return false;
  }

  function open(module: Module, key: string, bytes: Uint8Array, password: string | undefined) {
    prepareJapaneseFont(module, bytes);
    const data = module.wasmExports.malloc(bytes.length);
    if (!data) throw new Error("Not enough memory to open PDF");
    module.HEAPU8.set(bytes, data);
    const secret = password ? new TextEncoder().encode(`${password}\0`) : null;
    const secretPtr = secret ? module.wasmExports.malloc(secret.length) : 0;
    if (secret) module.HEAPU8.set(secret, secretPtr);
    const document = module._FPDF_LoadMemDocument(data, bytes.length, secretPtr);
    if (secretPtr) {
      module.HEAPU8.fill(0, secretPtr, secretPtr + secret!.length);
      module.wasmExports.free(secretPtr);
    }
    if (!document) {
      const code = module._FPDF_GetLastError();
      module.wasmExports.free(data);
      const certificate = (code === 4 || code === 5) && Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).includes("/Adobe.PubSec");
      return { failure: { kind: "load", code, certificate } as const };
    }
    documents.set(key, { document, data });
    return { value: { pageCount: module._FPDF_GetPageCount(document) } };
  }

  function close(module: Module, key: string) {
    const entry = documents.get(key);
    if (!entry) return null;
    documents.delete(key);
    // A page must be closed before its document.
    if (kept?.key === key) release(module);
    module._FPDF_CloseDocument(entry.document);
    module.wasmExports.free(entry.data);
    return null;
  }

  function render(module: Module, key: string, index: number, width: number, height: number, rotation = 0, maxBytes:number, clip?:Clip) {
    return withPage(module, key, index, (page) => {
      const size = width * height * 4;
      const pixels = module.wasmExports.malloc(size);
      if (!pixels) throw new Error("Not enough memory to render the page");
      const bitmap = module._FPDFBitmap_CreateEx(width, height, BGRA, pixels, width * 4);
      try {
        // PDFium ignores a null bitmap, which would leave the buffer's old heap contents to be
        // encoded as the page.
        if (!bitmap) throw new Error("Not enough memory to render the page");
        module._FPDFBitmap_FillRect(bitmap, 0, 0, width, height, 0xffffffff);
        module._FPDF_RenderPageBitmap(bitmap, page, -(clip?.x??0), -(clip?.y??0), clip?.fullWidth??width, clip?.fullHeight??height, rotation, RENDER_FLAGS);
        return encode(Buffer.from(module.HEAPU8.buffer,module.HEAPU8.byteOffset+pixels,size),width,height,maxBytes,!!clip);
      } finally {
        if (bitmap) module._FPDFBitmap_Destroy(bitmap);
        module.wasmExports.free(pixels);
      }
    });
  }

  function text(module: Module, key: string, index: number) {
    return withPage(module, key, index, (page) =>
      withTextPage(module, page, (textPage) => {
        const count = module._FPDFText_CountChars(textPage);
        if (count <= 0) return { text: "" };
        const buffer = module.wasmExports.malloc((count + 1) * 2);
        // Without this check PDFium would write the text at address zero.
        if (!buffer) throw new Error("Not enough memory to read the page text");
        try {
          const length = module._FPDFText_GetText(textPage, 0, count, buffer);
          return { text: length > 0 ? utf16.decode(module.HEAPU8.subarray(buffer, buffer + (length - 1) * 2)) : "" };
        } finally {
          module.wasmExports.free(buffer);
        }
      }),
    );
  }

  // PDFium merges a range's characters into one rectangle per line, in PDF user space with the
  // origin at the bottom left. Boxes are normalized to the page with a top-left origin.
  // Flat records: Unicode scalar and left/top/right/bottom in 1/100000 page units.
  // Keep whitespace without ink in reading order. Bound the RPC on pathological pages.
  function selection(module: Module,key:string,index:number) {
    return withPage(module,key,index,page=>withTextPage(module,page,tp=>{
      const count=module._FPDFText_CountChars(tp);
      const glyphs:number[]=[];
      if(count<=0 || count>30000)return {glyphs};
      const p=module.wasmExports.malloc(32);
      if(!p)throw Error("Cannot allocate character bounds");
      const extent=100000;
      function device(x:number,y:number){
        if(!module._FPDF_PageToDevice(page,0,0,extent,extent,0,x,y,p,p+4))return [0,0];
        const [a,b]=new Int32Array(module.HEAPU8.buffer,p,2);
        return [a,b].map(n=>Math.min(extent,Math.max(0,n)));
      }
      try {
        for(let i=0;i<count;i++){
          const u=module._FPDFText_GetUnicode(tp,i);
          if(!u||u>0x10ffff)continue;
          if(u===10||u===13||!module._FPDFText_GetCharBox(tp,i,p,p+8,p+16,p+24)){
            glyphs.push(u,0,0,0,0);
            continue;
          }
          const [l,r,b,t]=new Float64Array(module.HEAPU8.buffer,p,4);
          const [x,y]=device(l,t),[xx,yy]=device(r,b);
          glyphs.push(u,Math.min(x,xx),Math.min(y,yy),Math.max(x,xx),Math.max(y,yy));
        }
        return {glyphs};
      }finally{module.wasmExports.free(p);}
    }));
  }

  function boxes(module: Module, key: string, index: number, ranges: [number, number][]) {
    const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
    return withPage(module, key, index, (page) => {
      return withTextPage(module, page, (textPage) => {
        const rect = module.wasmExports.malloc(32);
        if (!rect) throw new Error("Not enough memory to map search highlights");
        // Use PDFium's rendering transform to handle nonzero CropBox origins and
        // native page rotations. Extra viewer rotations are applied on the client.
        const extent = 100000;
        function device(x: number, y: number) {
          if (!module._FPDF_PageToDevice(page, 0, 0, extent, extent, 0, x, y, rect, rect+4)) return null;
          const point = new Int32Array(module.HEAPU8.buffer, rect, 2);
          return { x: clamp01(point[0] / extent), y: clamp01(point[1] / extent) };
        }
        try {
          return {
            boxes: ranges.map(([start, count]) => {
              const found: SearchBox[] = [];
              const rects = module._FPDFText_CountRects(textPage, start, count);
              for (let i = 0; i < rects; i++) {
                if (!module._FPDFText_GetRect(textPage, i, rect, rect + 8, rect + 16, rect + 24)) continue;
                const [left, top, right, bottom] = new Float64Array(module.HEAPU8.buffer, rect, 4);
                const a = device(left, top), b = device(right, bottom);
                if (!a || !b || a.x === b.x || a.y === b.y) continue;
                found.push({
                  x: Math.min(a.x,b.x), y: Math.min(a.y,b.y),
                  width: Math.abs(a.x-b.x), height: Math.abs(a.y-b.y),
                });
              }
              return found;
            }),
          };
        } finally {
          module.wasmExports.free(rect);
        }
      });
    });
  }

  function size(module: Module, key: string, index: number) {
    return withPage(module, key, index, (page) => ({ width: module._FPDF_GetPageWidth(page), height: module._FPDF_GetPageHeight(page) }));
  }

  // The document-level API reads page geometry without parsing page content streams.
  function sizes(module: Module, key: string, count: number) {
    const ptr = module.wasmExports.malloc(16);
    const document = held(key).document;
    try {
      return Array.from({ length: count }, (_, index) => {
        if (ptr && module._FPDF_GetPageSizeByIndex?.(document, index, ptr, ptr + 8)) {
          const [width, height] = new Float64Array(module.HEAPU8.buffer, ptr, 2);
          return { width: width!, height: height! };
        }
        return size(module, key, index);
      });
    } finally { if (ptr) module.wasmExports.free(ptr); }
  }

  // Bookmarks are optional and loaded only when the user opens the Contents panel.
  function outline(module: Module, key: string) {
    const document = held(key).document;
    const count = module._FPDF_GetPageCount(document);
    const result: {title:string;page:number|null;depth:number}[]=[];
    const visited=new Set<number>();
    function visit(parent:number,depth:number) {
      if(depth>24)return;
      let bookmark=module._FPDFBookmark_GetFirstChild(document,parent);
      while(bookmark&&result.length<2000&&!visited.has(bookmark)){
        visited.add(bookmark);
        const length=module._FPDFBookmark_GetTitle(bookmark,0,0);
        let title="Untitled";
        if(length>2&&length<=8192){
          const ptr=module.wasmExports.malloc(length);
          if(ptr){
            try{
              if(module._FPDFBookmark_GetTitle(bookmark,ptr,length)===length)
                title=utf16.decode(module.HEAPU8.subarray(ptr,ptr+length-2))||title;
            }finally{module.wasmExports.free(ptr);}
          }
        }
        let dest=module._FPDFBookmark_GetDest(document,bookmark);
        if(!dest){
          const action=module._FPDFBookmark_GetAction(bookmark);
          if(action&&module._FPDFAction_GetType(action)===1)dest=module._FPDFAction_GetDest(document,action);
        }
        const page=dest?module._FPDFDest_GetDestPageIndex(document,dest):-1;
        result.push({title,page:page>=0&&page<count?page:null,depth});
        visit(bookmark,depth+1);
        bookmark=module._FPDFBookmark_GetNextSibling(document,bookmark);
      }
    }
    visit(0,0);
    return result;
  }

  function run(module: Module, request: PdfiumRequest): { value?: unknown; failure?: PdfiumFailure } {
    switch (request.op) {
      case "open":
        return open(module, request.key, request.bytes, request.password);
      case "close":
        return { value: close(module, request.key) };
      case "size":
        return { value: size(module, request.key, request.index) };
      case "sizes":
        return { value: sizes(module, request.key, request.count) };
      case "render":
        return { value: render(module, request.key, request.index, request.width, request.height, request.rotation, request.maxBytes, request.clip) };
      case "outline":
        return { value: outline(module, request.key) };
      case "text":
        return { value: text(module, request.key, request.index) };
      case "selection":
        return { value: selection(module,request.key,request.index) };
      case "boxes":
        return { value: boxes(module, request.key, request.index, request.ranges) };
      case "stats":
        return { value: { ...counts, heldPage: !!kept, heldText: !!kept?.text } };
    }
  }

  port.on("message", async ({ id, request }: { id: number; request: PdfiumRequest }) => {
    let response: PdfiumResponse;
    try {
      const { value, failure } = run(await ready, request);
      response = failure ? { id, ok: false, failure } : { id, ok: true, value };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // A module that failed to load, aborted or trapped is unusable; the host replaces this worker.
      const fatal = error instanceof wasm.RuntimeError || /^Aborted\(/.test(message) || !(await ready.then(() => true, () => false));
      const failure: PdfiumFailure = error instanceof Missing ? { kind: "missing" } : fatal ? { kind: "fatal", message } : { kind: "error", message };
      response = { id, ok: false, failure };
    }
    const data = response.ok && request.op === "render" ? (response.value as {raw?:Uint8Array}).raw : undefined;
    port.postMessage(response, data ? [data.buffer as ArrayBuffer] : []);
  });
}
