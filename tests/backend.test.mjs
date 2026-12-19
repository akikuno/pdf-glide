import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp,writeFile,rm,symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
// Exercise the same bundled worker arrangement the Paseo host uses.
const buildDir=await mkdtemp(join(tmpdir(),"pdf-reader-build-"));
await build({entryPoints:["server/documents.ts","shared/search.ts","server/paths.ts"],outdir:buildDir,platform:"node",format:"cjs",bundle:true,target:"node22",outExtension:{".js":".cjs"},logLevel:"warning"});
const {openDocument,renderPage,searchDocument,shutdownReader}=await import(join(buildDir,"server/documents.cjs"));
const {findText}=await import(join(buildDir,"shared/search.cjs"));
const {resolvePdf}=await import(join(buildDir,"server/paths.cjs"));
function fixture(texts){
  const n=texts.length;
  const objects=["<< /Type /Catalog /Pages 2 0 R >>",`<< /Type /Pages /Kids [${texts.map((_,i)=>`${4+i*2} 0 R`).join(" ")}] /Count ${n} >>`,"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  for (const [index,text] of texts.entries()){
    const page=4+index*2;const stream=`BT /F1 20 Tf 50 700 Td (${text}) Tj ET`;
    const box=index===1?"0 0 792 612":"0 0 612 792";
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [${box}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${page+1} 0 R >>`,`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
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
  assert.deepEqual(doc.pages[0],{width:612,height:792});
  assert.deepEqual(doc.pages[1],{width:792,height:612});
  const pic=await renderPage(root,"sample.pdf",revision,0,800);
  assert.equal(pic.width,800);
  assert.equal(Buffer.from(pic.data,"base64").subarray(0,8).toString("hex"),"89504e470d0a1a0a");
  assert.ok(pic.height>pic.width);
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
test("block out-of-workspace and symlink access, non-PDF paths",async()=>{
  await assert.rejects(resolvePdf(root,join(outside,"secret.pdf")),/outside/);
  await symlink(join(outside,"secret.pdf"),join(root,"escape.pdf"));
  await assert.rejects(resolvePdf(root,"escape.pdf"),/outside/);
  await assert.rejects(resolvePdf(root,"foo.txt"),/Only PDF/);
});
test("revision mismatch and out-of-range page",async()=>{
  await assert.rejects(renderPage(root,"sample.pdf","old",0,400),/changed/);
  await assert.rejects(renderPage(root,"sample.pdf",revision,99,400),/range/);
});
test("search continues across batches",async()=>{
  await writeFile(join(root,"long.pdf"),fixture(Array.from({length:15},()=> "target text")));
  const doc=await openDocument(root,"long.pdf");
  let next=0,skip=0,total=0;
  while(next!==null){const r=await searchDocument(root,"long.pdf",doc.revision,next,"target",skip);total+=r.totalOnBatch;next=r.next;skip=r.nextSkip;}
  assert.equal(total,15);
});
test.after(async()=>{shutdownReader();await rm(root,{recursive:true,force:true});await rm(outside,{recursive:true,force:true});await rm(buildDir,{recursive:true,force:true});});
