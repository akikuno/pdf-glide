import { open } from "node:fs/promises";
import { PNG } from "pngjs";
import { encode as encodeJpeg } from "jpeg-js";
import { pdfium, pdfiumGeneration, shutdownPdfium } from "./pdfium";
import { resolvePdf } from "./paths";
import { findText } from "../shared/search";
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
let pending = 0;
let queue: Promise<unknown> = Promise.resolve();
// Keep only one document open in the worker. Serialize operations, including replacement.
function execute<T>(job: () => Promise<T>): Promise<T> {
  if (pending >= 32) return Promise.reject(new Error("PDF reader is busy. Retry shortly."));
  pending++;
  const result = queue.then(job, job);
  queue = result.catch(() => {});
  return result.finally(() => { pending--; });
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
// Sample nearby pixels rather than run a full image analysis. Photos tend to have
// gradual tonal variation across large regions, unlike white paper and sharp glyphs.
function imageHeavy(data:Buffer,width:number,height:number) {
  let transitions=0,samples=0;
  for(let y=4;y<height;y+=13)for(let x=4;x<width-1;x+=13){
    const p=(y*width+x)*4;
    const delta=Math.abs(data[p]-data[p+4])+Math.abs(data[p+1]-data[p+5])+Math.abs(data[p+2]-data[p+6]);
    if(delta>=5&&delta<=95)transitions++;
    samples++;
  }
  return transitions>samples*0.04;
}
export async function renderPage(root:string,path:string,revision:string,index:number,targetWidth:number,rotation=0) {
  // Serving an existing raster never touches PDFium. Avoid waiting for in-flight
  // renders or search batches, but always revalidate the file before returning.
  const keyFor = (resolvedPath:string) => JSON.stringify([resolvedPath, revision, index, targetWidth, rotation]);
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
    let scale = Math.min(targetWidth/size.width, 2600/Math.max(size.width,size.height), Math.sqrt(4_500_000/(size.width*size.height)));
    for(let attempt=0; attempt<6; attempt++) {
      const width = Math.max(1,Math.floor(size.width*scale)),height = Math.max(1,Math.floor(size.height*scale));
      const raw = await pdfium({ op:"render",key:doc.key,index,width,height,rotation });
      const data = Buffer.from(raw.data.buffer, raw.data.byteOffset, raw.data.byteLength);
      // Skip the costly second encoding for photographic content. Keep simple
      // text/line-art lossless, using JPEG only for large lossless payloads.
      let mimeType: Raster["mimeType"] = "image/png";
      let image:Buffer;
      if(imageHeavy(data,width,height)) {
        image=encodeJpeg({width,height,data},86).data;
        mimeType="image/jpeg";
      } else {
        image=PNG.sync.write({width,height,data} as PNG,{colorType:2,deflateLevel:1,filterType:1});
        if(image.length>MAX_IMAGE_BYTES){
          const jpeg=encodeJpeg({width,height,data},86).data;
          if(jpeg.length<image.length){image=jpeg;mimeType="image/jpeg";}
        }
      }
      if(image.length<=MAX_IMAGE_BYTES) return cache(cacheKey,{data:image.toString("base64"),width,height,mimeType});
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
export function pageText(root:string,path:string,revision:string,index:number) {
  return execute(async()=>{
    const doc=await load(root,path,revision);
    ensurePage(doc,index);
    const {text}=await pdfium({op:"text",key:doc.key,index});
    return {text:text.slice(0,200000),truncated:text.length>200000};
  });
}
export function searchDocument(root:string,path:string,revision:string,from:number,query:string,skip=0) {
  return execute(async () => {
    const doc = await load(root,path,revision);
    ensurePage(doc,from);
    const hits: Hit[] = [];
    // Return up to 200 hits per RPC; a cursor resumes within very dense pages.
    const end = Math.min(doc.count, from+SEARCH_BATCH);
    let totalOnBatch=0;
    for (let index=from; index<end; index++) {
      const {text} = await pdfium({op:"text",key:doc.key,index});
      const matches = findText(text,query);
      const offset = index===from ? skip : 0;
      const slice = matches.slice(offset,offset+200-hits.length);
      if (slice.length) {
        const {boxes} = await pdfium({op:"boxes",key:doc.key,index,ranges:slice.map(x=>[x.start,x.count])});
        slice.forEach((m,i)=>hits.push({...m,page:index,boxes:boxes[i]??[]}));
      }
      totalOnBatch += slice.length;
      if (offset+slice.length<matches.length) return {hits,totalOnBatch,next:index,nextSkip:offset+slice.length,scanned:index};
      if(hits.length===200) return {hits,totalOnBatch,next:index+1<doc.count?index+1:null,nextSkip:0,scanned:index+1};
    }
    return {hits,totalOnBatch,next:end<doc.count?end:null,nextSkip:0,scanned:end};
  });
}

export function shutdownReader(){current=undefined;rasterCache.clear();cacheBytes=0;shutdownPdfium();}
