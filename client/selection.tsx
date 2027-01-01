import {useT} from "./i18n";
import { useRecovery } from "./recovery";
import {useContext,useEffect,useMemo,useRef} from "react";
import {View,Platform,type GestureResponderEvent} from "react-native";
import {useRpc} from "./rpc";
import {useSelection,TouchMenu,type Mark} from "./highlights";
import {useQuery} from "@tanstack/react-query";
import {selectionRpc} from "../shared/rpc";
import {bindSelection,bindTextDrag} from "./web";
import {PageViewport} from "./viewport";

type Props={source:{workspaceId:string;path:string;revision:string};index:number;width:number;height:number;rotation:number};
type Strip={l:number;t:number;r:number;b:number};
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
  const t=useT();
  const node=useRef<View>(null);
  const {marker,paint,marks,selected,select,copy,setSelecting,pinching}=useSelection();
  const range=selected?.page===page?selected:null;
  const pageMarks=useMemo(()=>marks.filter(m=>m.page===page),[marks,page]);
  const latest=useRef({range,copy,marker,paint});
  latest.current={range,copy,marker,paint};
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
  function choose(a:number,b:number,mobile=false,dragging=false,apply=false){
    const lo=Math.min(a,b),hi=Math.max(a,b);
    if(lo<0){select(null);return;}
    const text=dragging?"":chars.slice(lo,hi+1).map(c=>c.s).join("").replace(/\r\n?/g,"\n");
    const value={page,lo,hi,text,touch:mobile,dragging};
    if(apply&&latest.current.marker&&text.trim())latest.current.paint(value);
    else select(value);
  }
  function marked(i:number){
    return pageMarks.find(m=>i>=m.lo&&i<=m.hi);
  }
  useEffect(()=>bindSelection(node.current,(x,y,start)=>nearest(x*width,y*height,start),
    (a,b,done)=>{
      const hit=done&&a===b?marked(a):undefined;
      if(hit)choose(hit.lo,hit.hi);
      else choose(a,b,false,!done,done&&a!==b);
    },()=>latest.current.range&&latest.current.copy()),[chars,pageMarks,select,width,height]);

  // Use the initial local coordinate plus screen deltas. No asynchronous
  // measurement is needed while the finger moves.
  type Touch={x:number;y:number;left:number;top:number;timer:ReturnType<typeof setTimeout>;
    anchor:number;lo:number;hi:number;end:number};
  const touch=useRef<Touch|null>(null);
  function release(){
    const t=touch.current;
    if(!t)return;
    clearTimeout(t.timer);
    touch.current=null;
    if(t.anchor>=0)setSelecting(false);
    return t;
  }
  function cancel(){
    const t=release();
    if(t&&t.anchor>=0)select(null);
  }
  useEffect(()=>cancel,[chars]);
  useEffect(()=>bindTextDrag(node.current,()=>!!touch.current&&touch.current.anchor>=0),[]);
  function word(i:number){
    const letter=(n:number)=>/^[A-Za-z0-9_]$/.test(chars[n]?.s??"");
    const part=(n:number)=>letter(n)||(/^[\u2019'-]$/.test(chars[n]?.s??"")&&letter(n-1)&&letter(n+1));
    let lo=i,hi=i;
    if(part(i)){
      while(part(lo-1))lo--;
      while(part(hi+1))hi++;
    }
    return {lo,hi};
  }
  function start(e:GestureResponderEvent){
    cancel();
    const points=e.nativeEvent.touches;
    if(points.length!==1)return;
    const {pageX:x,pageY:y,locationX:left,locationY:top}=points[0];
    const timer=setTimeout(()=>{
      const t=touch.current;
      if(!t||t.timer!==timer)return;
      const i=nearest(t.left,t.top);
      if(i<0)return;
      const {lo,hi}=word(i);
      Object.assign(t,{anchor:i,end:i,lo,hi});
      setSelecting(true);
      choose(lo,hi,true,true);
    },300);
    const state=touch.current={x,y,left,top,timer,anchor:-1,end:-1,lo:-1,hi:-1};
    if(!Number.isFinite(left)||!Number.isFinite(top)){
      node.current?.measureInWindow((l,t)=>{
        if(touch.current===state){state.left=x-l;state.top=y-t;}
      });
    }
  }
  function move(e:GestureResponderEvent){
    const t=touch.current,points=e.nativeEvent.touches;
    if(!t)return;
    if(points.length!==1){cancel();return;}
    const dx=points[0].pageX-t.x,dy=points[0].pageY-t.y;
    if(t.anchor<0){
      if(Math.hypot(dx,dy)>9)cancel();
      return;
    }
    const i=nearest(t.left+dx,t.top+dy,false);
    if(i<0||i===t.end)return;
    t.end=i;
    choose(Math.min(t.lo,i),Math.max(t.hi,i),true,true);
  }
  function end(e:GestureResponderEvent){
    if(e.nativeEvent.touches.length){cancel();return;}
    const t=release();
    if(!t)return;
    if(t.anchor>=0){
      choose(Math.min(t.lo,t.end),Math.max(t.hi,t.end),true,false,true);
      return;
    }
    // A quick tap can finish before the initial web measurement returns.
    node.current?.measureInWindow((left,top)=>{
      if(!node.current||touch.current)return;
      const i=nearest(t.x-left,t.y-top);
      const hit=marked(i);
      if(hit)choose(hit.lo,hit.hi,true);
      else select(null);
    });
  }
  // Merge adjacent glyphs on each line and redraw from indices after rotation.
  function strips(m:Mark){
    const rows:Strip[]=[];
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
  const adjustment=useRef<{fixed:number;moving:number;x:number;y:number;dx:number;dy:number;original:typeof range}|null>(null);
  function finishHandle(cancelled:boolean){
    const t=adjustment.current;
    if(!t)return;
    adjustment.current=null;
    setSelecting(false);
    if(cancelled)select(t.original);
    else choose(t.fixed,t.moving,true);
  }
  useEffect(()=>()=>finishHandle(true),[chars]);
  // A second finger on a margin can miss the original text surface.
  useEffect(()=>{
    if(pinching){cancel();finishHandle(true);}
  },[pinching]);
  function handle(first:boolean){
    if(!range?.touch)return null;
    const index=first?range.lo:range.hi,c=chars[index];
    if(!c)return null;
    const edge=first?c.l:c.r;
    const left=Math.max(0,Math.min(width-36,edge+(first?-31:-5)));
    const top=Math.max(0,Math.min(height-36,c.b-2));
    function begin(e:GestureResponderEvent){
      const points=e.nativeEvent.touches;
      if(points.length!==1||!range){finishHandle(true);return;}
      const p=points[0];
      // Preserve the finger-to-text offset, including when the handle is
      // clamped against the page edge. Keep the opposite character fixed.
      adjustment.current={fixed:first?range.hi:range.lo,moving:index,x:p.pageX,y:p.pageY,
        dx:(c.l+c.r)/2,dy:(c.t+c.b)/2,original:range};
      setSelecting(true);
      choose(range.lo,range.hi,true,true);
    }
    function adjust(e:GestureResponderEvent){
      const t=adjustment.current,points=e.nativeEvent.touches;
      if(!t)return;
      if(points.length!==1){finishHandle(true);return;}
      const i=nearest(t.dx+points[0].pageX-t.x,t.dy+points[0].pageY-t.y,false);
      if(i<0||i===t.moving)return;
      t.moving=i;
      choose(t.fixed,i,true,true);
    }
    return <View key={first?"start":"end"} testID={first?"selection-start":"selection-end"}
      accessibilityLabel={t(first?"mark.start":"mark.end")}
      onStartShouldSetResponder={e=>e.nativeEvent.touches.length===1}
      onResponderTerminationRequest={e=>e.nativeEvent.touches.length!==1}
      onResponderTerminate={()=>finishHandle(true)}
      onTouchStart={begin} onTouchMove={adjust} onTouchEnd={()=>finishHandle(false)} onTouchCancel={()=>finishHandle(true)}
      style={{position:"absolute",left,top,width:36,height:36,...(Platform.OS==="web"?{touchAction:"none" as const}:{})}}>
      <View pointerEvents="none" style={{position:"absolute",left:edge-left-1,top:c.t-top,width:2,height:Math.max(2,c.b-c.t),backgroundColor:"#087e80"}}/>
      <View pointerEvents="none" style={{position:"absolute",top:Math.min(16,c.b-top),left:Math.min(16,Math.max(0,edge-left-(first?20:0))),
        width:20,height:20,borderRadius:10,borderTopRightRadius:first?0:10,borderTopLeftRadius:first?10:0,backgroundColor:"#087e80"}}/>
    </View>;
  }
  const rows=useMemo(()=>range?strips(range):[],[range,chars]);
  const surfaceStyle={width,height,...(Platform.OS==="web"?{touchAction:"pan-x pan-y",cursor:marker?"crosshair":"text",userSelect:"none",WebkitTouchCallout:"none"}:{})};
  return <View style={{position:"absolute",top:0,left:0,width,height}}>
    <View ref={node} collapsable={false} tabIndex={-1} accessibilityLabel={t("mark.select")}
      onTouchStart={start} onTouchMove={move} onTouchEnd={end} onTouchCancel={cancel}
      style={surfaceStyle as import("react-native").ViewStyle}/>
    {yellow.map((s,i)=><View key={"m"+i} testID="pdf-highlight" pointerEvents="none" style={{position:"absolute",left:s.l,top:s.t,width:s.r-s.l,height:s.b-s.t,backgroundColor:"rgba(255,207,24,0.46)"}}/>)}
    {rows.map((s,i)=><View key={i} testID="pdf-selection" pointerEvents="none" style={{position:"absolute",left:s.l,top:s.t,width:s.r-s.l,height:s.b-s.t,backgroundColor:range?.touch?"rgba(26,164,155,0.30)":"rgba(39,136,255,0.34)"}}/>)}
    {handle(true)}{handle(false)}
    {range?.touch&&!range.dragging&&rows.length>0&&<SelectionMenu rows={rows} width={width} height={height}
      pinching={pinching} all={()=>choose(0,chars.length-1,true)}/>}
  </View>;
}

function SelectionMenu({rows,width,height,pinching,all}:{rows:Strip[];width:number;height:number;pinching:boolean;all:()=>void}){
  const {x,y,visibleWidth,visibleHeight}=useContext(PageViewport);
  const l=Math.max(0,x),r=Math.min(width,x+visibleWidth);
  const t=Math.max(0,y),b=Math.min(height,y+visibleHeight);
  if(b-t<44||r<=l)return null;
  let anchor:Strip|undefined,above=Infinity,below=-Infinity;
  for(const row of rows){
    if(row.b<=t||row.t>=b||row.r<=l||row.l>=r)continue;
    anchor??=row;
    above=Math.min(above,row.t-52);
    below=Math.max(below,row.b+32);
  }
  if(!anchor)return null;
  const w=Math.min(304,r-l);
  const left=Math.max(l,Math.min(r-w,(anchor.l+anchor.r-w)/2));
  const top=above>=t?above:below+44<=b?below:b-44;
  // Keep the initial touch target mounted throughout the pinch.
  return <View style={{position:"absolute",top,left,width:w,opacity:pinching?0:1}}>
    <TouchMenu available={w} all={all}/>
  </View>;
}
