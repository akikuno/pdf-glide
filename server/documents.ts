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
let current: Entry | undefined;
let serial = 0;
let idleTimer: NodeJS.Timeout | undefined;
function releaseCaches() {
  rasterCache.clear();
  cacheBytes=0;
  continuation=undefined;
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
    }
    return { revision: doc.revision, pages: doc.pages };
  });
}
export async function renderPage(root:string,path:string,revision:string,index:number,targetWidth:number,rotation=0,tile?:Tile) {
  const clip=tile&&tileBounds(tile);
  // Serving an existing raster never touches PDFium. Avoid waiting for in-flight
  // renders or search batches, but always revalidate the file before returning.
  const keyFor = (resolvedPath:string) => JSON.stringify([resolvedPath, revision, index, targetWidth, rotation, clip]);
  if (pending > 0 && rasterCache.size > 0) {
    const file = await resolvePdf(root,path);
    if (file.revision !== revision) throw new Error("PDF changed; reload it.");
    const cached = getCached(keyFor(file.path));
    if (cached) return cached;
  }
  return execute(async () => {
    const file = await resolvePdf(root,path);
    if(file.revision!==revision) throw new Error("PDF changed; reload it.");
    const cacheKey = keyFor(file.path);
    const cached = getCached(cacheKey);
    if (cached) return cached;
    const doc = await load(root,path,revision,file);
    ensurePage(doc,index);
    const original = doc.pages?.[index] ?? await pdfium({ op:"size",key:doc.key,index });
    const size=rotation%2?{width:original.height,height:original.width}:original;
    if(clip&&Math.abs(clip.fullWidth*size.height-clip.fullHeight*size.width)>size.width+size.height)
      throw Error("PDF tile aspect ratio mismatch");
    let scale = Math.min(targetWidth/size.width, 2600/Math.max(size.width,size.height), Math.sqrt(4_500_000/(size.width*size.height)));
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
    const {text}=await pdfium({op:"text",key:doc.key,index});
    return {text:text.slice(0,200000),truncated:text.length>200000};
  });
}
// One bounded continuation. Interleaved searches can fall back to the public skip cursor.
let continuation: {key:string; index:number; query:string; skip:number; text:string; start:number} | undefined;
export function searchDocument(root:string,path:string,revision:string,from:number,query:string,skip=0,countOnly=false) {
  return execute(async () => {
    const doc = await load(root,path,revision);
    ensurePage(doc,from);
    const hits: Hit[] = [];
    // Return up to 200 hits per RPC; a cursor resumes within very dense pages.
    const end = Math.min(doc.count, from+SEARCH_BATCH);
    let totalOnBatch=0;
    for (let index=from; index<end; index++) {
      const offset = index===from ? skip : 0;
      const resume = continuation?.key===doc.key && continuation.index===index &&
        continuation.query===query && continuation.skip===offset ? continuation : undefined;
      continuation = undefined;
      const {text} = resume ?? await pdfium({op:"text",key:doc.key,index});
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
    return {hits,totalOnBatch,next:end<doc.count?end:null,nextSkip:0,scanned:end};
  });
}

export function shutdownReader(){current=undefined;clearTimeout(idleTimer);releaseCaches();shutdownPdfium();}
