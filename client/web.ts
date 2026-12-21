import {Platform} from "react-native";

type Pointer={pointerType:string;pointerId:number;button:number;clientX:number;clientY:number;preventDefault():void};
type Key={key:string;ctrlKey:boolean;metaKey:boolean;preventDefault():void;stopPropagation():void};
interface Surface {
  getBoundingClientRect():{left:number;top:number;width:number;height:number};
  parentElement?:{contains(target:unknown):boolean};
  focus(options:{preventScroll:boolean}):void;
  setPointerCapture(id:number):void;
  addEventListener(name:string,fn:(event:any)=>void):void;
  removeEventListener(name:string,fn:(event:any)=>void):void;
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
    if(i>=0){end=i;select(anchor,end,false);}
  }
  function up(e:Pointer){
    if(e.pointerId!==id)return;
    id=-1;
    select(anchor,end,true);
  }
  function key(e:Key){
    if(e.key==="Escape"){clear();return;}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="c"&&anchor>=0){
      e.preventDefault();e.stopPropagation();copy();
    }
  }
  const listeners={pointerdown:down,pointermove:move,pointerup:up,pointercancel:clear,keydown:key,blur:(e:{relatedTarget:unknown})=>{if(!el.parentElement?.contains(e.relatedTarget))clear();}};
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
