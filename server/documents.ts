import { tileBounds,type Tile } from "../shared/tiles";
import { encodeRaster } from "./encode";
import { open } from "node:fs/promises";
import { clearTimeout, setTimeout } from "node:timers";
import { encodeLosslessPng } from "./png";
import { encode as encodeJpeg } from "jpeg-js";
import { pdfium, pdfiumGeneration, shutdownPdfium } from "./pdfium";
import { resolvePdf } from "./paths";
import { searchSlice } from "../shared/search";
import { MAX_IMAGE_BYTES, MAX_PAGES, SEARCH_BATCH } from "../shared/limits";
import type { Hit } from "../shared/rpc";

type Entry = { key: string; generation: number; path: string; revision: string; count: number; pages?: { width: number; height: number }[] };
type Raster = { data: string; width: number; height: number; mimeType: "image/png" | "image/jpeg" };
const rasterCache = new Map<string, Raster>();
let cacheBytes = 0;
const CACHE_LIMIT = 32 * 1024 * 1024;
const CACHE_PAGES = 40;
function getCached(key: string) {
  const value = rasterCache.get(key);
  if (value) { rasterCache.delete(key); rasterCache.set(key, value); }
  return value;
}
function cache(key: string, value: Raster) {
  rasterCache.set(key, value);
  cacheBytes += value.data.length * 2; // conservative accounting for JS strings
  while (cacheBytes > CACHE_LIMIT || rasterCache.size > CACHE_PAGES) {
    const oldest = rasterCache.keys().next().value;
    if (oldest === undefined) break;
    cacheBytes -= rasterCache.get(oldest)!.data.length * 2;
    rasterCache.delete(oldest);
  }
  return value;
}
type Size = { width: number; height: number };
// Page sizes outlive the worker's document handle, so a cache lookup can tell which raster a
// request resolves to without waiting for PDFium. Sparse per document; a few recent documents.
const geometry = new Map<string, Size[]>();
const GEOMETRY_DOCUMENTS = 8;
const documentId = (path: string, revision: string) => JSON.stringify([path, revision]);
function knownSize(path: string, revision: string, index: number): Size | undefined {
  return geometry.get(documentId(path, revision))?.[index];
}
function rememberSizes(path: string, revision: string, sizes: Size[]) {
  const id = documentId(path, revision);
  geometry.delete(id);
  geometry.set(id, sizes);
  while (geometry.size > GEOMETRY_DOCUMENTS) geometry.delete(geometry.keys().next().value!);
}
function rememberSize(path: string, revision: string, index: number, size: Size) {
  const sizes = geometry.get(documentId(path, revision)) ?? [];
  sizes[index] ??= size;
  rememberSizes(path, revision, sizes);
}
// A page raster is limited in edge length and area. Every request at or past those limits
// renders at the same scale.
function pageScale(size: Size, targetWidth: number) {
  const limit = Math.min(2600/Math.max(size.width,size.height), Math.sqrt(4_500_000/(size.width*size.height)));
  const wanted = targetWidth/size.width;
  return wanted < limit ? { scale: wanted, capped: false } : { scale: limit, capped: true };
}
const turned = (size: Size, rotation: number): Size => rotation%2 ? { width: size.height, height: size.width } : size;
// Capped page requests share one entry whatever width they asked for. Without the page size
// the key is the requested width, which can only miss.
function rasterKey(path: string, revision: string, index: number, targetWidth: number, rotation: number, clip: object | undefined, size: Size | undefined) {
  const width = !clip && size && pageScale(turned(size, rotation), targetWidth).capped ? "max" : targetWidth;
  return JSON.stringify([path, revision, index, width, rotation, clip]);
}
// Page text of the document searched last, so another query, the rest of a count and the text
// panel do not parse its pages again. A document too long for the limit keeps its first pages;
// dropping older ones would make every sequential scan miss.
let texts: { id: string; pages: Map<number, string>; chars: number } | undefined;
// At most 8 MiB of two-byte strings. Only tests change the limit.
export const textCacheLimit = { chars: 4_000_000 };
async function textOf(doc: Entry, index: number): Promise<string> {
  const id = documentId(doc.path, doc.revision);
  const cached = texts?.id === id ? texts.pages.get(index) : undefined;
  if (cached !== undefined) return cached;
  const { text } = await pdfium({ op: "text", key: doc.key, index });
  if (texts?.id !== id) texts = { id, pages: new Map(), chars: 0 };
  if (texts.chars + text.length <= textCacheLimit.chars) {
    texts.pages.set(index, text);
    texts.chars += text.length;
  }
  return text;
}
let current: Entry | undefined;
let serial = 0;
let idleTimer: NodeJS.Timeout | undefined;
function releaseCaches() {
  rasterCache.clear();
  geometry.clear();
  cacheBytes=0;
  continuation=undefined;
  texts=undefined;
}
let pending = 0;
let queue: Promise<unknown> = Promise.resolve();
// Keep only one document open in the worker. Serialize operations, including replacement.
function execute<T>(job: () => Promise<T>): Promise<T> {
  if (pending >= 32) return Promise.reject(new Error("PDF reader is busy. Retry shortly."));
  clearTimeout(idleTimer);
  pending++;
  const result = queue.then(job, job);
  queue = result.catch(() => {});
  return result.finally(() => {
    if (--pending===0) {
      idleTimer=setTimeout(releaseCaches,60_000) as unknown as NodeJS.Timeout;
      idleTimer.unref();
    }
  });
}
async function load(root: string, path: string, expected?: string, resolved?: Awaited<ReturnType<typeof resolvePdf>>): Promise<Entry> {
  const file = resolved ?? await resolvePdf(root, path);
  if (expected && file.revision !== expected) throw new Error("PDF changed; reload it.");
  if (current && current.generation === pdfiumGeneration()) {
    if (current.path === file.path && current.revision === file.revision) return current;
    await pdfium({ op: "close", key: current.key }).catch(() => {});
  }
  current = undefined;
  // Open and stat the actual file descriptor again to bound reads if the file changes.
  const handle = await open(file.path, "r");
  let bytes: Uint8Array;
  try {
    const stat = await handle.stat();
    if ([stat.size, stat.mtimeMs, stat.ctimeMs, stat.ino].join(":") !== file.revision || !stat.isFile()) throw new Error("PDF changed; reload it.");
    bytes = new Uint8Array(file.size);
    let at = 0;
    while (at < bytes.length) {
      const { bytesRead } = await handle.read(bytes, at, bytes.length - at, at);
      if (bytesRead === 0) throw new Error("PDF changed; reload it.");
      at += bytesRead;
    }
    const now = await resolvePdf(root, path);
    if (now.revision !== file.revision || now.path !== file.path) throw new Error("PDF changed; reload it.");
  } finally { await handle.close(); }
  const key = String(++serial);
  const opened = await pdfium({ op: "open", key, bytes });
  if (opened.pageCount < 1 || opened.pageCount > MAX_PAGES) {
    await pdfium({ op: "close", key }).catch(() => {});
    throw new Error("PDF must contain 1–3000 pages.");
  }
  current = { key, generation: opened.generation, path: file.path, revision: file.revision, count: opened.pageCount };
  return current;
}
function ensurePage(doc: Entry, page: number) {
  if (!Number.isInteger(page) || page < 0 || page >= doc.count) throw new Error("Page is out of range.");
}
export function openDocument(root: string, path: string) {
  return execute(async () => {
    const doc = await load(root,path);
    if (!doc.pages) {
      const pages = await pdfium({ op: "sizes", key: doc.key, count: doc.count });
      for (const size of pages) {
        if (![size.width,size.height].every(n => Number.isFinite(n) && n>0) || size.height/size.width>30 || size.width/size.height>30)
          throw new Error("PDF contains unsupported page dimensions.");
      }
      doc.pages = pages;
      rememberSizes(doc.path, doc.revision, pages);
    }
    return { revision: doc.revision, pages: doc.pages };
  });
}
export async function renderPage(root:string,path:string,revision:string,index:number,targetWidth:number,rotation=0,tile?:Tile) {
  const clip=tile&&tileBounds(tile);
  // Serving an existing raster never touches PDFium. Avoid waiting for in-flight
  // renders or search batches, but always revalidate the file before returning.
  const keyFor = (resolvedPath:string, size:Size|undefined) => rasterKey(resolvedPath, revision, index, targetWidth, rotation, clip, size);
  if (pending > 0 && rasterCache.size > 0) {
    const file = await resolvePdf(root,path);
    if (file.revision !== revision) throw new Error("PDF changed; reload it.");
    const cached = getCached(keyFor(file.path, knownSize(file.path, revision, index)));
    if (cached) return cached;
  }
  return execute(async () => {
    const file = await resolvePdf(root,path);
    if(file.revision!==revision) throw new Error("PDF changed; reload it.");
    // A known page size settles the key, so a hit needs neither the document nor PDFium.
    let original = knownSize(file.path, revision, index);
    if (original) {
      const cached = getCached(keyFor(file.path, original));
      if (cached) return cached;
    }
    const doc = await load(root,path,revision,file);
    ensurePage(doc,index);
    if (!original) {
      original = doc.pages?.[index] ?? await pdfium({ op:"size",key:doc.key,index });
      rememberSize(file.path, revision, index, original);
      const cached = getCached(keyFor(file.path, original));
      if (cached) return cached;
    }
    const cacheKey = keyFor(file.path, original);
    const size=turned(original,rotation);
    if(clip&&Math.abs(clip.fullWidth*size.height-clip.fullHeight*size.width)>size.width+size.height)
      throw Error("PDF tile aspect ratio mismatch");
    let {scale} = pageScale(size,targetWidth);
    for(let attempt=0; attempt<6; attempt++) {
      const width = clip?.width??Math.max(1,Math.floor(size.width*scale)),height = clip?.height??Math.max(1,Math.floor(size.height*scale));
      const result = await pdfium({ op:"render",key:doc.key,index,width,height,rotation,clip,maxBytes:MAX_IMAGE_BYTES });
      // Node <22.2 lacks native CRC32. Keep pngjs compatibility there.
      const image = "raw" in result
        ? encodeRaster(Buffer.from(result.raw.buffer,result.raw.byteOffset,result.raw.byteLength),width,height,MAX_IMAGE_BYTES,encodeLosslessPng,encodeJpeg,!!clip)
        : result;
      if(image.data) return cache(cacheKey,{data:image.data,width,height,mimeType:image.mimeType});
      if(clip)break;
      scale *= Math.min(0.8,Math.sqrt(MAX_IMAGE_BYTES/image.length)*0.9);
    }
    throw new Error("Could not render page within the size limit.");
  });
}
export function documentOutline(root:string,path:string,revision:string) {
  return execute(async()=> {
    const doc=await load(root,path,revision);
    return pdfium({op:"outline",key:doc.key});
  });
}
export function pageSelection(root:string,path:string,revision:string,index:number) {
  return execute(async()=>{
    const doc=await load(root,path,revision);
    ensurePage(doc,index);
    return pdfium({op:"selection",key:doc.key,index});
  });
}

export function pageText(root:string,path:string,revision:string,index:number) {
  return execute(async()=>{
    const doc=await load(root,path,revision);
    ensurePage(doc,index);
    const text=await textOf(doc,index);
    return {text:text.slice(0,200000),truncated:text.length>200000};
  });
}
// One bounded continuation. Interleaved searches can fall back to the public skip cursor.
let continuation: {key:string; index:number; query:string; skip:number; text:string; start:number} | undefined;
// One search RPC always scans SEARCH_BATCH pages. It goes on, up to SEARCH_MAX_PAGES, only while
// no other request waits for PDFium and the time allowance lasts, so pages whose text is already
// extracted take one round trip rather than one per batch and a render never waits longer than
// before. A search's first RPC returns as before once it has matches to show.
export const SEARCH_MAX_PAGES = 240;
const SEARCH_EXTRA_MS = 80;
export function searchDocument(root:string,path:string,revision:string,from:number,query:string,skip=0,countOnly=false) {
  return execute(async () => {
    const doc = await load(root,path,revision);
    ensurePage(doc,from);
    const hits: Hit[] = [];
    // Return up to 200 hits per RPC; a cursor resumes within very dense pages.
    const started = Date.now();
    const first = from===0 && skip===0;
    const extend = (index:number) => index<from+SEARCH_MAX_PAGES && pending===1 && !(first && hits.length>0) &&
      Date.now()-started<SEARCH_EXTRA_MS;
    let totalOnBatch=0;
    let index=from;
    for (; index<doc.count && (index<from+SEARCH_BATCH || extend(index)); index++) {
      const offset = index===from ? skip : 0;
      const resume = continuation?.key===doc.key && continuation.index===index &&
        continuation.query===query && continuation.skip===offset ? continuation : undefined;
      continuation = undefined;
      const text = resume?.text ?? await textOf(doc,index);
      const {matches:slice, count, next} = searchSlice(text,query,resume?.start??0,resume?0:offset,200-hits.length,countOnly);
      if (slice.length) {
        const {boxes} = await pdfium({op:"boxes",key:doc.key,index,ranges:slice.map(x=>[x.start,x.count])});
        slice.forEach((m,i)=>hits.push({...m,page:index,boxes:boxes[i]??[]}));
      }
      totalOnBatch += count;
      if (next) {
        const nextSkip = offset+count;
        if (text.length<=1_000_000) continuation={key:doc.key,index,query,skip:nextSkip,text,start:next};
        return {hits,totalOnBatch,next:index,nextSkip,scanned:index};
      }
      if(hits.length===200) return {hits,totalOnBatch,next:index+1<doc.count?index+1:null,nextSkip:0,scanned:index+1};
    }
    return {hits,totalOnBatch,next:index<doc.count?index:null,nextSkip:0,scanned:index};
  });
}

// Diagnostics for tests and measurements: the worker's page handle counters. Counters restart
// with each worker.
export function readerStats() {
  return execute(() => pdfium({ op: "stats" }));
}
// The page text held for the document searched last.
export function textCacheStats() {
  return { pages: texts?.pages.size ?? 0, chars: texts?.chars ?? 0 };
}
export function shutdownReader(){current=undefined;clearTimeout(idleTimer);releaseCaches();shutdownPdfium();}
