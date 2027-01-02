import {Platform} from "react-native";

type Pointer={pointerType:string;pointerId:number;button:number;clientX:number;clientY:number;preventDefault():void};
type Key={key:string;ctrlKey:boolean;metaKey:boolean;preventDefault():void;stopPropagation():void};
interface Surface {
  getBoundingClientRect():{left:number;top:number;width:number;height:number};
  focus(options:{preventScroll:boolean}):void;
  setPointerCapture(id:number):void;
  addEventListener(name:string,fn:(event:any)=>void):void;
  removeEventListener(name:string,fn:(event:any)=>void):void;
}

export function bindEscape(node:unknown,close:()=>void){
  const el=node as Surface;
  if(Platform.OS!=="web"||!el?.addEventListener)return;
  function key(e:Key){
    if(e.key!=="Escape")return;
    e.preventDefault();e.stopPropagation();close();
  }
  el.addEventListener("keydown",key);
  return ()=>el.removeEventListener("keydown",key);
}

// Only handle keyboard events while this page has focus. Leave touch scrolling alone.
export function bindSelection(node:unknown, nearest:(x:number,y:number,start:boolean)=>number,
  select:(a:number,b:number,done:boolean)=>void, copy:()=>void){
  const el=node as Surface;
  if(Platform.OS!=="web"||!el?.addEventListener)return;
  let id=-1,anchor=-1,end=-1;
  function point(e:Pointer,start=false){
    const r=el.getBoundingClientRect();
    return nearest((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height,start);
  }
  function clear(){id=anchor=end=-1;select(-1,-1,true);}
  function down(e:Pointer){
    if(e.button!==0||e.pointerType==="touch")return;
    clear();
    anchor=point(e,true);
    if(anchor<0)return;
    e.preventDefault();
    el.focus({preventScroll:true});
    el.setPointerCapture(e.pointerId);
    id=e.pointerId;
    end=anchor;
  }
  function move(e:Pointer){
    if(e.pointerId!==id)return;
    const i=point(e);
    if(i>=0&&i!==end){end=i;select(anchor,end,false);}
  }
  function up(e:Pointer){
    if(e.pointerId!==id)return;
    id=-1;
    select(anchor,end,true);
  }
  function key(e:Key){
    if(e.key==="Escape"){if(anchor>=0)e.preventDefault();clear();return;}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="c"&&anchor>=0){
      e.preventDefault();e.stopPropagation();copy();
    }
  }
  const listeners={pointerdown:down,pointermove:move,pointerup:up,pointercancel:(e:Pointer)=>{if(id===e.pointerId)clear();},keydown:key,contextmenu:(e:Pointer)=>e.preventDefault()};
  for(const [name,fn] of Object.entries(listeners))el.addEventListener(name,fn);
  return ()=>{for(const [name,fn] of Object.entries(listeners))el.removeEventListener(name,fn);};
}

// Capture on the fixed rail so crossing a page's text layer cannot steal the drag.
export function bindScrollbar(node:unknown,start:(local:number,y:number)=>void,move:(y:number)=>void,wheel:(delta:number)=>void){
  const el=node as Surface;
  if(Platform.OS!=="web"||!el?.addEventListener)return;
  let id:number|undefined;
  function down(e:Pointer){
    if(id!==undefined||e.button!==0||(e.pointerType==="touch"&&(e as Pointer & {target:unknown}).target===el))return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    id=e.pointerId;
    start(e.clientY-el.getBoundingClientRect().top,e.clientY);
  }
  function drag(e:Pointer){if(e.pointerId===id)move(e.clientY);}
  function end(e:Pointer){if(e.pointerId===id)id=undefined;}
  function scroll(e:WheelInput & {metaKey:boolean;deltaMode:number}){
    if(e.ctrlKey||e.metaKey||!e.deltaY)return;
    e.preventDefault();
    wheel(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?el.getBoundingClientRect().height:1));
  }
  const listeners={pointerdown:down,pointermove:drag,pointerup:end,pointercancel:end,lostpointercapture:end,wheel:scroll};
  for(const [name,fn] of Object.entries(listeners))el.addEventListener(name,fn);
  return ()=>{for(const [name,fn] of Object.entries(listeners))el.removeEventListener(name,fn);};
}

type WheelInput={
  ctrlKey:boolean;deltaY:number;
  preventDefault():void;stopPropagation():void;
};
interface WheelSurface {
  addEventListener(name:"wheel",handler:(event:WheelInput)=>void,options:{passive:false;capture:true}):void;
  removeEventListener(name:"wheel",handler:(event:WheelInput)=>void,capture:boolean):void;
}

// Capture on the reader, before nested scroll views. Never zoom the host at the limits.
export function bindWheelZoom(node:unknown,step:(direction:1|-1)=>void){
  const el=node as WheelSurface;
  if(Platform.OS!=="web"||!el?.addEventListener)return;
  function wheel(e:WheelInput){
    if(!e.ctrlKey||!e.deltaY)return;
    e.preventDefault();
    e.stopPropagation();
    step(e.deltaY<0?1:-1);
  }
  el.addEventListener("wheel",wheel,{passive:false,capture:true});
  return ()=>el.removeEventListener("wheel",wheel,true);
}

type TouchInput={touches:ArrayLike<{clientX:number;clientY:number}>;preventDefault():void};
interface TouchSurface{
  getBoundingClientRect():{left:number;top:number};
  addEventListener(name:string,handler:(event:TouchInput)=>void,options:{capture:true;passive:false}):void;
  removeEventListener(name:string,handler:(event:TouchInput)=>void,capture:boolean):void;
}

export function bindPinch(node:unknown,update:(distance:number,x:number,y:number)=>void,finish:(cancel:boolean)=>void){
  const el=node as TouchSurface;
  if(Platform.OS!=="web"||!el?.addEventListener)return;
  let active=false;
  function end(cancel:boolean){
    if(active)finish(cancel);
    active=false;
  }
  function touch(e:TouchInput){
    if(e.touches.length!==2){if(active)e.preventDefault();end(false);return;}
    e.preventDefault();
    active=true;
    const a=e.touches[0],b=e.touches[1],r=el.getBoundingClientRect();
    update(Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),
      (a.clientX+b.clientX)/2-r.left,(a.clientY+b.clientY)/2-r.top);
  }
  const events={touchstart:touch,touchmove:touch,touchend:()=>end(false),touchcancel:()=>end(true)};
  for(const [name,handler] of Object.entries(events))el.addEventListener(name,handler,{capture:true,passive:false});
  return ()=>{for(const [name,handler] of Object.entries(events))el.removeEventListener(name,handler,true);};
}

interface PrintFrame {
  src:string;
  title:string;
  tabIndex:number;
  style:{cssText:string};
  onload:(()=>void)|null;
  onerror:(()=>void)|null;
  contentWindow:{print():void}|null;
  remove():void;
}
type PrintSurface=Surface & {ownerDocument:{
  defaultView:{navigator:{pdfViewerEnabled?:boolean};URL:typeof URL;Blob:typeof Blob};
  createElement(name:"iframe"):PrintFrame;
  createElement(name:"a"):{href:string;download:string;click():void};
  body:{appendChild(frame:PrintFrame):void};
}};

interface FindSurface extends Surface {
  checkVisibility?:(options:{visibilityProperty:boolean;checkVisibilityCSS:boolean})=>boolean;
  contains(target:unknown):boolean;
  closest(selector:string):unknown;
  ownerDocument:{
    body:unknown;documentElement:unknown;
    addEventListener(name:string,fn:(event:any)=>void,capture:boolean):void;
    removeEventListener(name:string,fn:(event:any)=>void,capture:boolean):void;
    querySelector(selector:string):unknown;
  };
}
const readers=new Set<FindSurface>();
// Opening a PDF or scrolling it with the wheel can leave focus on the
// document. Only infer a target when exactly one visible PDF is available.
export function bindFind(node:unknown,open:()=>void){
  const el=node as FindSurface;
  if(Platform.OS!=="web"||!el?.ownerDocument?.addEventListener)return;
  const doc=el.ownerDocument;
  readers.add(el);
  function visible(reader:FindSurface){
    const rect=reader.getBoundingClientRect();
    return rect.width>0&&rect.height>0&&!reader.closest('[hidden],[inert],[aria-hidden="true"]')&&
      reader.checkVisibility?.({visibilityProperty:true,checkVisibilityCSS:true})!==false;
  }
  function key(e:Key & {target:{matches?:(selector:string)=>boolean};altKey:boolean;shiftKey:boolean;repeat:boolean}){
    if(!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey||e.key.toLowerCase()!=="f")return;
    if(!visible(el))return;
    if(!el.contains(e.target)){
      if(e.target!==doc.body&&e.target!==doc.documentElement&&!e.target.matches?.('[role="tab"][aria-selected="true"],[role="treeitem"][aria-selected="true"]'))return;
      if(!el.closest('[role="dialog"]')&&doc.querySelector('[aria-modal="true"]'))return;
      for(const other of readers)if(other!==el&&other.ownerDocument===doc&&visible(other))return;
    }
    e.preventDefault();e.stopPropagation();
    if(!e.repeat)open();
  }
  doc.addEventListener("keydown",key,true);
  return ()=>{readers.delete(el);doc.removeEventListener("keydown",key,true);};
}

// Keep the shortcut local to the focused reader, including its modal.
export function bindPrint(node:unknown,read:()=>Promise<Uint8Array>,
  status:(state:"idle"|"loading"|"error"|"fallback")=>void,previewTitle:()=>string){
  const el=node as PrintSurface;
  if(Platform.OS!=="web"||!el?.ownerDocument)return;
  const doc=el.ownerDocument,host=doc.defaultView;
  let disposed=false,busy=false;
  let frame:PrintFrame|undefined,url:string|undefined,timer:ReturnType<typeof setTimeout>|undefined;
  function clear(){
    clearTimeout(timer);
    if(frame){
      frame.onload=frame.onerror=null;
      frame.remove();
      frame=undefined;
    }
    if(url)host.URL.revokeObjectURL(url);
    url=undefined;
  }
  function failure(){
    if(url){
      // Prevent a late load from opening a dialog after the timeout.
      if(frame){frame.onload=frame.onerror=null;frame.remove();frame=undefined;}
      fallback();return;
    }
    clear();
    busy=false;
    if(!disposed)status("error");
  }
  function fallback(){
    clearTimeout(timer);
    busy=false;
    status("fallback");
    timer=setTimeout(dismiss,120000);
  }
  function dismiss(){
    clear();
    if(!disposed)status("idle");
  }
  function save(name:string,source=url){
    if(!source||disposed)return;
    const a=doc.createElement("a");
    a.download=name.split(/[\\/]/).pop()||"document.pdf";
    a.href=source;
    a.click();
  }
  function pdfUrl(bytes:Uint8Array){
    if(!String.fromCharCode(...bytes.subarray(0,1024)).includes("%PDF-"))throw Error("Invalid PDF");
    return host.URL.createObjectURL(new host.Blob([bytes],{type:"application/pdf"}));
  }
  let downloading=false;
  async function download(name:string,report:(s:"idle"|"loading"|"error")=>void){
    if(disposed||downloading)return;
    downloading=true;
    report("loading");
    try{
      const bytes=await read();
      if(disposed)return;
      const source=pdfUrl(bytes);
      // Let the browser take ownership even if the reader closes immediately.
      try{save(name,source);}finally{setTimeout(()=>host.URL.revokeObjectURL(source),30000);}
      report("idle");
    }catch{if(!disposed)report("error");}
    finally{downloading=false;}
  }
  async function print(){
    if(busy||disposed)return;
    busy=true;
    clear();
    status("loading");
    try{
      const bytes=await read();
      if(disposed)return;
      url=pdfUrl(bytes);
      if(host.navigator.pdfViewerEnabled===false){fallback();return;}
      const target=frame=doc.createElement("iframe");
      target.title=previewTitle();
      target.tabIndex=-1;
      target.style.cssText="position:fixed;left:-10000px;top:0;width:800px;height:1000px;border:0;pointer-events:none";
      target.onerror=failure;
      target.onload=()=>{
        if(disposed||frame!==target)return;
        target.onload=target.onerror=null;
        clearTimeout(timer);
        try{
          if(!target.contentWindow)throw Error("No print frame");
          target.contentWindow.print();
          // Some viewers return while the print preview is still reading the PDF.
          if(disposed)return;
          fallback();
        }catch{failure();}
      };
      timer=setTimeout(failure,30000);
      target.src=url;
      doc.body.appendChild(target);
    }catch{failure();}
  }
  function key(e:Key & {altKey:boolean;shiftKey:boolean;repeat:boolean}){
    if(!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey||e.key.toLowerCase()!=="p")return;
    e.preventDefault();e.stopPropagation();
    if(!e.repeat)void print();
  }
  el.addEventListener("keydown",key);
  return {print,save,download,dismiss,dispose(){
    disposed=true;
    el.removeEventListener("keydown",key);
    clear();
  }};
}

// React's delegated touch listeners may be passive. Stop native scrolling
// only once the long press has claimed this single-finger gesture.
export function bindTextDrag(node:unknown,active:()=>boolean){
  const el=node as TouchSurface;
  if(Platform.OS!=="web"||!el?.addEventListener)return;
  const move=(event:TouchInput)=>{
    if(event.touches.length===1&&active())event.preventDefault();
  };
  el.addEventListener("touchmove",move,{capture:true,passive:false});
  return ()=>el.removeEventListener("touchmove",move,true);
}

export function webShare(){
  if(Platform.OS!=="web")return;
  const nav=(globalThis as {navigator?:{share?:(data:{text:string})=>Promise<void>}}).navigator;
  if(nav?.share)return (text:string)=>nav.share!({text});
}
