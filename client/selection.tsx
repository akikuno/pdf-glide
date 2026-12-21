import {useEffect,useMemo,useRef,useState} from "react";
import {View,Text,Pressable} from "react-native";
import {useRpc} from "@getpaseo/plugin/client";
import {copyText} from "@getpaseo/plugin/client/ui";
import {useQuery} from "@tanstack/react-query";
import {selectionRpc} from "../shared/rpc";
import {bindSelection} from "./web";

type Props={source:{workspaceId:string;path:string;revision:string};index:number;width:number;height:number;rotation:number};
export function SelectionLayer(props:Props){
  const {source,index}=props;
  const fetch=useRpc(selectionRpc);
  const q=useQuery({queryKey:["pdf-reader.selection",source.workspaceId,source.path,source.revision,index],
    queryFn:()=>fetch({...source,page:index}),staleTime:Infinity,gcTime:15000,retry:false});
  return q.data?.glyphs.length?<Overlay {...props} glyphs={q.data.glyphs}/>:null;
}
function Overlay({width,height,rotation,glyphs}:Props&{glyphs:number[]}){
  const node=useRef<View>(null);
  const text=useRef("");
  const [status,setStatus]=useState("Copy");
  const [range,setRange]=useState<{lo:number;hi:number;done:boolean}|null>(null);
  const chars=useMemo(()=>{
    const result=[];
    for(let i=0;i<glyphs.length;i+=5){
      let l=glyphs[i+1]/100000,t=glyphs[i+2]/100000,r=glyphs[i+3]/100000,b=glyphs[i+4]/100000;
      for(let j=0;j<rotation;j++) [l,t,r,b]=[1-b,l,1-t,r];
      result.push({s:String.fromCodePoint(glyphs[i]),l:l*width,t:t*height,r:r*width,b:b*height});
    }
    return result;
  },[glyphs,width,height,rotation]);
  function copy(){
    if(text.current)void copyText(text.current).then(()=>setStatus("Copied"),()=>setStatus("Retry copy"));
  }
  useEffect(()=>{
    setRange(null);
    return bindSelection(node.current,(x,y,start)=>{
      x*=width;y*=height;
      let best=start?100:Infinity,index=-1;
      for(let i=0;i<chars.length;i++){
        const c=chars[i];
        if(c.r<=c.l||c.b<=c.t)continue;
        const dx=Math.max(c.l-x,0,x-c.r),dy=Math.max(c.t-y,0,y-c.b);
        const d=dx*dx+dy*dy;
        if(d<best){best=d;index=i;if(!d)break;}
      }
      return index;
    },(a,b,done)=>{
      const lo=Math.min(a,b),hi=Math.max(a,b);
      text.current=done&&lo>=0?chars.slice(lo,hi+1).map(c=>c.s).join("").replace(/\r\n?/g,"\n"):"";
      setStatus("Copy");
      setRange(lo<0?null:{lo,hi,done});
    },copy);
  },[chars,width,height]);
  // Merge adjacent glyphs into strips, including spaces between words.
  const strips:{l:number;t:number;r:number;b:number}[]=[];
  if(range)for(let i=range.lo;i<=range.hi;i++){
    const {l,t,r,b}=chars[i];
    if(r<=l||b<=t)continue;
    const prev=strips.at(-1);
    if(prev&&Math.min(prev.b,b)>Math.max(prev.t,t)&&Math.max(l-prev.r,prev.l-r)<12){
      prev.l=Math.min(prev.l,l);prev.t=Math.min(prev.t,t);prev.r=Math.max(prev.r,r);prev.b=Math.max(prev.b,b);
    }else strips.push({l,t,r,b});
  }
  const last=strips.at(-1);
  // React Native Web accepts the CSS text cursor, absent from native ViewStyle.
  const surfaceStyle={width,height,cursor:"text",userSelect:"none"} as const;
  return <View style={{position:"absolute",top:0,left:0,width,height}}>
    <View ref={node} tabIndex={-1} accessibilityLabel="Select PDF text" style={surfaceStyle as unknown as import("react-native").ViewStyle}/>
    {strips.map((s,i)=><View key={i} pointerEvents="none" style={{position:"absolute",left:s.l,top:s.t,width:s.r-s.l,height:s.b-s.t,backgroundColor:"rgba(39,136,255,0.34)"}}/>)}
    {range?.done&&last&&<Pressable accessibilityRole="button" accessibilityLabel="Copy selected text" onPress={copy}
      style={{position:"absolute",left:Math.max(0,Math.min(last.r-24,width-106)),top:last.b+44<height?last.b+5:Math.max(0,last.t-42),paddingHorizontal:14,paddingVertical:9,borderRadius:7,backgroundColor:"#1956ab"}}>
      <Text style={{color:"white",fontWeight:"600"}}>{status}</Text>
    </Pressable>}
  </View>;
}
