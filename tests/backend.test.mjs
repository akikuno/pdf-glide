import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp,writeFile,rm,symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { PNG } from "pngjs";
import { build } from "esbuild";
// Exercise the same bundled worker arrangement the Paseo host uses.
const buildDir=await mkdtemp(join(tmpdir(),"pdf-reader-build-"));
await build({entryPoints:["server/documents.ts","server/png.ts","shared/search.ts","server/paths.ts","server/pdfium-worker.ts"],outdir:buildDir,platform:"node",format:"cjs",bundle:true,target:"node22",outExtension:{".js":".cjs"},logLevel:"warning"});
const {openDocument,renderPage,searchDocument,documentOutline,pageText,pageSelection,readerStats,shutdownReader,textCacheStats,textCacheLimit,SEARCH_MAX_PAGES}=await import(pathToFileURL(join(buildDir,"server/documents.cjs")).href);
const {pdfiumWorkerMain}=await import(pathToFileURL(join(buildDir,"server/pdfium-worker.cjs")).href);
const {findText}=await import(pathToFileURL(join(buildDir,"shared/search.cjs")).href);
const {resolvePdf}=await import(pathToFileURL(join(buildDir,"server/paths.cjs")).href);
const {encodeLosslessPng}=await import(pathToFileURL(join(buildDir,"server/png.cjs")).href);
test("grayscale PNG is lossless and preserves isolated color and transparency",()=>{
  const width=127,height=51,data=Buffer.alloc(width*height*4,255);
  for(let i=0;i<data.length;i+=4)data[i]=data[i+1]=data[i+2]=(i*13)%256;
  for(const channel of [-1,1,2,3]){
    const input=Buffer.from(data);
    if(channel>=0)input[input.length-4+channel]--;
    const result=encodeLosslessPng(input,width,height);
    const rgb=PNG.sync.write({width,height,data:input},{colorType:2,deflateLevel:1,filterType:1});
    assert.deepEqual(PNG.sync.read(result).data,PNG.sync.read(rgb).data);
    if(channel>=0)assert.deepEqual(result,rgb);
  }
});

test("fast PNG encoder preserves exact bytes including alpha compositing and row boundaries",()=>{
  for(const [width,height] of [[1,1],[17,9],[192,128],[1280,720]]){
    const data=Buffer.alloc(width*height*4);
    for(let i=0;i<data.length;i+=4){
      data[i]=(i*23+13)%256;data[i+1]=(i*17+97)%256;data[i+2]=(i*7+181)%256;
      data[i+3]=i%12===0?255:(i*11+3)%256;
    }
    const reference=PNG.sync.write({width,height,data},{colorType:2,deflateLevel:1,filterType:1});
    const fast=encodeLosslessPng(data,width,height);
    assert.deepEqual(fast,reference);
    assert.deepEqual(PNG.sync.read(fast).data,PNG.sync.read(reference).data);
  }
});
function fixture(texts, extra=""){
  const n=texts.length;
  const objects=["<< /Type /Catalog /Pages 2 0 R >>",`<< /Type /Pages /Kids [${texts.map((_,i)=>`${4+i*2} 0 R`).join(" ")}] /Count ${n} >>`,"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  for (const [index,text] of texts.entries()){
    const page=4+index*2;const stream=`BT /F1 20 Tf 50 700 Td (${text}) Tj ET`;
    const box=index===1?"0 0 792 612":"0 0 612 792";
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [${box}] ${extra} /Resources << /Font << /F1 3 0 R >> >> /Contents ${page+1} 0 R >>`,`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
  return makePdf(objects);
}
function makePdf(objects){
  let pdf="%PDF-1.4\n", offsets=[0];
  objects.forEach((obj,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${obj}\nendobj\n`;});
  const pos=Buffer.byteLength(pdf);
  pdf+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n`+offsets.slice(1).map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("")+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
  return Buffer.from(pdf);
}
const root=await mkdtemp(join(tmpdir(),"reader-test-"));
const outside=await mkdtemp(join(tmpdir(),"reader-outside-"));
await writeFile(join(root,"sample.pdf"),fixture(["Knockout phenotype. Knockout.","Landscape control.","Phenotype KO."]));
await writeFile(join(outside,"secret.pdf"),fixture(["not in workspace"]));
test("dense antialiased text on white paper stays lossless",async()=>{
  const lines=Array.from({length:54},(_,i)=>") Tj 0 -12 Td (A long paragraph in a PDF document, with repeated words and numbers "+i);
  await writeFile(join(root,"dense-type.pdf"),fixture(["Heading) Tj /F1 9 Tf ("+lines.join("")]));
  const {revision}=await openDocument(root,"dense-type.pdf");
  const page=await renderPage(root,"dense-type.pdf",revision,0,1400,0);
  assert.equal(page.mimeType,"image/png");
  assert.equal(page.width,1400);
  // A small colored figure on the same page must not force a large RGB PNG.
  const colored="Heading) Tj /F1 9 Tf ("+lines.join("")+") Tj ET 1 0 0 rg 500 50 20 20 re f BT (";
  await writeFile(join(root,"dense-color.pdf"),fixture([colored]));
  const doc=await openDocument(root,"dense-color.pdf");
  const mixed=await renderPage(root,"dense-color.pdf",doc.revision,0,1400,0);
  assert.equal(mixed.mimeType,"image/jpeg");
});

test("literal, case-insensitive, whitespace-aware search",()=>{
  assert.deepEqual(findText("A+B a+b AAB","A+B").map(x=>x.start),[0,4]);
  assert.equal(findText("Gene\r\nexpression","gene expression").length,1);
  assert.equal(findText("マウス マウス","マウス").length,2);
  assert.equal(findText("hi"," ").length,0);
});
test("wrapped words preserve original highlight offsets and literal hyphens",()=>{
  const text="x deter-\r\nmined determined";
  assert.deepEqual(findText(text,"determined").map(({start,count})=>[start,count]),[[2,13],[16,10]]);
  assert.equal(findText("pre\u00adviously","previously").length,1);
  assert.equal(findText("pre\u0002\r\nviously","previously").length,1);
  assert.equal(findText("single-\nmutant","single-mutant").length,1);
  assert.equal(findText("single-mutant pre-\nviously","singlemutant").length,0);
});
let revision;
test("read page geometry and render real PDF as PNG",async()=>{
  const doc=await openDocument(root,"sample.pdf");revision=doc.revision;
  assert.equal(doc.pages.length,3);
  const {glyphs}=await pageSelection(root,"sample.pdf",revision,0);
  assert.equal(glyphs.length%5,0);
  assert.equal(String.fromCodePoint(...glyphs.filter((_,i)=>i%5===0)),"Knockout phenotype. Knockout.");
  assert.ok(glyphs[1]<glyphs[3]&&glyphs[2]<glyphs[4]);
  await assert.rejects(pageSelection(root,"sample.pdf","invalid",0));
  assert.deepEqual(doc.pages[0],{width:612,height:792});
  assert.deepEqual(doc.pages[1],{width:792,height:612});
  const pic=await renderPage(root,"sample.pdf",revision,0,800);
  assert.equal(pic.width,800);
  assert.equal(pic.mimeType,"image/png");
  assert.strictEqual(await renderPage(root,"sample.pdf",revision,0,800),pic);
  assert.equal(Buffer.from(pic.data,"base64").subarray(0,8).toString("hex"),"89504e470d0a1a0a");
  assert.ok(pic.height>pic.width);
});
test("detail crops match the full PDFium raster across seams and rotations",async()=>{
  const path="detail.pdf";
  await writeFile(join(root,path),fixture(["Selection and small type near a tile boundary 0123456789"]));
  const {revision}=await openDocument(root,path);
  for(let rotation=0;rotation<4;rotation++){
    const width=rotation%2?1584:1224;
    const full=await renderPage(root,path,revision,0,width,rotation);
    const reference=PNG.sync.read(Buffer.from(full.data,"base64"));
    for(const row of [0,1])for(const col of [0,1]){
      const tile={fullWidth:full.width,fullHeight:full.height,row,col};
      const image=await renderPage(root,path,revision,0,width,rotation,tile);
      assert.equal(image.mimeType,"image/png");
      const crop=PNG.sync.read(Buffer.from(image.data,"base64"));
      const x=col*960,y=row*960;
      for(let i=row*64;i<Math.min(crop.height,1024+row*64);i++){
        const start=((i+y)*full.width+x)*4;
        const left=col*64*4,right=Math.min(crop.width,1024+col*64)*4;
        assert.ok(crop.data.subarray(i*crop.width*4+left,i*crop.width*4+right).equals(reference.data.subarray(start+left,start+right)),
          "pixel mismatch at rotation "+rotation+" row "+row+" col "+col+" y "+i);
      }
    }
  }
  const tile={fullWidth:4896,fullHeight:6336,row:0,col:0};
  const detail=await renderPage(root,path,revision,0,4896,0,tile);
  assert.equal(detail.width,1088);
  assert.ok(PNG.sync.read(Buffer.from(detail.data,"base64")).data.some(v=>v<100));
  await assert.rejects(renderPage(root,path,revision,0,4896,0,{...tile,col:5}));
  await assert.rejects(renderPage(root,path,revision,0,4896,0,{...tile,fullHeight:20000}));
  await assert.rejects(renderPage(root,path,"changed",0,4896,0,tile));
});
test("fast page geometry respects crop and rotation",async()=>{
  await writeFile(join(root,"rotated.pdf"),fixture(["Rotated"],"/CropBox [10 20 610 720] /Rotate 90"));
  const doc=await openDocument(root,"rotated.pdf");
  assert.deepEqual(doc.pages,[{width:700,height:600}]);
  const page=await renderPage(root,"rotated.pdf",doc.revision,0,700);
  assert.deepEqual([page.width,page.height],[700,600]);
});
test("search highlights follow the rendered pixels through intrinsic crop and rotation",async()=>{
  const transformations=["","/Rotate 90","/Rotate 180","/Rotate 270","/CropBox [30 100 580 770]","/CropBox [30 100 580 770] /Rotate 90"];
  for(const [i,transform] of transformations.entries()){
    const path="geometry-"+i+".pdf";
    await writeFile(join(root,path),fixture(["Rotated"],transform));
    const doc=await openDocument(root,path);
    const result=await renderPage(root,path,doc.revision,0,800);
    const {width,height,data}=PNG.sync.read(Buffer.from(result.data,"base64"));
    let left=width,top=height,right=0,bottom=0;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      if(data[(y*width+x)*4]<200){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);}
    }
    const {hits}=await searchDocument(root,path,doc.revision,0,"Rotated");
    const box=hits[0].boxes[0];
    const actual=[left/width,top/height,(right-left+1)/width,(bottom-top+1)/height];
    [box.x,box.y,box.width,box.height].forEach((v,j)=>assert.ok(Math.abs(v-actual[j])<0.01,transform+" highlight coordinate "+j));
  }
});
test("cached pages can return while an uncached page is rendering",async()=>{
  const doc=await openDocument(root,"sample.pdf");
  const cached=await renderPage(root,"sample.pdf",doc.revision,0,1200);
  let missDone=false;
  const miss=renderPage(root,"sample.pdf",doc.revision,1,1500).then(()=>{missDone=true;});
  try{
    const read=await renderPage(root,"sample.pdf",doc.revision,0,1200);
    assert.strictEqual(read,cached);
    assert.equal(missDone,false);
  }finally{await miss;}
});
test("non-embedded Japanese CID text draws using an installed fallback font",{
  skip:!existsSync("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc")&&
    !(process.platform==="win32"&&existsSync(join(process.env.WINDIR||"C:/Windows","Fonts","msgothic.ttc")))?
    "Japanese font fixture needs Noto Sans CJK (Linux) or MS Gothic (Windows)":false,
},async()=>{
  const stream="BT /F1 20 Tf 50 700 Td <907a4f1d5b503092691c7d22> Tj ET";
  const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R >>",
    "<< /Type /Font /Subtype /Type0 /BaseFont /Gothic /Encoding /UniJIS-UTF16-H /DescendantFonts [5 0 R] >>",
    "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /Gothic /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 6 >> /FontDescriptor 6 0 R >>",
    "<< /Type /FontDescriptor /FontName /Gothic /FontBBox [-200 -200 1200 1200] /Flags 4 /ItalicAngle 0 /Ascent 1000 /Descent -200 /StemV 80 >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
  const path="japanese.pdf";
  await writeFile(join(root,path),makePdf(objects));
  const doc=await openDocument(root,path);
  assert.match((await pageText(root,path,doc.revision,0)).text,/遺伝子/);
  const image=await renderPage(root,path,doc.revision,0,800);
  assert.equal(image.mimeType,"image/png");
  const {data}=PNG.sync.read(Buffer.from(image.data,"base64"));
  let ink=0;for(let i=0;i<data.length;i+=4)if(data[i]<180)ink++;
  assert.ok(ink>100,"Japanese text was not rendered");
});
test("image-heavy pages use JPEG and cached pages survive document switches",async()=>{
  const size=200;
  const pixels=Buffer.alloc(size*size*3);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const at=(y*size+x)*3;pixels[at]=(x*7+y*3)%245;pixels[at+1]=(x*3+y*6)%245;pixels[at+2]=(x*9+y*2)%245;
  }
  const hex=pixels.toString("hex")+">";
  const stream="q 200 0 0 200 0 0 cm /Im0 Do Q";
  const file=makePdf(["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    `<< /Type /XObject /Subtype /Image /Width ${size} /Height ${size} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length ${hex.length} >>\nstream\n${hex}\nendstream`]);
  await writeFile(join(root,"image.pdf"),file);
  const doc=await openDocument(root,"image.pdf");
  const image=await renderPage(root,"image.pdf",doc.revision,0,400);
  assert.equal(image.mimeType,"image/jpeg");
  assert.equal(Buffer.from(image.data,"base64").subarray(0,3).toString("hex"),"ffd8ff");
  await openDocument(root,"sample.pdf");
  assert.strictEqual(await renderPage(root,"image.pdf",doc.revision,0,400),image);
  await writeFile(join(root,"image.pdf"),fixture(["Changed"]));
  await assert.rejects(renderPage(root,"image.pdf",doc.revision,0,400),/changed/);
});
test("optional contents, page text and rotated raster",async()=>{
  const objects=["<< /Type /Catalog /Pages 2 0 R /Outlines 6 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const text="BT /F1 20 Tf 50 700 Td (Hello from PDF) Tj ET";
  objects.push(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Outlines /First 7 0 R /Last 7 0 R /Count 1 >>",
    "<< /Title (Introduction) /Parent 6 0 R /Dest [3 0 R /Fit] >>");
  await writeFile(join(root,"outline.pdf"),makePdf(objects));
  const doc=await openDocument(root,"outline.pdf");
  assert.deepEqual(await documentOutline(root,"outline.pdf",doc.revision),[{title:"Introduction",page:0,depth:0}]);
  assert.match((await pageText(root,"outline.pdf",doc.revision,0)).text,/Hello from PDF/);
  const rotated=await renderPage(root,"outline.pdf",doc.revision,0,800,1);
  assert.ok(rotated.width>rotated.height);
  const straight=await renderPage(root,"outline.pdf",doc.revision,0,800,0);
  assert.ok(straight.width<straight.height);
  assert.notEqual(straight.data,rotated.data);
});
test("search all pages, repeated terms, highlight geometry, no matches",async()=>{
  const r=await searchDocument(root,"sample.pdf",revision,0,"phenotype");
  assert.equal(r.totalOnBatch,2);assert.equal(r.next,null);
  assert.deepEqual(r.hits.map(h=>h.page),[0,2]);
  assert.ok(r.hits[0].boxes.length>0);
  assert.ok(r.hits[0].boxes.every(b=>b.x>=0&&b.y>=0&&b.width>0&&b.height>0));
  const repeat=await searchDocument(root,"sample.pdf",revision,0,"knockout");
  assert.equal(repeat.hits.length,2);assert.ok(repeat.hits[1].start>repeat.hits[0].start);
  assert.equal((await searchDocument(root,"sample.pdf",revision,0,"missing")).hits.length,0);
});
test("block out-of-workspace and symlink access, non-PDF paths",async t=>{
  await assert.rejects(resolvePdf(root,join(outside,"secret.pdf")),/outside/);
  let escape="escape.pdf";
  try {
    await symlink(join(outside,"secret.pdf"),join(root,escape));
  } catch(e) {
    if(process.platform!=="win32" || e.code!=="EPERM") throw e;
    // Windows without file symlink privileges can test the same realpath boundary via a junction.
    t.diagnostic("File symlink permission unavailable; testing an external directory junction");
    await symlink(outside,join(root,"linked"),"junction");
    escape=join("linked","secret.pdf");
  }
  await assert.rejects(resolvePdf(root,escape),/outside/);
  await assert.rejects(resolvePdf(root,"foo.txt"),/Only PDF/);
});
test("revision mismatch and out-of-range page",async()=>{
  await assert.rejects(renderPage(root,"sample.pdf","old",0,400),/changed/);
  await assert.rejects(renderPage(root,"sample.pdf",revision,99,400),/range/);
});
test("dense page resumes exactly, survives interleaving and can count without boxes",async()=>{
  const path="dense.pdf";
  const input=fixture(["a ".repeat(900),"a a"]);
  // Equal-length replacements keep the PDF stream length and xref unchanged.
  await writeFile(join(root,path),Buffer.from(input.toString().replace("/F1 20 Tf 50 700 Td","/F1 .5 Tf 01 700 Td")));
  const {revision}=await openDocument(root,path);
  const search=(page,skip,countOnly=false)=>searchDocument(root,path,revision,page,"a",skip,countOnly);
  const first=await search(0,0);
  assert.equal(first.hits.length,200);
  const rest=await search(first.next,first.nextSkip,true);
  assert.deepEqual(rest.hits,[]);
  assert.equal(rest.totalOnBatch,702);
  assert.equal(rest.next,null);
  const all=[...first.hits];
  let next=first.next,skip=first.nextSkip;
  while(next!==null){
    const r=await search(next,skip);
    assert.ok(r.hits.length<=200);
    all.push(...r.hits);
    next=r.next;skip=r.nextSkip;
  }
  assert.equal(all.length,902);
  for(const page of [0,1]){
    const {text}=await pageText(root,path,revision,page);
    assert.deepEqual(all.filter(h=>h.page===page).map(({start,count,snippet})=>({start,count,snippet})),findText(text,"a"));
  }
});
test("search continues across batches",async()=>{
  await writeFile(join(root,"long.pdf"),fixture(Array.from({length:15},()=> "target text")));
  const doc=await openDocument(root,"long.pdf");
  let next=0,skip=0,total=0;
  while(next!==null){const r=await searchDocument(root,"long.pdf",doc.revision,next,"target",skip);total+=r.totalOnBatch;next=r.next;skip=r.nextSkip;}
  assert.equal(total,15);
});
test("page requests at the raster limit share one cached raster",async()=>{
  const path="capped.pdf";
  await writeFile(join(root,path),fixture(["Capped raster","Second page"]));
  const {revision:rev}=await openDocument(root,path);
  const first=await renderPage(root,path,rev,0,1920);
  assert.deepEqual([first.width,first.height],[1864,2413]);
  for(const width of [2048,2176,2200])assert.strictEqual(await renderPage(root,path,rev,0,width),first);
  // Below the limit a request still gets the width it asked for.
  const below=await renderPage(root,path,rev,0,1800);
  assert.equal(below.width,1800);
  assert.notStrictEqual(below,first);
  // Rotations never share an entry. A quarter turn is wider, so 2200 is below its limit.
  const flipped=await renderPage(root,path,rev,0,2200,2);
  assert.notStrictEqual(flipped,first);
  assert.notEqual(flipped.data,first.data);
  assert.strictEqual(await renderPage(root,path,rev,0,2000,2),flipped);
  assert.equal((await renderPage(root,path,rev,0,2200,1)).width,2200);
  // A width not asked for before is served while another render is in flight.
  let missDone=false;
  const miss=renderPage(root,path,rev,1,1500).then(()=>{missDone=true;});
  try{
    assert.strictEqual(await renderPage(root,path,rev,0,2100),first);
    assert.equal(missDone,false);
  }finally{await miss;}
  // The same holds when the page size comes from PDFium during the render rather than from open.
  shutdownReader();
  const cold=await renderPage(root,path,rev,0,2200);
  assert.deepEqual([cold.width,cold.height],[1864,2413]);
  assert.equal(cold.data,first.data);
  assert.strictEqual(await renderPage(root,path,rev,0,1920),cold);
  // A shared entry is still refused once the file changes, idle or busy.
  await writeFile(join(root,path),fixture(["Changed"]));
  await assert.rejects(renderPage(root,path,rev,0,2048),/changed/);
  await writeFile(join(root,"capped-busy.pdf"),fixture(["Busy"]));
  const other=await openDocument(root,"capped-busy.pdf");
  await renderPage(root,"capped-busy.pdf",other.revision,0,400);
  const busy=renderPage(root,"capped-busy.pdf",other.revision,0,1700);
  try{await assert.rejects(renderPage(root,path,rev,0,2176),/changed/);}finally{await busy;}
});
function imageFixture(size){
  const pixels=Buffer.alloc(size*size*3);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const at=(y*size+x)*3;pixels[at]=(x*7+y*3)%245;pixels[at+1]=(x*3+y*6)%245;pixels[at+2]=(x*9+y*2)%245;
  }
  const hex=pixels.toString("hex")+">";
  const stream="q 200 0 0 200 0 0 cm /Im0 Do Q BT /F1 12 Tf 20 100 Td (Caption over image) Tj ET";
  return makePdf(["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /XObject << /Im0 5 0 R >> /Font << /F1 6 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    `<< /Type /XObject /Subtype /Image /Width ${size} /Height ${size} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length ${hex.length} >>\nstream\n${hex}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]);
}
test("a kept page handle gives the same rasters and text as a fresh one",async()=>{
  await writeFile(join(root,"kept-text.pdf"),fixture(["Kept handle phenotype 0123456789"]));
  await writeFile(join(root,"kept-image.pdf"),imageFixture(300));
  for(const path of ["kept-text.pdf","kept-image.pdf"]){
    const {revision:rev,pages}=await openDocument(root,path);
    const ratio=pages[0].height/pages[0].width;
    const tile=(fullWidth,row,col)=>({fullWidth,fullHeight:Math.round(fullWidth*ratio),row,col});
    // Small before large, across rotations, tiles and text: the order a reader produces.
    const steps=[
      ()=>renderPage(root,path,rev,0,300),
      ()=>pageSelection(root,path,rev,0),
      ()=>renderPage(root,path,rev,0,1500,0,tile(1500,0,0)),
      ()=>renderPage(root,path,rev,0,1500,0,tile(1500,1,1)),
      ()=>searchDocument(root,path,rev,0,"phenotype"),
      ()=>renderPage(root,path,rev,0,900,1),
      ()=>renderPage(root,path,rev,0,2400,2,tile(2400,1,0)),
      ()=>pageText(root,path,rev,0),
      ()=>renderPage(root,path,rev,0,640,3),
    ];
    // Reference: a new worker, and so a newly loaded page, for every step.
    const fresh=[];
    for(const step of steps){shutdownReader();fresh.push(await step());}
    shutdownReader();
    await openDocument(root,path);
    const before=await readerStats();
    const kept=[];
    for(const step of steps)kept.push(await step());
    const after=await readerStats();
    assert.deepEqual(kept,fresh,path+" differs with a kept page handle");
    assert.equal(after.pageLoads-before.pageLoads,1,path+" page loads");
    assert.equal(after.textLoads-before.textLoads,1,path+" text page loads");
    assert.equal(after.heldPage,true);
    assert.equal(after.pageLoads-after.pageCloses,1);
  }
});
test("kept page handles are released on page change and document switch",async()=>{
  shutdownReader();
  const path="kept-pages.pdf";
  await writeFile(join(root,path),fixture(["Kept handle phenotype","Other page"]));
  const {revision:rev}=await openDocument(root,path);
  assert.deepEqual(await readerStats(),{pageLoads:0,pageCloses:0,textLoads:0,textCloses:0,heldPage:false,heldText:false});
  await searchDocument(root,path,rev,0,"phenotype");
  assert.deepEqual(await readerStats(),{pageLoads:2,pageCloses:1,textLoads:2,textCloses:1,heldPage:true,heldText:true});
  await renderPage(root,path,rev,0,700);
  assert.deepEqual(await readerStats(),{pageLoads:3,pageCloses:2,textLoads:2,textCloses:2,heldPage:true,heldText:false});
  // Replacing the document closes its page first; nothing of it remains in the worker.
  await writeFile(join(root,"kept-switch.pdf"),fixture(["Switch target"]));
  const next=await openDocument(root,"kept-switch.pdf");
  assert.deepEqual(await readerStats(),{pageLoads:3,pageCloses:3,textLoads:2,textCloses:2,heldPage:false,heldText:false});
  // The new document's page is the one kept from here on.
  await renderPage(root,"kept-switch.pdf",next.revision,0,500);
  assert.deepEqual(await readerStats(),{pageLoads:4,pageCloses:3,textLoads:2,textCloses:2,heldPage:true,heldText:false});
});
test("the worker closes kept handles in order and never reuses them across documents or failures",async()=>{
  const log=[],rendered=[],docs=new Set(),pages=new Map(),texts=new Map();
  let next=1,fail,trapped=false;
  const live=(map,handle,kind)=>{
    if(trapped)throw new WebAssembly.RuntimeError("trapped again");
    if(!map.has(handle))throw Error("stale "+kind+" handle "+handle);
    return map.get(handle);
  };
  globalThis.__pdfGlideFake={HEAPU8:new Uint8Array(4096),FS:{},wasmExports:{malloc:()=>8,free(){}},
    _FPDF_InitLibrary(){},_FPDF_GetLastError:()=>0,_FPDF_GetPageCount:()=>3,
    _FPDF_LoadMemDocument(){const d=next++;docs.add(d);return d;},
    _FPDF_CloseDocument(d){
      if(!docs.has(d))throw Error("stale document "+d);
      for(const page of pages.values())if(page.d===d)throw Error("document closed before its page");
      docs.delete(d);log.push("closeDocument "+d);
    },
    _FPDF_LoadPage(d,i){
      if(!docs.has(d))throw Error("stale document "+d);
      if(i===9)return 0;
      const p=next++;pages.set(p,{d,i});log.push(`loadPage ${d}/${i}`);return p;
    },
    _FPDF_ClosePage(p){
      const page=live(pages,p,"page");
      for(const owner of texts.values())if(owner===p)throw Error("page closed before its text page");
      pages.delete(p);log.push(`closePage ${page.d}/${page.i}`);
    },
    _FPDFText_LoadPage(p){const page=live(pages,p,"page");const t=next++;texts.set(t,p);log.push(`loadText ${page.d}/${page.i}`);return t;},
    _FPDFText_ClosePage(t){const page=pages.get(live(texts,t,"text"));texts.delete(t);log.push(`closeText ${page.d}/${page.i}`);},
    _FPDFText_CountChars(t){live(texts,t,"text");return 0;},
    _FPDFBitmap_CreateEx:()=>1,_FPDFBitmap_FillRect(){},_FPDFBitmap_Destroy(){},
    _FPDF_RenderPageBitmap(bitmap,p){
      const page=live(pages,p,"page");
      rendered.push(`${page.d}/${page.i}`);
      if(fail){const error=fail;fail=undefined;if(error instanceof WebAssembly.RuntimeError)trapped=true;throw error;}
    },
  };
  const waiting=new Map();
  let deliver,id=0;
  const port={on(_,handler){deliver=handler;},postMessage(response){waiting.get(response.id)(response);waiting.delete(response.id);}};
  try{
    pdfiumWorkerMain(port,{glue:"async()=>globalThis.__pdfGlideFake",importMeta:"a",defineProperty:"b",wasm:{}},()=>({mimeType:"image/png",length:1,data:"x"}));
    const call=request=>new Promise(resolve=>{waiting.set(++id,resolve);deliver({id,request});});
    const ok=async request=>{const response=await call(request);assert.equal(response.ok,true,JSON.stringify(response));return response.value;};
    const render=(key,index)=>({op:"render",key,index,width:4,height:4,maxBytes:1000});
    const since=()=>log.splice(0);
    await ok({op:"open",key:"a",bytes:new Uint8Array(8)});
    await ok({op:"open",key:"b",bytes:new Uint8Array(8)});
    await ok(render("a",0));await ok(render("a",0));
    assert.deepEqual(since(),["loadPage 1/0"]);
    // The same page index of another document is a different page.
    await ok(render("b",0));
    assert.deepEqual(since(),["closePage 1/0","loadPage 2/0"]);
    assert.deepEqual(rendered,["1/0","1/0","2/0"]);
    await ok({op:"text",key:"b",index:0});await ok({op:"boxes",key:"b",index:0,ranges:[]});
    await ok({op:"selection",key:"b",index:0});await ok(render("b",0));
    assert.deepEqual(since(),["loadText 2/0"]);
    await ok(render("b",1));
    assert.deepEqual(since(),["closeText 2/0","closePage 2/0","loadPage 2/1"]);
    // A failed call releases the page it used, and the next call loads it again.
    await ok({op:"text",key:"b",index:1});
    fail=Error("boom");
    assert.deepEqual(await call(render("b",1)),{id,ok:false,failure:{kind:"error",message:"boom"}});
    assert.deepEqual(since(),["loadText 2/1","closeText 2/1","closePage 2/1"]);
    assert.deepEqual(await ok({op:"stats"}),{pageLoads:3,pageCloses:3,textLoads:2,textCloses:2,heldPage:false,heldText:false});
    await ok(render("b",1));await ok({op:"text",key:"b",index:1});
    assert.deepEqual(since(),["loadPage 2/1","loadText 2/1"]);
    // A page that cannot be loaded leaves nothing held, and the document keeps working.
    assert.deepEqual((await call(render("b",9))).failure,{kind:"error",message:"Page 10 could not be loaded"});
    assert.deepEqual(since(),["closeText 2/1","closePage 2/1"]);
    assert.equal((await ok({op:"stats"})).heldPage,false);
    await ok(render("b",1));await ok({op:"text",key:"b",index:1});
    assert.deepEqual(since(),["loadPage 2/1","loadText 2/1"]);
    // Closing a document closes its text page, then its page, then the document.
    await ok({op:"close",key:"b"});
    assert.deepEqual(since(),["closeText 2/1","closePage 2/1","closeDocument 2"]);
    assert.deepEqual((await call(render("b",1))).failure,{kind:"missing"});
    // Closing a document that does not own the kept page leaves that page alone.
    const other=next;
    await ok({op:"open",key:"c",bytes:new Uint8Array(8)});
    await ok(render("a",2));await ok({op:"close",key:"c"});await ok(render("a",2));
    await ok({op:"close",key:"a"});
    assert.deepEqual(since(),["loadPage 1/2","closeDocument "+other,"closePage 1/2","closeDocument 1"]);
    const stats=await ok({op:"stats"});
    assert.deepEqual([stats.pageLoads-stats.pageCloses,stats.textLoads-stats.textCloses,stats.heldPage,stats.heldText],[0,0,false,false]);
    assert.deepEqual([docs.size,pages.size,texts.size],[0,0,0]);
    // A trap is reported as itself even though the module can no longer close the page.
    await ok({op:"open",key:"d",bytes:new Uint8Array(8)});
    await ok(render("d",0));
    fail=new WebAssembly.RuntimeError("unreachable");
    assert.deepEqual((await call(render("d",0))).failure,{kind:"fatal",message:"unreachable"});
  }finally{delete globalThis.__pdfGlideFake;}
});
async function searchAll(path,rev,query){
  const hits=[],batches=[];
  let next=0,skip=0,total=0;
  while(next!==null){
    const r=await searchDocument(root,path,rev,next,query,skip);
    hits.push(...r.hits);total+=r.totalOnBatch;batches.push(r.scanned);
    next=r.next;skip=r.nextSkip;
  }
  return {hits,total,batches};
}
test("later searches and the text panel reuse extracted page text",async()=>{
  shutdownReader();
  const path="text-cache.pdf";
  const pages=Array.from({length:8},(_,i)=>i===3?"Needle on page four":"Filler page "+i);
  await writeFile(join(root,path),fixture(pages));
  const {revision:rev}=await openDocument(root,path);
  const loads=async()=>{const s=await readerStats();return [s.pageLoads,s.textLoads];};
  assert.deepEqual(textCacheStats(),{pages:0,chars:0});
  // The first search parses every page once.
  const first=await searchAll(path,rev,"needle");
  assert.deepEqual(first.hits.map(h=>h.page),[3]);
  assert.deepEqual(await loads(),[8,8]);
  const texts=[];
  for(let i=0;i<8;i++)texts.push((await pageText(root,path,rev,i)).text);
  assert.deepEqual(await loads(),[8,8],"the text panel parsed a page again");
  assert.deepEqual(textCacheStats(),{pages:8,chars:texts.reduce((sum,text)=>sum+text.length,0)});
  // Another query needs PDFium only for the highlight boxes of the page it matches.
  assert.deepEqual((await searchAll(path,rev,"missing")).hits,[]);
  assert.deepEqual(await loads(),[8,8],"a search without matches parsed a page again");
  const filler=await searchAll(path,rev,"page 6");
  assert.deepEqual(filler.hits.map(h=>h.page),[6]);
  assert.deepEqual(await loads(),[9,9]);
  // Results from held text equal those of a reader that holds nothing.
  const again=await searchAll(path,rev,"needle");
  shutdownReader();
  assert.deepEqual(textCacheStats(),{pages:0,chars:0});
  const fresh=await searchAll(path,rev,"needle");
  assert.deepEqual(again.hits,first.hits);
  assert.deepEqual(fresh.hits,first.hits);
  for(let i=0;i<8;i++)assert.equal((await pageText(root,path,rev,i)).text,texts[i]);
  // Another document never sees this text, and replaces it.
  await writeFile(join(root,"text-cache-other.pdf"),fixture(["Other filler","Needle elsewhere"]));
  const other=await openDocument(root,"text-cache-other.pdf");
  assert.deepEqual((await searchAll("text-cache-other.pdf",other.revision,"needle")).hits.map(h=>h.page),[1]);
  assert.equal(textCacheStats().pages,2);
  assert.deepEqual((await searchAll(path,rev,"needle")).hits,first.hits);
  // A changed file is refused although its old text is held, and its new text is what is searched.
  await writeFile(join(root,path),fixture(["Rewritten needle","No match here"]));
  await assert.rejects(searchDocument(root,path,rev,0,"needle"),/changed/);
  await assert.rejects(pageText(root,path,rev,3),/changed/);
  const changed=await openDocument(root,path);
  assert.deepEqual((await searchAll(path,changed.revision,"needle")).hits.map(h=>h.page),[0]);
  assert.match((await pageText(root,path,changed.revision,0)).text,/Rewritten/);
});
test("held page text stays within its limit and keeps the first pages",async()=>{
  shutdownReader();
  const path="text-limit.pdf";
  await writeFile(join(root,path),fixture(Array.from({length:5},(_,i)=>"Limited text "+i)));
  const {revision:rev}=await openDocument(root,path);
  const length=(await pageText(root,path,rev,0)).text.length;
  shutdownReader();
  const limit=textCacheLimit.chars;
  textCacheLimit.chars=length*3+1;
  try{
    const first=await searchAll(path,rev,"text");
    assert.deepEqual(textCacheStats(),{pages:3,chars:length*3});
    const before=await readerStats();
    // Pages past the limit are read again; the result does not depend on what is held.
    assert.deepEqual(await searchAll(path,rev,"text"),first);
    assert.deepEqual(first.hits.map(h=>h.page),[0,1,2,3,4]);
    assert.deepEqual(textCacheStats(),{pages:3,chars:length*3});
    const after=await readerStats();
    assert.equal(after.pageLoads-before.pageLoads,5);
    assert.equal(after.pageLoads-after.pageCloses,1);
  }finally{textCacheLimit.chars=limit;}
});
test("a search goes past its batch only while nothing waits, within the page limit",async()=>{
  shutdownReader();
  const path="search-batch.pdf";
  const count=SEARCH_MAX_PAGES+20;
  await writeFile(join(root,path),fixture(Array.from({length:count},(_,i)=>i===2?"Early needle":i===count-10?"Late needle tail":"Filler")));
  const {revision:rev}=await openDocument(root,path);
  const spans=batches=>batches.map((end,i)=>end-(i?batches[i-1]:0));
  // Before any text is held, every RPC still scans at least one batch and never passes the limit.
  const cold=await searchAll(path,rev,"tail");
  assert.deepEqual(cold.hits.map(h=>h.page),[count-10]);
  assert.equal(cold.batches.at(-1),count);
  for(const [i,span] of spans(cold.batches).entries())
    assert.ok(span<=SEARCH_MAX_PAGES&&(span>=6||i===cold.batches.length-1),"batch of "+span+" pages");
  assert.equal(textCacheStats().pages,count);
  // With the text held, a search without early matches takes two round trips instead of one per six pages.
  const warm=await searchAll(path,rev,"tail");
  assert.deepEqual(warm.hits,cold.hits);
  assert.deepEqual(warm.batches,[SEARCH_MAX_PAGES,count]);
  // The first RPC returns its batch at once when it has matches to show; later ones go on.
  const early=await searchAll(path,rev,"needle");
  assert.deepEqual(early.hits.map(h=>h.page),[2,count-10]);
  assert.deepEqual(early.batches,[6,6+SEARCH_MAX_PAGES,count]);
  // A waiting request ends the RPC after the usual batch.
  const search=searchDocument(root,path,rev,0,"tail");
  const waiting=readerStats();
  const result=await search;
  await waiting;
  assert.deepEqual([result.scanned,result.next,result.hits.length],[6,6,0]);
  // A later RPC stops at the page limit too, and counting goes on like finding.
  const limited=await searchDocument(root,path,rev,6,"tail",0,true);
  assert.deepEqual([limited.scanned,limited.next,limited.totalOnBatch],[6+SEARCH_MAX_PAGES,6+SEARCH_MAX_PAGES,0]);
  const rest=await searchDocument(root,path,rev,limited.next,"tail",0,true);
  assert.deepEqual([rest.scanned,rest.next,rest.totalOnBatch],[count,null,1]);
});
test("the worker reports a missing bitmap or buffer instead of using it",async()=>{
  const calls=[];
  let memory=true,bitmap=1,encoded=0;
  globalThis.__pdfGlideFake={HEAPU8:new Uint8Array(4096),FS:{},wasmExports:{malloc:()=>memory?8:0,free(p){calls.push("free "+p);}},
    _FPDF_InitLibrary(){},_FPDF_GetLastError:()=>0,_FPDF_GetPageCount:()=>1,_FPDF_LoadMemDocument:()=>1,_FPDF_CloseDocument(){},
    _FPDF_LoadPage:()=>2,_FPDF_ClosePage(){calls.push("closePage");},
    _FPDFText_LoadPage:()=>3,_FPDFText_ClosePage(){calls.push("closeText");},_FPDFText_CountChars:()=>5,
    _FPDFText_GetText(page,start,count,buffer){calls.push("getText "+buffer);return 0;},
    _FPDFBitmap_CreateEx:()=>bitmap,_FPDFBitmap_FillRect(b){calls.push("fill "+b);},
    _FPDF_RenderPageBitmap(b){calls.push("render "+b);},_FPDFBitmap_Destroy(b){calls.push("destroy "+b);},
  };
  const waiting=new Map();
  let deliver,id=0;
  const port={on(_,handler){deliver=handler;},postMessage(response){waiting.get(response.id)(response);waiting.delete(response.id);}};
  try{
    pdfiumWorkerMain(port,{glue:"async()=>globalThis.__pdfGlideFake",importMeta:"a",defineProperty:"b",wasm:{}},()=>{encoded++;return {mimeType:"image/png",length:1,data:"x"};});
    const call=request=>new Promise(resolve=>{waiting.set(++id,resolve);deliver({id,request});});
    const since=()=>calls.splice(0);
    const render={op:"render",key:"a",index:0,width:4,height:4,maxBytes:1000};
    assert.equal((await call({op:"open",key:"a",bytes:new Uint8Array(8)})).ok,true);
    // Without a bitmap nothing is drawn, so the buffer's old contents must not become the page.
    bitmap=0;
    assert.deepEqual((await call(render)).failure,{kind:"error",message:"Not enough memory to render the page"});
    assert.deepEqual(since(),["free 8","closePage"]);
    assert.equal(encoded,0);
    bitmap=1;
    assert.equal((await call(render)).ok,true);
    assert.deepEqual(since(),["fill 1","render 1","destroy 1","free 8"]);
    assert.equal(encoded,1);
    // Without a buffer PDFium is never asked to write the text.
    memory=false;
    assert.deepEqual((await call({op:"text",key:"a",index:0})).failure,{kind:"error",message:"Not enough memory to read the page text"});
    assert.deepEqual(since(),["closeText","closePage"]);
    memory=true;
    assert.deepEqual((await call({op:"text",key:"a",index:0})).value,{text:""});
    assert.deepEqual(since(),["getText 8","free 8"]);
  }finally{delete globalThis.__pdfGlideFake;}
});
test.after(async()=>{shutdownReader();await rm(root,{recursive:true,force:true});await rm(outside,{recursive:true,force:true});await rm(buildDir,{recursive:true,force:true});});
