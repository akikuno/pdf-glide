// Actual renderer + React Native Web, with a local simulated Paseo client transport.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium,webkit } from "playwright";
import { createServer } from "node:http";
import { mkdtemp,writeFile,rm,readFile } from "node:fs/promises";
import { join,resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";

const dir=await mkdtemp(join(tmpdir(),"pdf-glide-web-"));
const baselinePath=join(dir,"client","reader.tsx");
let browser,server,shutdownReader;
try {
  // Benchmark the complete v0.18.0 client, including its original child components.
  const archive=execFileSync("git",["archive","d9a0777a517702e24db53e33965888974e9d5110","client","shared"]);
  execFileSync("tar",["-xf","-","-C",dir],{input:archive});
  await build({entryPoints:["server/documents.ts"],outdir:dir,platform:"node",format:"cjs",bundle:true,target:"node22",outExtension:{".js":".cjs"}});
  const api=await import(pathToFileURL(join(dir,"documents.cjs")).href);
  shutdownReader=api.shutdownReader;
  const texts=Array.from({length:12},(_,i)=>i===2||i===7?"Target phenotype":"Document page "+(i+1));
  const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids ["+texts.map((_,i)=>(4+2*i)+" 0 R").join(" ")+"] /Count "+texts.length+" >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  for(const [i,t] of texts.entries()){
    const stream="BT /F1 20 Tf 50 700 Td ("+t+") Tj ET";
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents "+(5+i*2)+" 0 R >>","<< /Length "+Buffer.byteLength(stream)+" >>\nstream\n"+stream+"\nendstream");
  }
  // Read the hierarchy and page destinations through PDFium, just like a user document.
  const outlineId=objects.length+1;
  objects[0]=`<< /Type /Catalog /Pages 2 0 R /Outlines ${outlineId} 0 R >>`;
  objects.push(
    `<< /Type /Outlines /First ${outlineId+1} 0 R /Last ${outlineId+1} 0 R /Count 2 >>`,
    `<< /Title (Chapter) /Parent ${outlineId} 0 R /First ${outlineId+2} 0 R /Last ${outlineId+2} 0 R /Count 1 /Dest [4 0 R /Fit] >>`,
    `<< /Title (Methods) /Parent ${outlineId+1} 0 R /Dest [12 0 R /Fit] >>`);
  let pdf="%PDF-1.4\n",offsets=[0];
  objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+" 0 obj\n"+o+"\nendobj\n";});
  const xref=Buffer.byteLength(pdf);
  pdf+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
  await writeFile(join(dir,"fixture.pdf"),pdf);
  await build({entryPoints:["test/browser/harness.tsx"],nodePaths:[resolve("node_modules")],outfile:join(dir,"bundle.js"),bundle:true,platform:"browser",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},alias:{"react-native":resolve("test/browser/native-shim.ts")},plugins:[{name:"fixture-sdk",setup(b){
    b.onResolve({filter:/\.reader-baseline$/},()=>({path:baselinePath}));
    const mock=resolve("test/browser/mock-sdk.ts");
    b.onResolve({filter:/^@getpaseo\/plugin(?:\/client(?:\/ui)?)?$/},args=>args.importer===mock?undefined:{path:mock});
  }}]});
  const bundle=await readFile(join(dir,"bundle.js"));
  const stats={open:0,search:0,page:0};
  server=createServer(async(req,res)=>{
    try{
      if(req.url==="/original.pdf")return res.end(await readFile(join(dir,"fixture.pdf")));
      if(req.url==="/bundle.js"){res.setHeader("Content-Type","text/javascript");return res.end(bundle);}
      if(req.url==="/rpc"){
        let body="";for await(const chunk of req)body+=chunk;
        const {name,input:p}=JSON.parse(body);const path="fixture.pdf";
        let result;
        if(name==="pdf.open"){stats.open++;result=await api.openDocument(dir,path);}
        else if(name==="pdf.page"){stats.page++;result=await api.renderPage(dir,path,p.revision,p.page,p.width,p.rotation);}
        else if(name==="pdf.tile")result=await api.renderPage(dir,path,p.revision,p.page,p.fullWidth,p.rotation,p);
        else if(name==="pdf.search"){stats.search++;result=await api.searchDocument(dir,path,p.revision,p.from,p.query,p.skip,p.countOnly);}
        else if(name==="pdf.outline")result=await api.documentOutline(dir,path,p.revision);
        else if(name==="pdf.selection")result=await api.pageSelection(dir,path,p.revision,p.page);
        else if(name==="pdf.text")result=await api.pageText(dir,path,p.revision,p.page);
        else throw Error("unknown RPC "+name);
        res.setHeader("Content-Type","application/json");return res.end(JSON.stringify(result));
      }
      res.setHeader("Content-Type","text/html");
      res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{margin:0;width:100%;height:100%;background:#15171a}#root{display:flex}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');
    }catch(e){res.statusCode=500;res.end(String(e));}
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const url="http://127.0.0.1:"+server.address().port;
  const engine=process.env.BROWSER_ENGINE==="webkit"?webkit:chromium;
  browser=await engine.launch({headless:true,...(process.env.BROWSER_CHANNEL?{channel:process.env.BROWSER_CHANNEL}:{})});
  async function checkToolbar(page){
    const bar=page.getByTestId("pdf-toolbar");
    // Native onLayout can follow the host resize by one frame.
    await page.waitForFunction(()=>{
      const el=document.querySelector('[data-testid="pdf-toolbar"]');
      return el&&el.scrollWidth<=el.clientWidth+1;
    });
    const box=await bar.boundingBox();
    assert.ok(box.height<=50,"toolbar height "+box.height);
    assert.ok(await bar.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"toolbar overflow at "+box.width);
    console.log("Toolbar passed",box.width,box.height);
  }
  if(process.env.TEST_SELECTION==="1"){
    const ctx=await browser.newContext({viewport:{width:1200,height:900},permissions:["clipboard-read","clipboard-write"]});
    const page=await ctx.newPage();
    page.setDefaultTimeout(6000);
    await page.setContent('<body style="font:24px sans-serif;margin:60px">配列の確認<br>PCRを合わせる<br>Word selection test</body>');
    await page.pdf({path:join(dir,"fixture.pdf"),format:"Letter"});
    const doc=await api.openDocument(dir,"fixture.pdf");
    const {glyphs}=await api.pageSelection(dir,"fixture.pdf",doc.revision,0);
    const chars=glyphs.filter((_,i)=>i%5===0).map(n=>String.fromCodePoint(n));
    console.log("PDF text",JSON.stringify(chars.join("")));
    if(process.env.QUALITY_DIR){
      for(const version of ["baseline","candidate"]){
        const preview=await browser.newPage({viewport:{width:1200,height:900},deviceScaleFactor:3});
        preview.setDefaultTimeout(8000);
        preview.on("pageerror",e=>console.log(e.message));
        await preview.goto(url+(version==="baseline"?"?baseline=1":""));
        const layer=preview.getByLabel("Select PDF text").first();
        await layer.waitFor();
        const plus=preview.getByRole("button",{name:"Zoom in",exact:true});
        for(let i=0;i<4;i++)await plus.click();
        await preview.getByText("200%",{exact:true}).waitFor();
        const t=performance.now();
        if(version==="candidate")await preview.waitForFunction(()=>{
          const tiles=[...document.querySelectorAll('[data-testid="pdf-detail"] img')];
          return tiles.length>=4&&tiles.every(img=>img.naturalWidth>0);
        });
        const readyMs=Math.round(performance.now()-t);
        await preview.waitForTimeout(400);
        const rect=await layer.boundingBox();
        const baseWidth=await preview.getByLabel("PDF page 1",{exact:true}).first().evaluate(el=>el.querySelector("img")?.naturalWidth);
        const tileCount=await preview.getByTestId("pdf-detail").count();
        console.log("Quality",version,rect,baseWidth,tileCount,readyMs);
        const x=Math.round(rect.x+rect.width*0.06),y=Math.round(rect.y+rect.height*0.05);
        await preview.screenshot({path:join(process.env.QUALITY_DIR,version+".png"),clip:{x,y,width:398,height:165}});
        if(version==="candidate"){
          assert.ok(tileCount===4,"only draw visible tiles");
          await preview.mouse.move(240,350);
          await preview.mouse.wheel(0,750);
          await preview.waitForTimeout(800);
          const shifted=await layer.boundingBox();
          assert.ok(shifted.y<rect.y-600);
          const firstTile=await preview.getByTestId("pdf-detail").first().boundingBox();
          assert.ok(firstTile.y>shifted.y+500,"detail follows vertical scrolling");
        }
        await preview.close();
      }
    }
    await page.goto(url);
    const layer=page.getByLabel("Select PDF text").first();
    await layer.waitFor();
    for(const mode of ["normal","zoom","rotate"]){
      const zoom=mode==="zoom";
      if(zoom){
        await page.getByRole("button",{name:"Zoom in",exact:true}).click();
        await page.waitForTimeout(400);
      }
      if(mode==="rotate"){
        for(const name of ["Zoom options","Fit whole page","More PDF tools","Rotate clockwise"])
          await page.getByRole("button",{name,exact:true}).click();
        await page.waitForTimeout(400);
      }
      const rect=await layer.boundingBox();
      const point=s=>{
        const i=chars.indexOf(s)*5;
        assert.ok(i>=0,s);
        const x=(glyphs[i+1]+glyphs[i+3])/200000,y=(glyphs[i+2]+glyphs[i+4])/200000;
        return [rect.x+rect.width*(mode==="rotate"?1-y:x),rect.y+rect.height*(mode==="rotate"?x:y)];
      };
      const a=point("列"),b=point("合");
      if(mode==="normal"){
        const marker=page.getByRole("button",{name:"Highlight mode",exact:true});
        await marker.click();
        await page.mouse.move(...a);
        await page.mouse.down();
        await page.mouse.move(...b,{steps:8});
        await page.mouse.up();
        await page.getByTestId("pdf-highlight").first().waitFor();
        await marker.click();
        await page.mouse.click(...a);
        await page.getByRole("button",{name:"Remove highlight"}).click();
        await page.getByTestId("pdf-highlight").first().waitFor({state:"detached"});
      }
      await page.mouse.move(...(zoom?b:a));
      await page.mouse.down();
      await page.mouse.move(...(zoom?a:b),{steps:10});
      await page.mouse.up();
      const copy=page.getByRole("button",{name:"Copy selected text"});
      await copy.waitFor();
      await page.evaluate(()=>navigator.clipboard.writeText(""));
      if(zoom)await copy.click();else await page.keyboard.press("Control+c");
      await page.waitForFunction(async()=>!!(await navigator.clipboard.readText()));
      assert.equal((await page.evaluate(()=>navigator.clipboard.readText())).replace(/\r/g,""),"列の確認\nPCRを合");
    }
    console.log("Japanese selection, shortcut, reverse drag, zoom and rotation passed");
    await ctx.close();
    for(const device of ["phone","tablet","android"]){
      const android=device==="android";
      const mobile=await browser.newContext({hasTouch:true,isMobile:true,deviceScaleFactor:2,
        viewport:device!=="phone"?{width:820,height:1180}:{width:390,height:844},permissions:["clipboard-read","clipboard-write"]});
      const p=await mobile.newPage();
      p.setDefaultTimeout(4000);
      p.on("pageerror",e=>console.error(e.message));
      const cdp=await mobile.newCDPSession(p);
      await p.goto(url+(android?"?android=1":""));
      const target=p.getByLabel("Select PDF text").first();
      await target.waitFor();
      await checkToolbar(p);
      assert.equal(await p.getByLabel("Go to page").count(),0);
      assert.equal(await p.getByRole("button",{name:"Next page",exact:true}).count(),0);
      const action=name=>p.getByRole("button",{name,exact:true});
      await action("Highlight mode").tap();
      await tap("確",true);
      await p.getByTestId("pdf-highlight").first().waitFor();
      await action("Highlight mode").tap();
      await tap("確");
      await action("Remove highlight").tap();
      await p.getByTestId("pdf-highlight").first().waitFor({state:"detached"});
      async function point(s){
        const rect=await target.boundingBox();
        const i=chars.indexOf(s)*5;
        const x=rect.x+rect.width*(glyphs[i+1]+glyphs[i+3])/200000;
        const y=rect.y+rect.height*(glyphs[i+2]+glyphs[i+4])/200000;
        return {x,y};
      }
      async function tap(s,hold=false){
        const {x,y}=await point(s);
        await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
        if(hold)await p.waitForTimeout(560);
        await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      }
      async function drag(from,to,expected){
        const a=await point(from),b=await point(to);
        const fire=(type,touchPoints)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints});
        await fire("touchStart",[a]);
        await p.waitForTimeout(370);
        const selection=p.getByTestId("pdf-selection");
        const initial=await selection.first().boundingBox();
        for(let i=1;i<=6;i++)await fire("touchMove",[{x:a.x+(b.x-a.x)*i/6,y:a.y+(b.y-a.y)*i/6}]);
        await p.waitForTimeout(100);
        assert.ok(await selection.count()>1||(await selection.first().boundingBox()).width>initial.width);
        assert.equal(await action("Copy selected text").count(),0);
        await fire("touchEnd",[]);
        await action("Highlight selection").waitFor();
        await checkCopy(expected);
      }
      async function checkCopy(expected){
        await action("Copy selected text").tap();
        await p.getByText("Copied",{exact:true}).waitFor();
        assert.equal((await p.evaluate(()=>navigator.clipboard.readText())).replace(/\r/g,""),expected);
        if(await action("Clear selection").count())await action("Clear selection").tap();
        else {
          await action("More selection actions").tap();
          assert.equal(await action("Clear selection").textContent(),"×");
          await action("Clear selection").tap();
        }
        await p.waitForTimeout(160);
      }
      await drag("列","認","列の確認");
      await drag("認","列","列の確認");
      await drag("列","合","列の確認\nPCRを合");
      await drag("合","列","列の確認\nPCRを合");
      await tap("d",true);
      await checkCopy("Word");
      console.log("Touch drag and English word passed",android);
      await tap("列",true);
      async function adjust(side,from,to){
        const handle=p.getByTestId("selection-"+side);
        const rect=await handle.boundingBox(),a=await point(from),b=await point(to);
        const x=rect.x+18,y=rect.y+18;
        await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
        for(let i=1;i<=5;i++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+(b.x-a.x)*i/5,y:y+(b.y-a.y)*i/5}]});
        await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      }
      await adjust("end","列","合");
      await adjust("start","列","配");
      await adjust("start","配","列");
      await action("Highlight selection").waitFor();
      await p.evaluate(()=>navigator.clipboard.writeText(""));
      await action("Copy selected text").tap();
      await p.getByText("Copied",{exact:true}).waitFor();
      assert.equal((await p.evaluate(()=>navigator.clipboard.readText())).replace(/\r/g,""),"列の確認\nPCRを合");
      await action("Highlight selection").tap();
      const mark=p.getByTestId("pdf-highlight").first();
      await mark.waitFor();
      const saved=await p.evaluate(()=>window.readingState.annotations);
      assert.deepEqual(saved.marks,[{page:0,lo:chars.indexOf("列"),hi:chars.indexOf("合")}]);
      // Simulate Paseo restoring the tab. Only character indices should persist.
      await p.addInitScript(state=>{window.restoredTab=state;},{annotations:saved});
      await p.reload();
      // The simulated native client must not acquire a second browser-level pinch.
      if(android)await p.addStyleTag({content:"*:not([data-testid^='selection-']) {touch-action:pan-x pan-y !important}"});
      await mark.waitFor();
      await action("Enter full screen").tap();
      await action("Exit full screen").waitFor();
      await p.waitForTimeout(300);
      await mark.waitFor();
      await tap("確");
      await action("Remove highlight").tap();
      await mark.waitFor({state:"detached"});
      assert.equal(await p.evaluate(()=>window.readingState.annotations.marks.length),0);
      const touch=(type,touchPoints)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints});
      async function resize(from,to){
        const box=await target.boundingBox();
        const x=box.x+box.width/2,y=box.y+box.height*.32;
        const pair=d=>[{x:x-d,y,id:1},{x:x+d,y,id:2}];
        await touch("touchStart",pair(from));
        for(let i=1;i<=6;i++)await touch("touchMove",pair(from+(to-from)*i/6));
        await touch("touchEnd",[]);
        await p.waitForTimeout(350);
        assert.equal(await p.evaluate(()=>window.visualViewport.scale),1,"outer page stayed at 100%");
        return (await target.boundingBox()).width/box.width;
      }
      assert.ok(Math.abs(await resize(70,35)-.5)<.02);
      await drag("列","認","列の確認");
      await tap("d",true);
      await adjust("end","d","t");
      await checkCopy("Word select");
      await tap("d",true);
      await action("More selection actions").tap();
      await action("Select all on page").tap();
      await action("Copy selected text").tap();
      await p.getByText("Copied",{exact:true}).waitFor();
      assert.equal((await p.evaluate(()=>navigator.clipboard.readText())).replace(/\r/g,""),chars.join("").replace(/\r/g,""));
      const area=await target.boundingBox();
      await p.touchscreen.tap(area.x+area.width*.7,area.y+area.height*.75);
      await p.getByTestId("selection-start").waitFor({state:"detached"});
      await tap("d",true);
      await action("Copy selected text").waitFor();
      assert.ok(Math.abs(await resize(35,70)-2)<.02);
      await checkCopy("Word");
      await drag("合","列","列の確認\nPCRを合");
      await tap("d",true);
      await checkCopy("Word");
      console.log("Fullscreen pinch and selection passed",device);
      await mobile.close();
    }
    await writeFile(join(dir,"fixture.pdf"),pdf);
  }
  const pageLabel=(page,n)=>page.getByLabel("PDF page "+n,{exact:true}).first();
  const button=(page,name)=>page.getByRole("button",{name,exact:true});
  const checkPage=async(page,n)=>{
    await pageLabel(page,n).waitFor({state:"visible",timeout:15000});
    const indicator=page.getByLabel("PDF toolbar, page "+n+" of 12",{exact:true});
    await indicator.waitFor({state:"visible",timeout:15000});
  };
  // Check the desktop layout, page entry and menus against an actual PDF.
  {
    const page=await browser.newPage({viewport:{width:1280,height:880}});
    page.setDefaultTimeout(5000);
    await page.goto(url);
    await page.locator("#host-panel").evaluate(el=>{el.style.width="1200px"});
    await checkPage(page,1);
    const bar=page.getByTestId("pdf-toolbar");
    const field=page.getByLabel("Go to page",{exact:true});
    const prev=button(page,"Previous page"),next=button(page,"Next page");
    const zoom=button(page,"Zoom options"),more=button(page,"More PDF tools");
    const bounds=await bar.boundingBox();
    assert.ok(bounds.height<=40,"desktop toolbar grew");
    const left=await button(page,"Toggle sidebar").boundingBox();
    const right=await more.boundingBox();
    assert.ok(left.x<=bounds.x+10&&right.x+right.width>=bounds.x+bounds.width-10);
    const start=await button(page,"Zoom out").boundingBox(),end=await zoom.boundingBox();
    assert.ok(Math.abs(start.x+end.x+end.width-2*bounds.x-bounds.width)<3,"zoom group moved off center");
    assert.ok(await prev.isDisabled());
    await next.click();
    await checkPage(page,2);
    await prev.click();
    await checkPage(page,1);
    await field.fill("9");
    await field.press("Escape");
    await field.blur();
    assert.equal(await field.inputValue(),"1");
    for(const invalid of ["0","13","1.5","-1",""]){
      await field.fill(invalid);
      await field.press("Enter");
      assert.equal(await field.inputValue(),"1");
    }
    await field.fill("12");
    await field.press("Enter");
    await checkPage(page,12);
    assert.ok(await next.isDisabled());
    await field.fill("4");
    await field.blur();
    await checkPage(page,4);
    const before=await pageLabel(page,4).boundingBox();
    await button(page,"Toggle sidebar").click();
    await page.getByLabel("Thumbnail page 4",{exact:true}).waitFor();
    await button(page,"Toggle sidebar").click();
    await button(page,"Close PDF tool").waitFor({state:"hidden"});
    await zoom.click();
    await button(page,"Fit whole page").waitFor();
    assert.deepEqual(await pageLabel(page,4).boundingBox(),before,"opening zoom shifted the PDF");
    await button(page,"Fit whole page").focus();
    await page.keyboard.press("Escape");
    await button(page,"Fit whole page").waitFor({state:"hidden"});
    await zoom.click();
    await button(page,"150%").click();
    await page.getByText("150%",{exact:true}).waitFor();
    await zoom.click();
    await button(page,"Fit page to width").click();
    await page.getByText("Fit width",{exact:true}).waitFor();
    await more.click();
    await button(page,"Outline").waitFor();
    await page.mouse.click(bounds.x+250,bounds.y+bounds.height+40);
    await button(page,"Outline").waitFor({state:"hidden"});
    await checkPage(page,4);
    await page.close();
    console.log("Compact header, navigation, sidebar and zoom menu passed");
  }
  {
    const page=await browser.newPage({viewport:{width:1024,height:800},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(5000);
    await page.route("**/rpc",async route=>{
      if(route.request().postDataJSON().name!=="pdf.open")return route.continue();
      const data=await (await route.fetch()).json();
      data.pages=Array(3000).fill(data.pages[0]);
      await route.fulfill({json:data});
    });
    await page.goto(url+"?ios=1");
    await pageLabel(page,1).waitFor();
    for(const w of [300,360,440,480,600,640,680,840]){
      await page.locator("#host-panel").evaluate((el,w)=>{el.style.width=w+"px";},w);
      await page.waitForFunction(w=>document.querySelector('[data-testid="pdf-toolbar"]')?.clientWidth===w,w);
      await checkToolbar(page);
      if(w>=440)await page.getByText("/ 3000",{exact:true}).waitFor();
      await button(page,"More PDF tools").tap({trial:true});
    }
    await page.close();
    console.log("Four-digit page total fits at toolbar breakpoints");
  }
  // Switch navigation tabs in place, including a PDF without bookmarks.
  {
    const tab=(page,name,selected)=>page.getByRole("tab",{name,exact:true,selected});
    const page=await browser.newPage({viewport:{width:1100,height:850}});
    page.setDefaultTimeout(5000);
    await page.goto(url);
    await checkPage(page,1);
    const sidebar=button(page,"Toggle sidebar");
    await sidebar.click();
    await tab(page,"Pages",true).waitFor();
    await tab(page,"Outline").click();
    await button(page,"Collapse Chapter").click();
    await tab(page,"Pages").click();
    await page.getByLabel("Thumbnail page 1",{exact:true}).waitFor();
    await tab(page,"Outline").click();
    await button(page,"Expand Chapter").waitFor();
    await button(page,"Close PDF tool").click();
    await sidebar.click();
    await tab(page,"Outline",true).waitFor();
    await button(page,"Expand Chapter").click();
    await page.getByText("Methods",{exact:true}).click();
    await tab(page,"Outline").waitFor({state:"hidden"});
    await checkPage(page,5);
    await page.close();

    const phone=await browser.newPage({viewport:{width:320,height:720},isMobile:true,hasTouch:true});
    phone.setDefaultTimeout(5000);
    await phone.route("**/rpc",route=>route.request().postDataJSON().name==="pdf.outline"
      ?route.fulfill({json:[]}):route.continue());
    const ja=JSON.parse(await readFile("client/locales/ja.json","utf8"));
    await phone.goto(url+"?android=1");
    await checkPage(phone,1);
    await phone.evaluate(()=>window.setPaseoLocale("ja"));
    await button(phone,ja.more).tap();
    await button(phone,ja.contents).tap();
    await phone.getByText(ja.noContents,{exact:true}).waitFor();
    const pages=tab(phone,ja.pages),outline=tab(phone,ja.contents,true),close=button(phone,ja.closeTool);
    const pane=await phone.locator("#host-panel").boundingBox();
    const [a,b,c]=await Promise.all([pages,outline,close].map(el=>el.boundingBox()));
    assert.ok(a.x>=pane.x&&a.x+a.width<=b.x&&b.x+b.width<=c.x&&c.x+c.width<=pane.x+pane.width,
      "navigation tabs and close button must fit the narrow panel without overlap");
    await pages.tap();
    await tab(phone,ja.pages,true).waitFor();
    await phone.getByLabel(ja.thumbnail.replace("{{page}}","1"),{exact:true}).waitFor();
    await close.tap();
    await phone.close();
    console.log("Sidebar tab switching, remembered outline and empty outline recovery passed");
  }
  // Change Paseo's locale in place, without remounting the file panel.
  {
    const page=await browser.newPage({viewport:{width:820,height:880},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(7000);
    await page.goto(url+"?android=1");
    await checkPage(page,1);
    const languages=["en","zh-CN","ko","fr","es","pt-BR","ru","ar","ja"];
    const labels={};
    for(const language of languages){
      labels[language]=JSON.parse(await readFile(`client/locales/${language}.json`,"utf8"));
    }
    const setLocale=locale=>page.evaluate(value=>window.setPaseoLocale(value),locale);
    const opens=stats.open;
    for(const width of [300,316,360,390,420,440,450,480,600,640,680,700,740]){
      await page.locator("#host-panel").evaluate((el,w)=>{el.style.width=w+"px";},width);
      await page.waitForFunction(w=>document.querySelector('[data-testid="pdf-toolbar"]')?.clientWidth===w,width);
      for(const locale of languages){
        await setLocale(locale);
        for(const key of ["enter","zoomIn","find","more"]){
          await button(page,labels[locale][key]).waitFor();
        }
        await checkToolbar(page);
      }
    }
    const ja=labels.ja;
    await button(page,ja.more).tap();
    await button(page,ja.contents).tap();
    await button(page,ja.closeTool).tap();
    await button(page,ja.find).tap();
    const query=page.getByLabel(ja.searchInput,{exact:true});
    await query.fill("Target");
    await button(page,ja.search).tap();
    const pdfPage=(messages,n)=>page.getByLabel(messages.pdfPage.replace("{{page}}",String(n)),{exact:true}).first();
    await pdfPage(ja,3).waitFor();
    await button(page,ja.next).tap();
    await pdfPage(ja,8).waitFor();
    await button(page,ja.enter).tap();
    await button(page,ja.exitFull).tap();
    await pdfPage(ja,8).waitFor();
    await setLocale("it");
    await button(page,labels.en.enter).waitFor();
    await checkPage(page,8);
    assert.equal(await page.getByLabel(labels.en.searchInput,{exact:true}).inputValue(),"Target");
    assert.equal(stats.open,opens,"locale change reopened the PDF");
    // A host using RTL must still pan the PDF in the direction of the thumb.
    await page.evaluate(()=>{document.documentElement.dir="rtl";window.setPaseoLocale("ar")});
    await button(page,labels.ar.clear).tap();
    await button(page,labels.ar.zoomIn).tap();
    await button(page,labels.ar.zoomIn).tap();
    const slider=page.getByLabel(labels.ar.horizontal,{exact:true});
    await slider.waitFor();
    const track=await slider.boundingBox();
    const pan=async(edge,x)=>{
      await slider.tap({position:{x,y:track.height/2}});
      await page.waitForFunction(({name,edge})=>{
        const bar=document.querySelector('[aria-label="'+name+'"]');
        const thumb=bar?.firstElementChild?.firstElementChild;
        return thumb&&Math.abs(thumb.getBoundingClientRect()[edge]-bar.getBoundingClientRect()[edge])<1;
      },{name:labels.ar.horizontal,edge});
      return pdfPage(labels.ar,8).boundingBox();
    };
    const left=await pan("left",6);
    const right=await pan("right",track.width-6);
    assert.ok(right.x<left.x-20,"RTL host moved the PDF in the wrong direction");
    await page.close();
    console.log("All nine toolbar locales, Japanese search/full screen and English fallback passed");
    const failed=await browser.newPage();
    await failed.route("**/rpc",route=>route.fulfill({status:500,body:"PDFium could not load the document (error 4)"}));
    await failed.goto(url);
    await failed.getByText(labels.en.damaged,{exact:true}).waitFor();
    await failed.evaluate(()=>window.setPaseoLocale("ja"));
    await failed.getByText(ja.damaged,{exact:true}).waitFor();
    await failed.close();
  }
  // A landscape phone can lay out the file panel under Android's navigation strip.
  // The default harness caps the panel at 650px, missing the wide toolbar entirely.
  {
    const page=await browser.newPage({viewport:{width:812,height:412},hasTouch:true,isMobile:true,deviceScaleFactor:2});
    page.setDefaultTimeout(6000);
    await page.goto(url+"?android=1");
    await page.addStyleTag({content:"#host-panel{width:100% !important;box-sizing:border-box}"});
    await page.evaluate(()=>{
      const nav=document.createElement("div");
      nav.id="android-navigation";
      Object.assign(nav.style,{position:"fixed",inset:"0 0 0 auto",width:"48px",background:"black",zIndex:"2147483647"});
      document.body.appendChild(nav);
    });
    await checkPage(page,1);
    for(const width of [812,700,540]){
      await page.setViewportSize({width,height:412});
      await page.waitForFunction(w=>document.querySelector('[data-testid="pdf-toolbar"]')?.clientWidth===w-2-48,width);
      await checkToolbar(page);
      const enter=button(page,"Enter full screen");
      await enter.tap({trial:true});
      const box=await enter.boundingBox();
      assert.ok(box&&box.x+box.width<=width-48,"Enter full screen under navigation strip at "+width);
      const zoom=await button(page,"Zoom options").boundingBox();
      const gap=box.x-zoom.x-zoom.width;
      assert.ok(gap>=0&&gap<=12&&Math.abs(box.y+box.height/2-zoom.y-zoom.height/2)<2,"Full screen should follow the zoom menu in landscape");
      const thumb=page.getByTestId("pdf-scroll-thumb");
      await page.waitForFunction(w=>document.querySelector('[data-testid="pdf-scroll-thumb"]')?.getBoundingClientRect().right<=w-48,width);
      await button(page,"More PDF tools").tap();
      await button(page,"Outline").tap();
      const close=button(page,"Close PDF tool");
      await close.tap();
      await checkToolbar(page);
      await enter.tap();
      await pageLabel(page,1).waitFor();
      const exit=button(page,"Exit full screen");
      await exit.waitFor();
      const back=await exit.boundingBox();
      assert.ok(back&&back.x+back.width<=width-48,"Exit under navigation strip at "+width);
      await thumb.waitFor();
      const rail=await thumb.boundingBox();
      assert.ok(rail&&rail.x+rail.width<=width-48,"Full-screen scrollbar under navigation strip");
      await exit.tap();
      await checkPage(page,1);
    }
    await page.evaluate(()=>document.getElementById("android-navigation").remove());
    await page.setViewportSize({width:1024,height:768});
    await page.waitForFunction(()=>document.querySelector('[data-testid="pdf-toolbar"]')?.clientWidth===1022);
    await checkToolbar(page);
    await page.close();
    console.log("Android landscape navigation strip passed");
  }
  if(engine===chromium){
    const page=await browser.newPage({viewport:{width:460,height:750}});
    page.setDefaultTimeout(6000);
    await page.goto(url);
    await checkPage(page,1);
    const field=page.getByLabel("Search PDF text",{exact:true});
    await page.keyboard.press("Control+f");
    await field.waitFor({timeout:1800});
    assert.ok(await field.evaluate(el=>el===document.activeElement));
    await button(page,"Search entire PDF").click();
    await page.evaluate(()=>document.activeElement.blur());
    await page.mouse.move(180,250);
    await page.mouse.wheel(0,160);
    await page.keyboard.press("Control+f");
    await field.waitFor({timeout:1800});
    await button(page,"Search entire PDF").click();
    const intercepted=await page.evaluate(()=>{
      const other=document.createElement("textarea");
      document.body.append(other);
      other.focus();
      const e=new KeyboardEvent("keydown",{key:"f",ctrlKey:true,bubbles:true,cancelable:true});
      other.dispatchEvent(e);
      other.remove();
      return e.defaultPrevented;
    });
    assert.equal(intercepted,false);
    assert.equal(await field.count(),0);
    const panel=page.locator("#host-panel");
    await panel.evaluate(el=>el.style.visibility="hidden");
    await page.keyboard.press("Control+f");
    await panel.evaluate(el=>el.style.visibility="visible");
    assert.equal(await field.count(),0,"hidden PDF must not capture Ctrl+F");
    await page.evaluate(()=>{
      const item=document.createElement("button");
      item.setAttribute("role","treeitem");
      item.setAttribute("aria-selected","true");
      document.body.append(item);
      item.focus();
    });
    await page.keyboard.press("Control+f");
    await field.waitFor();
    await button(page,"Search entire PDF").click();
    await page.getByRole("treeitem").evaluate(el=>el.remove());
    const pageInput=page.getByLabel("Go to page",{exact:true});
    await pageInput.fill("6");
    await pageInput.press("Enter");
    await checkPage(page,6);
    await page.getByLabel("Select PDF text").first().focus();
    await page.keyboard.press("Control+f");
    await field.waitFor();
    assert.ok(await field.evaluate(el=>el===document.activeElement));
    await page.keyboard.type("target");
    await page.keyboard.press("Enter");
    await page.getByText("1 / 2",{exact:true}).waitFor();
    await checkPage(page,3);
    await page.keyboard.press("Enter");
    await checkPage(page,8);
    await button(page,"Enter full screen").click();
    await button(page,"Exit full screen").click();
    await field.waitFor();
    assert.ok(await field.evaluate(el=>el!==document.activeElement),"restoring reader should not reopen keyboard");
    await button(page,"Enter full screen").click();
    await button(page,"Exit full screen").focus();
    await page.keyboard.press("Meta+f");
    await field.waitFor();
    for(const locale of ["fr","ru","ko","ar"]){
      const messages=JSON.parse(await readFile("client/locales/"+locale+".json","utf8"));
      await page.evaluate(language=>{
        document.documentElement.dir=language==="ar"?"rtl":"ltr";
        window.setPaseoLocale(language);
      },locale);
      const close=button(page,messages.clear),exit=button(page,messages.exitFull);
      await close.click({trial:true});
      await exit.click({trial:true});
      const a=await close.boundingBox(),b=await exit.boundingBox();
      assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x,"Exit overlaps Clear in "+locale);
    }
    await page.evaluate(()=>{document.documentElement.dir="ltr";window.setPaseoLocale("en")});
    await field.fill("Document page 12");
    await field.press("Enter");
    await page.getByText("1 / 1",{exact:true}).waitFor();
    await pageLabel(page,12).waitFor();
    await button(page,"Clear search").click();
    await field.waitFor({state:"detached"});
    await page.close();
    console.log("Find shortcuts and whole-document navigation passed");
  }
  if(engine===chromium){
    const page=await browser.newPage({viewport:{width:1200,height:900}});
    page.setDefaultTimeout(6000);
    await page.goto(url);
    await checkPage(page,1);
    const layer=page.getByLabel("Select PDF text").first();
    const show=label=>page.getByText(label,{exact:true}).waitFor();
    async function roll(deltaY){
      const {x,y}=await layer.boundingBox();
      await page.mouse.move(x+100,y+100);
      await page.keyboard.down("Control");
      await page.mouse.wheel(0,deltaY);
      await page.keyboard.up("Control");
    }
    await layer.waitFor();
    await roll(-120);await show("110%");
    await roll(120);await show("Fit width");
    const send=(locator,ctrlKey,deltaY)=>locator.evaluate((el,[ctrlKey,deltaY])=>
      el.dispatchEvent(new WheelEvent("wheel",{ctrlKey,deltaY,bubbles:true,cancelable:true})),[ctrlKey,deltaY]);
    assert.equal(await send(layer,true,100),false);
    assert.equal(await send(layer,false,-100),true);
    assert.equal(await send(button(page,"Zoom in"),true,-100),true);
    await show("90%");
    for(let i=0;i<6;i++)await send(layer,true,100);
    await show("50%");
    assert.ok(await button(page,"Zoom out").isDisabled());
    await button(page,"Zoom in").click();await show("75%");
    await button(page,"Zoom out").click();await show("50%");
    await button(page,"Zoom options").click();
    await button(page,"Fit page to width").click();await show("Fit width");
    await button(page,"Enter full screen").click();
    await button(page,"Exit full screen").waitFor();
    await layer.waitFor();
    const fitWidth=(await layer.boundingBox()).width;
    await roll(-120);await page.waitForTimeout(200);
    await layer.evaluate(el=>{
      for(let i=0;i<18;i++)el.dispatchEvent(new WheelEvent("wheel",{ctrlKey:true,deltaY:-100,bubbles:true,cancelable:true}));
    });
    await page.waitForFunction(w=>Math.abs(document.querySelector('[aria-label="Select PDF text"]').getBoundingClientRect().width-2*w)<2,fitWidth);
    await roll(120);await page.waitForTimeout(250);
    await button(page,"Exit full screen").click();
    await button(page,"Enter full screen").waitFor();
    await show("190%");
    await layer.waitFor();
    await roll(120);await show("180%");
    const before=await layer.boundingBox();
    await page.mouse.wheel(0,140);
    await page.waitForFunction(y=>document.querySelector('[aria-label="Select PDF text"]').getBoundingClientRect().y<y,before.y);
    await show("180%");
    await page.close();
    console.log("Ctrl+wheel passed: normal, full screen, limits, toolbar, plain scroll");
  }
  if(engine===chromium)for(const android of [false,true]){
    const viewport=android?{width:820,height:1180}:{width:390,height:844};
    const ctx=await browser.newContext({viewport,hasTouch:true,isMobile:true});
    const page=await ctx.newPage();
    page.on("pageerror",err=>console.error(err.message));
    page.setDefaultTimeout(5000);
    await page.goto(url+(android?"?android=1":""));
    // Native Android has no outer browser page zoom. Keep one-finger browser
    // scrolling in the shim, and test actual web default prevention separately.
    if(android)await page.addStyleTag({content:"*:not([data-testid^='selection-']) {touch-action:pan-x pan-y !important}"});
    await checkPage(page,1);
    const cdp=await ctx.newCDPSession(page);
    const image=pageLabel(page,1);
    const fire=(type,touchPoints)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints});
    for(const full of [false,true]){
      if(full)await button(page,"Enter full screen").click();
      await image.waitFor();
      await page.waitForTimeout(250);
      const start=await image.boundingBox();
      const x=Math.round(start.x+start.width*.36),y=Math.round(start.y+start.height*.21);
      const pair=d=>[{x:x-d,y,id:1},{x:x+d,y,id:2}];
      async function pinch(a,b){
        await fire("touchStart",pair(a));
        for(let i=1;i<=5;i++)await fire("touchMove",pair(a+(b-a)*i/5));
        await fire("touchEnd",[]);
        await page.waitForTimeout(350);
      }
      await pinch(40,60);
      const grown=await image.boundingBox();
      console.log("Pinch",android,full,start,grown);
      assert.ok(Math.abs(grown.width/start.width-1.5)<.02);
      assert.ok(Math.abs(grown.x+(x-start.x)*1.5-x)<4,"horizontal anchor");
      assert.ok(Math.abs(grown.y+(y-start.y)*1.5-y)<4,"vertical anchor");
      await pinch(60,40);
      const back=await image.boundingBox();
      assert.ok(Math.abs(back.width-start.width)<2);
      assert.ok(Math.abs(back.y-start.y)<4);
      await pinch(60,20);
      assert.ok(Math.abs((await image.boundingBox()).width/start.width-.5)<.02);
      await pinch(30,60);
      assert.ok(Math.abs((await image.boundingBox()).width-start.width)<2,"rezoom from 50%");
      if(full){
        await fire("touchStart",pair(70));
        for(const d of [55,40,25,20,25,30,35,40])await fire("touchMove",pair(d));
        await fire("touchEnd",[]);
        await page.waitForTimeout(350);
        assert.ok(Math.abs((await image.boundingBox()).width-start.width)<3,"reverse at minimum without lifting fingers");
        // Stagger the contacts, keep one finger stationary, and add a third.
        const fixed={x:x-36,y,id:1};
        const moving=d=>[fixed,{x:fixed.x+d,y,id:2}];
        await fire("touchStart",[fixed]);
        await page.waitForTimeout(85);
        await fire("touchStart",moving(72));
        for(const d of [64,56,48,40,36])await fire("touchMove",moving(d));
        await fire("touchStart",[...moving(36),{x:x+50,y:y+40,id:3}]);
        await fire("touchEnd",[]);
        await page.waitForTimeout(350);
        assert.ok(Math.abs((await image.boundingBox()).width/start.width-.5)<.03,"third contact preserves pinch");
        await page.touchscreen.tap(x,y);await page.touchscreen.tap(x,y);
        await page.waitForTimeout(350);
        assert.ok(Math.abs((await image.boundingBox()).width-start.width)<3,"double tap restores width");
        {
          // Hold one finger down between pinch sequences.
          const gesture=async(a,b)=>image.evaluate((node,{a,b,x,y})=>{
            function emit(type,d,one=false){
              const points=[x-50,x-50+d].slice(0,one?1:2).map((clientX,identifier)=>
                new Touch({identifier,target:node,clientX,clientY:y,pageX:clientX,pageY:y}));
              node.dispatchEvent(new TouchEvent(type,{touches:points,targetTouches:points,changedTouches:points,bubbles:true,cancelable:true}));
            }
            emit("touchstart",a);emit("touchmove",b);emit("touchend",b,true);
          },{a,b,x,y});
          await gesture(100,50);
          await page.waitForTimeout(300);
          assert.ok(Math.abs((await image.boundingBox()).width/start.width-.5)<.02);
          await gesture(50,100);
          await page.waitForTimeout(300);
          assert.ok(Math.abs((await image.boundingBox()).width-start.width)<3,"regrip with one finger down");
        }
        await pinch(60,25);
        const half=await image.boundingBox();
        const left=half.x-18;
        await fire("touchStart",[{x:left,y,id:1},{x:left+48,y,id:2}]);
        for(let i=1;i<=6;i++)await fire("touchMove",[{x:left-i*4,y,id:1},{x:left+48+i*4,y,id:2}]);
        await fire("touchEnd",[]);
        await page.waitForTimeout(350);
        assert.ok(Math.abs((await image.boundingBox()).width-start.width)<2,"rezoom with a finger in margin");
      }
      await fire("touchStart",pair(40));
      await fire("touchMove",pair(65));
      await fire("touchCancel",[]);
      await page.waitForTimeout(160);
      assert.ok(Math.abs((await image.boundingBox()).width-start.width)<2,"cancelled gesture");
      assert.equal(await page.evaluate(()=>window.visualViewport.scale),1);
    }
    const before=await image.boundingBox();
    const x=Math.round(before.x+before.width/2),y=Math.round(before.y+260);
    await fire("touchStart",[{x,y}]);
    for(let i=1;i<=6;i++)await fire("touchMove",[{x,y:y-i*15}]);
    await fire("touchEnd",[]);
    await page.waitForTimeout(200);
    assert.ok((await image.boundingBox()).y<before.y-10,"single finger scroll");
    await ctx.close();
  }
  if(engine===chromium)for(const fault of [false,true]){
    const page=await browser.newPage({viewport:{width:1024,height:706},deviceScaleFactor:2,hasTouch:true,isMobile:true});
    page.setDefaultTimeout(6500);
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.goto(url+"?ios=1"+(fault?"&failDetail=1":""));
    await checkPage(page,1);
    const plus=button(page,"Zoom in"),minus=button(page,"Zoom out");
    for(let i=0;i<4;i++)await plus.click();
    await page.getByText("200%",{exact:true}).waitFor();
    if(fault)await page.waitForFunction(()=>window.detailFault);
    else await page.getByTestId("pdf-detail").first().waitFor();
    for(let i=0;i<3;i++){
      await page.mouse.move(220,320);
      await page.mouse.wheel(0,330);await page.waitForTimeout(190);
      await minus.click();await page.waitForTimeout(180);
      await plus.click();
      await page.mouse.move(220,320);
      await page.mouse.wheel(0,-330);await page.waitForTimeout(240);
    }
    await pageLabel(page,1).waitFor();
    await button(page,"Zoom options").click();
    await button(page,"Fit page to width").click();
    await checkPage(page,1);
    await page.getByLabel("Select PDF text").first().waitFor();
    assert.deepEqual(errors,[]);
    console.log("Tablet zoom and scroll passed, injected render fault:",fault);
    await page.close();
  }
  if(engine===chromium){
    // React Query drops unused tile results after 2.5s. The visible four
    // images still exist in the reader when scrolling exposes the next pair.
    const page=await browser.newPage({viewport:{width:1200,height:900},deviceScaleFactor:3});
    const requests=[],selection=[];
    page.on("request",req=>{
      if(!req.url().endsWith("/rpc"))return;
      const {name,input:p}=req.postDataJSON();
      if(name==="pdf.tile")requests.push([p.page,p.row,p.col]);
      if(name==="pdf.selection")selection.push(p.page);
    });
    const waitTiles=count=>page.waitForFunction(n=>{
      const images=document.querySelectorAll('[data-testid="pdf-detail"] img');
      return images.length===n&&Array.from(images).every(img=>img.naturalWidth>0);
    },count,{timeout:8000});
    await page.goto(url);
    await checkPage(page,1);
    await page.getByLabel("Select PDF text").first().waitFor();
    await page.waitForTimeout(800);
    assert.deepEqual(selection,[0],"offscreen preview should not fetch glyphs");
    for(let i=0;i<4;i++)await button(page,"Zoom in").click();
    await page.getByText("200%",{exact:true}).waitFor();
    await waitTiles(4);
    await page.waitForTimeout(3100);
    requests.length=0;
    await page.mouse.move(200,300);
    await page.mouse.wheel(0,210);
    await waitTiles(6);
    await page.waitForTimeout(250);
    assert.deepEqual(requests.sort(),[[0,2,0],[0,2,1]],"only request newly visible tiles");
    console.log("Scroll after cache expiry passed",requests);
    // The next two tiles are independent. A failed first request must
    // leave the preview underneath and still allow the second to render.
    let rejected=false;
    await page.route("**/rpc",route=>{
      const {name,input}=route.request().postDataJSON();
      if(name==="pdf.tile"&&input.row===3&&!rejected){
        rejected=true;
        return route.fulfill({status:503,body:"Test: unavailable tile"});
      }
      return route.continue();
    });
    requests.length=0;
    await page.mouse.wheel(0,340);
    await waitTiles(5);
    assert.ok(rejected);
    assert.deepEqual(requests.sort(),[[0,3,0],[0,3,1]]);
    await pageLabel(page,1).waitFor();
    console.log("Independent tile failure recovery passed");
    await page.close();
  }
  for(const persistent of [false,true]){
    const page=await browser.newPage({viewport:{width:1200,height:900}});
    page.setDefaultTimeout(6000);
    await page.addInitScript(()=>{window.restoredTab={page:2,selected:2,zoom:1.5};});
    let opens=0,fail=persistent;
    const revisions=new Set();
    await page.route("**/rpc",async route=>{
      const {name,input}=route.request().postDataJSON();
      if(name==="pdf.open")opens++;
      if(name==="pdf.page"){
        if(fail)return route.fulfill({status:500,body:"Request failed: PDF changed; reload it. requestType=plugin.rpc.invoke.request code=handler_error"});
        // Simulate an external save missed by the file watcher.
        if(!persistent&&!revisions.size){
          revisions.add(input.revision);
          await writeFile(join(dir,"fixture.pdf"),pdf+"\n% updated\n");
        }
        revisions.add(input.revision);
      }
      return route.continue();
    });
    await page.goto(url);
    if(persistent){
      await page.getByText("This PDF has changed. Reload the latest version.",{exact:true}).first().waitFor();
      await page.waitForTimeout(900);
      assert.equal(opens,2);
      fail=false;
      await page.getByText("Reload PDF",{exact:true}).first().click();
    }
    await checkPage(page,3);
    await page.getByText("150%",{exact:true}).waitFor();
    await page.waitForTimeout(400);
    assert.equal(opens,persistent?3:2);
    if(!persistent)assert.equal(revisions.size,2);
    console.log("PDF revision recovery passed",{persistent,opens});
    await page.close();
  }
  if(engine===chromium){
    const page=await browser.newPage({viewport:{width:1200,height:900}});
    page.setDefaultTimeout(5000);
    await page.addInitScript(()=>{
      window.printJobs=[];
      // Keep Chrome's PDF viewer and its actual source. Intercept only the print dialog.
      document.addEventListener("load",event=>{
        const el=event.target;
        if(el instanceof HTMLIFrameElement&&el.title==="PDF print preview"){
          el.contentWindow.print=()=>window.printJobs.push(el.src);
        }
      },true);
    });
    await page.goto(url);
    await checkPage(page,1);
    const print=button(page,"Print PDF");
    const direct=button(page,"Download PDF");
    await page.route("**/original.pdf",r=>r.abort(),{times:1});
    await direct.click();
    await button(page,"Dismiss download error").waitFor();
    let release;
    const delay=new Promise(resolve=>{release=resolve;});
    await page.route("**/original.pdf",async r=>{await delay;await r.continue();},{times:1});
    const firstDownload=page.waitForEvent("download");
    await button(page,"Retry download").click();
    assert.ok(await direct.isDisabled());
    assert.ok(await button(page,"Enter full screen").isDisabled());
    release();
    const original=await firstDownload;
    assert.ok(await button(page,"Enter full screen").isEnabled());
    assert.equal(original.suggestedFilename(),"図 1.pdf");
    assert.deepEqual(await readFile(await original.path()),await readFile(join(dir,"fixture.pdf")));
    assert.equal(await page.evaluate(()=>window.printJobs.length),0);
    await original.delete();
    await page.setViewportSize({width:390,height:844});
    await direct.waitFor({state:"hidden"});
    await checkToolbar(page);
    await button(page,"More PDF tools").click();
    const narrowDownload=page.waitForEvent("download");
    await direct.click();
    const narrow=await narrowDownload;
    assert.deepEqual(await readFile(await narrow.path()),await readFile(join(dir,"fixture.pdf")));
    await narrow.delete();
    await direct.waitFor({state:"hidden"});
    await page.setViewportSize({width:515,height:844});
    await direct.waitFor();
    await checkToolbar(page);
    await page.setViewportSize({width:1200,height:900});
    await checkPage(page,1);
    console.log("Original PDF download, narrow menu, filename and retry passed");
    await page.route("**/original.pdf",r=>r.abort(),{times:1});
    await button(page,"More PDF tools").click();
    await print.click();
    await button(page,"Dismiss").click();
    // At 650px Print closes its menu on use. Widen the panel for the
    // direct button and its focus-scoped keyboard shortcut.
    await page.locator("#host-panel").evaluate(el=>{el.style.width="900px";});
    await print.waitFor();
    await checkToolbar(page);
    await print.click();
    await page.waitForFunction(()=>window.printJobs.length===1);
    const bytes=await page.evaluate(async()=>Array.from(new Uint8Array(await (await fetch(window.printJobs[0])).arrayBuffer())));
    assert.deepEqual(Buffer.from(bytes),await readFile(join(dir,"fixture.pdf")));
    // A direct download must not invalidate the print preview or its Save PDF link.
    const concurrent=page.waitForEvent("download");
    await direct.click();
    const whilePrinting=await concurrent;
    assert.deepEqual(await readFile(await whilePrinting.path()),Buffer.from(bytes));
    await whilePrinting.delete();
    assert.equal(await page.evaluate(()=>window.printJobs.length),1);
    const download=page.waitForEvent("download");
    await button(page,"Save PDF").click();
    const saved=await download;
    assert.deepEqual(await readFile(await saved.path()),await readFile(join(dir,"fixture.pdf")));
    await saved.delete();
    await print.focus();
    await page.keyboard.press("Control+p");
    await page.waitForFunction(()=>window.printJobs.length===2);
    assert.equal(await page.locator("iframe").count(),1);
    await button(page,"Enter full screen").click();
    await button(page,"Exit full screen").waitFor();
    await button(page,"Exit full screen").focus();
    await page.keyboard.press("Meta+p");
    await page.waitForFunction(()=>window.printJobs.length===3);
    await button(page,"Exit full screen").click();
    await page.waitForFunction(()=>!document.querySelector("iframe"));
    console.log("Original PDF print, retry, shortcuts and cleanup passed");
    await page.close();
  }
  if(engine===chromium)for(const os of ["ios","android"]){
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(5000);
    await page.addInitScript(()=>{
      window.shares=[];
      window.localUri="https://example.invalid/file.pdf";
      window.mobileFileUrl=async()=>window.localUri;
      window.nativeShare=async data=>window.shares.push(data);
      window.expo={modules:{ExpoSharing:{shareAsync:async(uri,options)=>window.shares.push({uri,...options})}}};
    });
    await page.goto(url+"?"+os+"=1");
    await checkPage(page,1);
    await checkToolbar(page);
    await button(page,"More PDF tools").tap();
    await button(page,"Download PDF").tap();
    await button(page,"Retry download").waitFor();
    assert.equal(await page.evaluate(()=>window.shares.length),0);
    const uri="file:///cache/paseo-native-attachments/123.pdf";
    await page.evaluate(value=>{
      window.localUri=value;
      window.mobileFileUrl=()=>new Promise(resolve=>{window.finishRead=()=>resolve(value);});
    },uri);
    await button(page,"Retry download").tap();
    await button(page,"More PDF tools").tap();
    assert.ok(await button(page,"Download PDF").isDisabled());
    assert.ok(await button(page,"Enter full screen").isDisabled());
    await page.evaluate(()=>{window.mobileFileUrl=async()=>window.localUri;window.finishRead();});
    await page.waitForFunction(()=>window.shares.length===1);
    assert.deepEqual(await page.evaluate(()=>window.shares[0]),{uri,mimeType:"application/pdf",UTI:"com.adobe.pdf",dialogTitle:"図 1.pdf"});
    await page.evaluate(()=>{delete window.expo;});
    await button(page,"Download PDF").tap();
    if(os==="ios"){
      await page.waitForFunction(()=>window.shares.length===2);
      assert.deepEqual(await page.evaluate(()=>window.shares[1]),{url:uri,title:"図 1.pdf"});
    }else{
      await button(page,"Dismiss download error").tap();
      assert.equal(await page.evaluate(()=>window.shares.length),1);
    }
    await page.close();
    console.log("Mobile PDF share simulation passed",os);
  }
  if(engine===chromium){
    const page=await browser.newPage({viewport:{width:900,height:760}});
    await page.goto(url);
    await checkPage(page,1);
    const rail=page.getByLabel("Vertical document scroll",{exact:true});
    const thumb=page.getByTestId("pdf-scroll-thumb");
    for(const full of [false,true]){
      if(full)await button(page,"Enter full screen").click();
      await rail.waitFor();
      await page.waitForTimeout(450);
      const box=await rail.boundingBox();
      const x=box.x+box.width-6;
      await page.mouse.click(x,box.y+box.height/2);
      await page.waitForTimeout(400);
      const mid=await thumb.boundingBox();
      assert.ok(Math.abs(mid.y+mid.height/2-box.y-box.height/2)<3);
      await page.mouse.wheel(0,650);
      await page.waitForTimeout(400);
      assert.ok((await thumb.boundingBox()).y>mid.y);
      for(const end of [true,false]){
        const t=await thumb.boundingBox();
        await page.mouse.move(x,t.y+t.height/2);
        await page.mouse.down();
        await page.mouse.move(x-65,box.y+(end?box.height-1:1),{steps:8});
        await page.mouse.up();
        await page.waitForFunction(bottom=>{
          const t=document.querySelector('[data-testid="pdf-scroll-thumb"]').getBoundingClientRect();
          const r=document.querySelector('[aria-label="Vertical document scroll"]').getBoundingClientRect();
          return Math.abs(bottom?t.bottom-r.bottom:t.top-r.top)<2;
        },end,{timeout:4000});
        if(!full)await checkPage(page,end?12:1);
        else await pageLabel(page,end?12:1).waitFor();
      }
    }
    await page.close();
    for(const android of [false,true]){
      const p=await browser.newPage({viewport:{width:390,height:750},hasTouch:true});
      await p.goto(url+(android?"?android=1":""));
      await checkPage(p,1);
      const bar=p.getByLabel("Vertical document scroll",{exact:true});
      const knob=p.getByTestId("pdf-scroll-thumb");
      const r=await bar.boundingBox(),x=r.x+r.width-6;
      await p.touchscreen.tap(x,r.y+r.height*.7);
      await p.waitForTimeout(300);
      const t=await knob.boundingBox();
      assert.ok(Math.abs(t.y-r.y)<2);
      const session=await p.context().newCDPSession(p);
      const touch=(type,y)=>session.send("Input.dispatchTouchEvent",{type,touchPoints:y?[{x,y}]:[]});
      await touch("touchStart",t.y+t.height/2);
      await touch("touchMove",r.y+r.height*.6);
      await touch("touchEnd");
      await p.waitForTimeout(500);
      assert.ok((await knob.boundingBox()).y>r.y+r.height*.4,"touch drag android="+android);
      await p.close();
    }
    console.log("Scrollbar passed");
  }
  if(engine===chromium){
    // Move within the first page without crossing a tile or page boundary.
    for(const version of ["baseline","candidate"]){
      const p=await browser.newPage({viewport:{width:1200,height:850}});
      await p.goto(url+"?measureScroll=1"+(version==="baseline"?"&baseline=1":""));
      await checkPage(p,1);
      await p.waitForTimeout(900);
      const before=stats.page;
      const renders=await p.evaluate(async()=>{
        const view=[...document.querySelectorAll("div")].find(el=>el.scrollHeight>el.clientHeight+1500&&
          ["scroll","auto"].includes(getComputedStyle(el).overflowY));
        const start=window.firstPageRenders;
        for(let i=1;i<=20;i++){
          view.scrollTop=i*10;
          await new Promise(r=>setTimeout(r,82));
        }
        await new Promise(r=>setTimeout(r,500));
        if(!start||view.scrollTop!==200)throw Error("Scroll measurement setup failed");
        return window.firstPageRenders-start;
      });
      console.log("Scroll passed",version,"first page image renders",renders,"page requests",stats.page-before);
      if(version==="candidate"){
        assert.ok(renders<=2,"scroll re-rendered the visible page image");
        assert.equal(stats.page,before,"scroll re-requested page images");
        await p.mouse.move(200,300);
        await p.mouse.wheel(0,420);
        await p.getByLabel("Select PDF text",{exact:true}).nth(1).waitFor({timeout:5000});
        assert.equal(await p.getByLabel("Select PDF text",{exact:true}).count(),2);
        console.log("Selection across page boundary passed");
      }
      await p.close();
    }
  }
  if(engine===chromium){
    const p=await browser.newPage({viewport:{width:530,height:850}});
    p.setDefaultTimeout(6000);
    await p.route("**/rpc",route=>{
      if(route.request().postDataJSON().name!=="pdf.outline")return route.continue();
      return route.fulfill({json:[{title:"Chapter",page:0,depth:0},{title:"Topic",page:1,depth:1},
        {title:"Section",page:null,depth:2},{title:"Detail",page:4,depth:3},{title:"Next",page:7,depth:0}]});
    });
    await p.goto(url);
    await checkPage(p,1);
    for(const width of [360,375,390,480,530]){
      await p.evaluate(w=>{document.querySelector("#host-panel").style.width=w+"px";},width);
      await p.waitForTimeout(180);
      await checkToolbar(p);
    }
    for(const target of [10,12]){
      // Wait for the scroll rail to return after closing the thumbnails.
      await p.waitForFunction(()=>{
        const bar=document.querySelector('[aria-label="Vertical document scroll"]');
        return bar&&Math.abs(bar.getBoundingClientRect().bottom-document.querySelector("#host-panel").getBoundingClientRect().bottom)<3;
      });
      const bar=await p.getByLabel("Vertical document scroll").boundingBox();
      const thumb=await p.getByTestId("pdf-scroll-thumb").boundingBox();
      await p.mouse.click(bar.x+bar.width-5,bar.y+(target===12?bar.height-1:thumb.height/2+(bar.height-thumb.height)*0.85));
      await checkPage(p,target);
      await button(p,"More PDF tools").click();
      await button(p,"Page thumbnails").click();
      const image=p.getByLabel("Thumbnail page "+target,{exact:true});
      await image.waitFor();
      await p.waitForTimeout(450);
      const box=await image.boundingBox(),pane=await p.locator("#host-panel").boundingBox();
      const close=await button(p,"Close PDF tool").boundingBox();
      assert.ok(box.y>=close.y+close.height&&box.y+box.height<=pane.y+pane.height,"current thumbnail clipped");
      await button(p,"Close PDF tool").click();
    }
    await button(p,"More PDF tools").click();
    await button(p,"Outline").click();
    for(const title of ["Section","Topic","Chapter"])await button(p,"Collapse "+title).click();
    assert.equal(await p.getByText("Detail",{exact:true}).count(),0);
    await p.getByText("Next",{exact:true}).waitFor();
    for(const title of ["Chapter","Topic","Section"])await button(p,"Expand "+title).click();
    await p.getByText("Detail",{exact:true}).click();
    await checkPage(p,5);
    await p.close();
    console.log("Thumbnails and nested outline passed");
  }
  const checkCompactToggle=async(page,name,container)=>{
    const mode=await button(page,name).boundingBox();
    const more=await button(page,"More PDF tools").boundingBox();
    const pane=await container.boundingBox();
    assert.ok(mode&&more&&pane,"missing compact toolbar control");
    const right=pane.x+pane.width-(more.x+more.width);
    assert.ok(right>=0&&right<=14,"More not right-aligned: "+right);
    const gap=more.x-mode.x-mode.width;
    assert.ok(gap>=0&&gap<=12&&Math.abs(mode.y-more.y)<3,"full screen should be immediately before More");
    assert.ok(mode.width>=34&&mode.width<=40,"unexpected compact toggle width");
    return pane.x+pane.width-(mode.x+mode.width);
  };
  for(const viewport of [{width:1200,height:850},{width:320,height:640},{width:390,height:844},{width:820,height:1180},{width:844,height:390}]){
    const compact=viewport.width<900;
    const ctx=await browser.newContext({viewport,deviceScaleFactor:compact?2:1,hasTouch:compact,isMobile:compact});
    const page=await ctx.newPage();
    const errors=[];page.on("pageerror",e=>errors.push(String(e)));
    const simulatedAndroid=compact;
    await page.goto(url+(simulatedAndroid?"?android=1":""));
    await checkPage(page,1);
    await checkToolbar(page);
    if([320,390,820].includes(viewport.width)){
      const pageInput=page.getByLabel("Go to page",{exact:true});
      await pageInput.fill("2");
      await pageInput.press("Enter");
      await checkPage(page,2);
      await checkToolbar(page);
    }
    if(viewport.width<640)await checkCompactToggle(page,"Enter full screen",page.locator("#host-panel"));
    await button(page,"Search entire PDF").click();
    await page.getByLabel("Search PDF text",{exact:true}).fill("Target");
    await button(page,"Search").click();
    await page.getByText("1 / 2",{exact:true}).waitFor({state:"visible"});
    await checkPage(page,3);
    await button(page,"Next match").click();
    await checkPage(page,8);
    await page.getByText("2 / 2",{exact:true}).waitFor({state:"visible"});
    await button(page,"Zoom in").click();
    await page.getByText("125%",{exact:true}).waitFor();
    await button(page,"Zoom in").click();
    await page.getByText("150%",{exact:true}).waitFor({state:"visible"});
    await page.waitForTimeout(300);
    const openBefore=stats.open,searchBefore=stats.search;
    const compactBefore=viewport.width<640?await checkCompactToggle(page,"Enter full screen",page.locator("#host-panel")):null;
    let t=performance.now();
    await button(page,"Enter full screen").click();
    await button(page,"Exit full screen").waitFor({state:"visible"});
    await pageLabel(page,8).waitFor();
    const enter=performance.now()-t;
    // Mimic a real Android overlay that intercepts all touches in the top
    // 48 CSS pixels. The exit button must remain uncovered and actionable.
    if(simulatedAndroid){
      await page.evaluate(()=>{
        const bar=document.createElement("div");
        bar.id="mock-android-status-bar";
        Object.assign(bar.style,{position:"fixed",top:"0",left:"0",right:"0",height:"48px",zIndex:"2147483647",background:"#15171a",pointerEvents:"auto"});
        document.body.appendChild(bar);
      });
      const exitBounds=await button(page,"Exit full screen").boundingBox();

      assert.ok(exitBounds&&exitBounds.y>=48,"Exit button overlaps simulated system status bar");

    }
    const dialog=page.getByRole("dialog").first();
    for(const name of ["Zoom in","Zoom out","Search entire PDF","Zoom options","More PDF tools","Print PDF","Download PDF"])
      assert.equal(await button(page,name).count(),0);
    assert.equal(await page.getByLabel("Go to page").count(),0);
    const bounds=await dialog.boundingBox();
    assert.ok(bounds&&bounds.width>=viewport.width*.9&&bounds.height>=viewport.height*.9,"modal does not cover viewport "+JSON.stringify(bounds));
    if(viewport.width===390){
      await page.setViewportSize({width:844,height:390});
      await pageLabel(page,8).waitFor();

      // React Native Web can briefly detach/recreate the toolbar during a
      // viewport resize, even while the cached page and match count are visible.
      // Wait for the real control to be stable and receive pointer events
      // without actually clicking it, then retain the status-bar clearance check.
      const landscapeButton=button(page,"Exit full screen");
      await landscapeButton.click({trial:true,timeout:15000});
      const landscapeExit=await landscapeButton.boundingBox();
      assert.ok(landscapeExit&&landscapeExit.y>=48,"Landscape Exit overlaps system bar");
      await page.setViewportSize(viewport);
      await pageLabel(page,8).waitFor();
      console.log("Full screen portrait/landscape resize passed");
    }
    t=performance.now();
    if(compact)await button(page,"Exit full screen").click();
    else await page.keyboard.press("Escape");
    if(simulatedAndroid)await page.evaluate(()=>document.getElementById("mock-android-status-bar")?.remove());
    await button(page,"Enter full screen").waitFor({state:"visible"});
    await checkPage(page,8);
    const exit=performance.now()-t;
    if(compactBefore!==null){
      const restored=await checkCompactToggle(page,"Enter full screen",page.locator("#host-panel"));
      assert.ok(Math.abs(restored-compactBefore)<=1,"normal toggle did not restore position");
    }
    await page.getByText("2 / 2",{exact:true}).waitFor({state:"visible"});
    await page.getByText("150%",{exact:true}).waitFor({state:"visible"});
    assert.equal(stats.open,openBefore,"fullscreen reopens document");
    assert.equal(stats.search,searchBefore,"fullscreen repeats search");
    assert.deepEqual(errors,[]);
    console.log("Fullscreen passed",JSON.stringify({viewport,enterMs:Math.round(enter),exitMs:Math.round(exit),reopens:stats.open-openBefore,researches:stats.search-searchBefore}));
    await ctx.close();
  }
  // Compare normal reading in alternating fresh client contexts, with a warm
  // daemon cache. This measures the browser path, not mobile native hardware.
  const readings={baseline:[],candidate:[]};
  for(let i=0;i<10;i++){
    for(const version of i%2?["candidate","baseline"]:["baseline","candidate"]){
      const ctx=await browser.newContext({viewport:{width:1200,height:850}});
      const page=await ctx.newPage();
      const t=performance.now(),before=stats.page;
      await page.goto(url+(version==="baseline"?"?baseline=1":""),{waitUntil:"domcontentloaded"});
      await checkPage(page,1);
      const ms=performance.now()-t;
      if(i>0)readings[version].push(ms);
      console.log("Normal read",version,Math.round(ms),"ms, page RPCs",stats.page-before);
      await ctx.close();
    }
  }
  const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
  const base=median(readings.baseline),candidate=median(readings.candidate);
  console.log("Normal read medians (ms)",JSON.stringify({base,candidate,ratio:candidate/base,samples:readings}));
  assert.ok(candidate<=base*1.35+100,"normal reading has a material slowdown");
}finally{
  await browser?.close();
  if(server)await new Promise(r=>server.close(r));
  shutdownReader?.();
  await rm(dir,{recursive:true,force:true});
}
