import { useRecovery } from "./recovery";
import {useEffect,useMemo,useRef} from "react";
import {View,Platform,type GestureResponderEvent} from "react-native";
import {useRpc} from "@getpaseo/plugin/client";
import {useSelection,type Mark} from "./highlights";
import {useQuery} from "@tanstack/react-query";
import {selectionRpc} from "../shared/rpc";
import {bindSelection} from "./web";

type Props={source:{workspaceId:string;path:string;revision:string};index:number;width:number;height:number;rotation:number};
export function SelectionLayer({enabled,...props}:Props&{enabled:boolean}){
  const {source,index}=props;
  const fetch=useRpc(selectionRpc);
  const q=useQuery({queryKey:["pdf-reader.selection",source.workspaceId,source.path,source.revision,index],
    queryFn:()=>fetch({...source,page:index}),enabled,staleTime:Infinity,gcTime:15000,retry:false});
  useRecovery(q.error);
  // Keep existing selection and highlights visible while a fling pauses new RPCs.
  return q.data?.glyphs.length?<Overlay {...props} glyphs={q.data.glyphs}/>:null;
}
function Overlay({index:page,width,height,rotation,glyphs}:Props&{glyphs:number[]}){
  const node=useRef<View>(null);
  const {marks,selected,select,copy}=useSelection();
  const range=selected?.page===page?selected:null;
  const pageMarks=useMemo(()=>marks.filter(m=>m.page===page),[marks,page]);
  const latest=useRef({range,copy});
  latest.current={range,copy};
  const chars=useMemo(()=>{
    const result=[];
    for(let i=0;i<glyphs.length;i+=5){
      let l=glyphs[i+1]/100000,t=glyphs[i+2]/100000,r=glyphs[i+3]/100000,b=glyphs[i+4]/100000;
      for(let j=0;j<rotation;j++) [l,t,r,b]=[1-b,l,1-t,r];
      result.push({s:String.fromCodePoint(glyphs[i]),l:l*width,t:t*height,r:r*width,b:b*height});
    }
    return result;
  },[glyphs,width,height,rotation]);
  function nearest(x:number,y:number,start=true){
    let best=start?144:Infinity,index=-1;
    for(let i=0;i<chars.length;i++){
      const c=chars[i];
      if(c.r<=c.l||c.b<=c.t)continue;
      const dx=Math.max(c.l-x,0,x-c.r),dy=Math.max(c.t-y,0,y-c.b);
      const d=dx*dx+dy*dy;
      if(d<best){best=d;index=i;if(!d)break;}
    }
    return index;
  }
  function choose(a:number,b:number,pending=false,dragging=false){
    const lo=Math.min(a,b),hi=Math.max(a,b);
    if(lo<0){select(null);return;}
    const text=dragging?"":chars.slice(lo,hi+1).map(c=>c.s).join("").replace(/\r\n?/g,"\n");
    select({page,lo,hi,text,pending,dragging});
  }
  function marked(i:number){
    return pageMarks.find(m=>i>=m.lo&&i<=m.hi);
  }
  useEffect(()=>bindSelection(node.current,(x,y,start)=>nearest(x*width,y*height,start),
    (a,b,done)=>{
      const hit=done&&a===b?marked(a):undefined;
      if(hit)choose(hit.lo,hit.hi);
      else choose(a,b,false,!done);
    },()=>latest.current.range&&latest.current.copy()),[chars,pageMarks,select,width,height]);

  // Observe touches without taking the scroll or pinch responder. A second finger
  // or movement cancels the timer; the end point can be tapped after scrolling.
  const touch=useRef<{x:number;y:number;timer:ReturnType<typeof setTimeout>;held:boolean}|null>(null);
  function cancel(){
    if(touch.current)clearTimeout(touch.current.timer);
    touch.current=null;
  }
  useEffect(()=>cancel,[chars]);
  function at(x:number,y:number,held:boolean){
    node.current?.measureInWindow((left,top)=>{
      if(!node.current)return;
      const i=nearest(x-left,y-top);
      const current=latest.current.range;
      const hit=marked(i);
      if(i<0)select(null);
      else if(held)choose(i,i,true);
      else if(current?.pending)choose(current.lo,i);
      else if(hit)choose(hit.lo,hit.hi);
      else select(null);
    });
  }
  function start(e:GestureResponderEvent){
    cancel();
    const points=e.nativeEvent.touches;
    if(points.length!==1)return;
    const {pageX:x,pageY:y}=points[0];
    touch.current={x,y,held:false,timer:setTimeout(()=>{
      if(!touch.current)return;
      touch.current.held=true;
      at(x,y,true);
    },420)};
  }
  function move(e:GestureResponderEvent){
    const t=touch.current,points=e.nativeEvent.touches;
    if(t&&(points.length!==1||Math.hypot(points[0].pageX-t.x,points[0].pageY-t.y)>9))cancel();
  }
  function end(e:GestureResponderEvent){
    const t=touch.current;
    cancel();
    if(t&&!t.held&&e.nativeEvent.touches.length===0)at(t.x,t.y,false);
  }
  // Merge adjacent glyphs on each line and redraw from indices after rotation.
  function strips(m:Mark){
    const rows:{l:number;t:number;r:number;b:number}[]=[];
    for(let i=m.lo;i<=m.hi&&i<chars.length;i++){
      const {l,t,r,b}=chars[i];
      if(r<=l||b<=t)continue;
      const prev=rows.at(-1);
      if(prev&&Math.min(prev.b,b)>Math.max(prev.t,t)&&Math.max(l-prev.r,prev.l-r)<12){
        prev.l=Math.min(prev.l,l);prev.t=Math.min(prev.t,t);prev.r=Math.max(prev.r,r);prev.b=Math.max(prev.b,b);
      }else rows.push({l,t,r,b});
    }
    return rows;
  }
  const yellow=useMemo(()=>pageMarks.flatMap(strips),[pageMarks,chars]);
  const surfaceStyle={width,height,...(Platform.OS==="web"?{cursor:"text",userSelect:"none",WebkitTouchCallout:"none"}:{})};
  return <View style={{position:"absolute",top:0,left:0,width,height}}>
    <View ref={node} collapsable={false} tabIndex={-1} accessibilityLabel="Select PDF text"
      onTouchStart={start} onTouchMove={move} onTouchEnd={end} onTouchCancel={cancel}
      style={surfaceStyle as import("react-native").ViewStyle}/>
    {yellow.map((s,i)=><View key={"m"+i} testID="pdf-highlight" pointerEvents="none" style={{position:"absolute",left:s.l,top:s.t,width:s.r-s.l,height:s.b-s.t,backgroundColor:"rgba(255,207,24,0.46)"}}/>)}
    {range&&strips(range).map((s,i)=><View key={i} pointerEvents="none" style={{position:"absolute",left:s.l,top:s.t,width:s.r-s.l,height:s.b-s.t,backgroundColor:"rgba(39,136,255,0.34)"}}/>)}
  </View>;
}
