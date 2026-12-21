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
await build({entryPoints:["server/documents.ts","server/png.ts","shared/search.ts","server/paths.ts"],outdir:buildDir,platform:"node",format:"cjs",bundle:true,target:"node22",outExtension:{".js":".cjs"},logLevel:"warning"});
const {openDocument,renderPage,searchDocument,documentOutline,pageText,pageSelection,shutdownReader}=await import(pathToFileURL(join(buildDir,"server/documents.cjs")).href);
const {findText}=await import(pathToFileURL(join(buildDir,"shared/search.cjs")).href);
const {resolvePdf}=await import(pathToFileURL(join(buildDir,"server/paths.cjs")).href);
const {encodeLosslessPng}=await import(pathToFileURL(join(buildDir,"server/png.cjs")).href);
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
test("literal, case-insensitive, whitespace-aware search",()=>{
  assert.deepEqual(findText("A+B a+b AAB","A+B").map(x=>x.start),[0,4]);
  assert.equal(findText("Gene\r\nexpression","gene expression").length,1);
  assert.equal(findText("マウス マウス","マウス").length,2);
  assert.equal(findText("hi"," ").length,0);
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
test.after(async()=>{shutdownReader();await rm(root,{recursive:true,force:true});await rm(outside,{recursive:true,force:true});await rm(buildDir,{recursive:true,force:true});});
