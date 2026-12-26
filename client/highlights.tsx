import {createContext,useCallback,useContext,useMemo,useRef,useState,type ReactNode} from "react";
import {Pressable,Text,View,Share,Platform} from "react-native";
import {webShare} from "./web";
import {copyText} from "@getpaseo/plugin/client/ui";

export type Mark={page:number;lo:number;hi:number};
export type Annotations={revision:string;marks:Mark[]};
type Selection=Mark&{text:string;touch:boolean;dragging?:boolean};
const limit=200;
export function readAnnotations(value:unknown):Annotations|undefined{
  const a=value as Partial<Annotations>|undefined;
  if(typeof a?.revision!=="string"||!Array.isArray(a.marks))return;
  return {revision:a.revision,marks:a.marks.slice(0,limit).filter(m=>m&&
    [m.page,m.lo,m.hi].every(i=>Number.isInteger(i)&&i>=0)&&m.lo<=m.hi&&m.hi<30000)
    .map(({page,lo,hi})=>({page,lo,hi}))};
}

type State={marker:boolean;paint:(s:Selection)=>void;pinching:boolean;toggle:()=>void;match:boolean;label?:string;setSelecting:(active:boolean)=>void;marks:Mark[];selected:Selection|null;select:(s:Selection|null)=>void;copy:()=>void};
const Context=createContext<State|null>(null);
export function useSelection(){return useContext(Context)!;}
function Action({label,title,onPress}:{label:string;title:string;onPress:()=>void}){
  // Mobile browsers can suppress click just after a handle drag. Consume
  // a single stationary touch directly, leaving keyboard and mouse to onPress.
  const tap=useRef<{x:number;y:number}|null>(null);
  const {pinching}=useSelection();
  return <Pressable
    onTouchStart={e=>{
      const t=e.nativeEvent.touches;
      tap.current=Platform.OS==="web"&&t.length===1?{x:t[0].pageX,y:t[0].pageY}:null;
    }}
    onTouchMove={e=>{
      const t=e.nativeEvent.touches,a=tap.current;
      if(a&&(t.length!==1||Math.hypot(t[0].pageX-a.x,t[0].pageY-a.y)>9))tap.current=null;
    }}
    onTouchCancel={()=>{tap.current=null;}}
    onTouchEnd={e=>{
      const a=tap.current;
      tap.current=null;
      if(!a||pinching||e.nativeEvent.touches.length)return;
      e.preventDefault();
      onPress();
    }}
    accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={{minHeight:44,minWidth:44,paddingHorizontal:9,alignItems:"center",justifyContent:"center"}}>
    <Text style={{fontSize:14,fontWeight:"600",color:"white"}}>{title}</Text>
  </Pressable>;
}
export function HighlightProvider({children,marks,save,setSelecting,pinching,marker}:{marker:boolean;pinching:boolean;setSelecting:State["setSelecting"];children:ReactNode;marks:Mark[];save:(m:Mark[])=>void}){
  const [selected,setSelected]=useState<Selection|null>(null);
  const [feedback,setFeedback]=useState<{selection:Selection;label:string}|null>(null);
  const select=useCallback((s:Selection|null)=>{setSelected(s);setFeedback(null);},[]);
  const match=selected?marks.find(m=>m.page===selected.page&&m.lo===selected.lo&&m.hi===selected.hi):undefined;
  const paint=useCallback((selection:Selection)=>{
      const {page,lo,hi}=selection;
      // A glyph belongs to only one marker, so every marker can be tapped and removed.
      const merged={page,lo,hi};
      const keep=marks.filter(m=>{
        if(m.page!==page||m.hi<lo||m.lo>hi)return true;
        merged.lo=Math.min(merged.lo,m.lo);
        merged.hi=Math.max(merged.hi,m.hi);
        return false;
      });
      if(keep.length>=limit){select(selection);setFeedback({selection,label:"Limit reached"});return;}
      save([...keep,merged]);
      select(null);
  },[marks,save,select]);
  const toggle=useCallback(()=>{
    if(!selected)return;
    if(!match)return paint(selected);
    save(marks.filter(m=>m!==match));
    select(null);
  },[selected,match,save,marks,select,paint]);
  const copy=useCallback(()=>{
    if(selected?.text)void copyText(selected.text).then(()=>setFeedback({selection:selected,label:"Copied"}),
      ()=>setFeedback({selection:selected,label:"Retry copy"}));
  },[selected]);
  const label=feedback?.selection===selected?feedback?.label:undefined;
  const value=useMemo(()=>({marker,paint,marks,selected,select,copy,setSelecting,pinching,toggle,match:!!match,label}),
    [marker,paint,marks,selected,select,copy,setSelecting,pinching,toggle,match,label]);
  return <Context.Provider value={value}>
    {children}
    {selected&&!selected.touch&&!selected.dragging&&<View style={{flexDirection:"row",alignItems:"center",justifyContent:"center",flexWrap:"wrap",backgroundColor:"#143963"}}>
      {label==="Limit reached"&&<Text style={{color:"white"}}>200 highlight limit</Text>}
      <Action label="Copy selected text" title={label==="Limit reached"?"Copy":label??"Copy"} onPress={copy}/>
      <Action label={match?"Remove highlight":"Highlight selection"} title={match?"Remove":"Highlight"} onPress={toggle}/>
      <Action label="Clear selection" title="Close" onPress={()=>select(null)}/>
    </View>}
  </Context.Provider>;
}

export function TouchMenu({all,available}:{all:()=>void;available:number}){
  const {selected,select,copy,toggle,match,label}=useSelection();
  const [more,setMore]=useState(false);
  const [failed,setFailed]=useState(false);
  if(!selected)return null;
  const share=Platform.OS==="web"?webShare():Share?.share?
    (text:string)=>Share.share({message:text}):undefined;
  const narrow=available<230;
  return <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-evenly",
    height:44,borderRadius:22,backgroundColor:"#303234",elevation:5}}>
    {more?<>
      <Action label="Select all on page" title="Select all" onPress={()=>{setMore(false);all();}}/>
      {share&&available>=204&&<Action label="Share selection" title={failed?"Retry":"Share"} onPress={()=>{
        void share(selected.text).catch(error=>{if(error?.name!=="AbortError")setFailed(true);});
      }}/>}
      {available<204&&<Action label="Clear selection" title="×" onPress={()=>select(null)}/>}
      <Action label="Back" title="‹" onPress={()=>setMore(false)}/>
    </>:<>
      <Action label="Copy selected text" title={label==="Limit reached"?"Limit":label??"Copy"} onPress={copy}/>
      <Action label={match?"Remove highlight":"Highlight selection"} title={match?"Remove":narrow?"Mark":"Highlight"} onPress={toggle}/>
      <Action label="More selection actions" title="⋯" onPress={()=>setMore(true)}/>
      {available>=204&&<Action label="Clear selection" title="×" onPress={()=>select(null)}/>}
    </>}
  </View>;
}
