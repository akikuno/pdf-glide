import {createContext,useCallback,useContext,useMemo,useRef,useState,type ReactNode} from "react";
import {Pressable,Text,View,Share,Platform} from "react-native";
import {webShare} from "./web";
import {useT} from "./i18n";
import {copyText,Icon} from "@getpaseo/plugin/client/ui";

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

type Feedback="limit"|"copied"|"retryCopy";
type State={marker:boolean;paint:(s:Selection)=>void;pinching:boolean;toggle:()=>void;match:boolean;feedback?:Feedback;setSelecting:(active:boolean)=>void;marks:Mark[];selected:Selection|null;select:(s:Selection|null)=>void;copy:()=>void};
const Context=createContext<State|null>(null);
export function useSelection(){return useContext(Context)!;}
function Action({label,title,icon,onPress}:{label:string;title:string;icon?:string;onPress:()=>void}){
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
    style={{minHeight:44,minWidth:44,flexShrink:1,paddingHorizontal:6,alignItems:"center",justifyContent:"center"}}>
    {icon?<Icon name={icon} size={18} color="white"/>:<Text numberOfLines={1} adjustsFontSizeToFit style={{fontSize:14,fontWeight:"600",color:"white"}}>{title}</Text>}
  </Pressable>;
}
export function HighlightProvider({children,marks,save,setSelecting,pinching,marker}:{marker:boolean;pinching:boolean;setSelecting:State["setSelecting"];children:ReactNode;marks:Mark[];save:(m:Mark[])=>void}){
  const t=useT();
  const [selected,setSelected]=useState<Selection|null>(null);
  const [feedback,setFeedback]=useState<{selection:Selection;status:Feedback}|null>(null);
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
      if(keep.length>=limit){select(selection);setFeedback({selection,status:"limit"});return;}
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
    if(selected?.text)void copyText(selected.text).then(()=>setFeedback({selection:selected,status:"copied"}),
      ()=>setFeedback({selection:selected,status:"retryCopy"}));
  },[selected]);
  const status=feedback?.selection===selected?feedback?.status:undefined;
  const value=useMemo(()=>({marker,paint,marks,selected,select,copy,setSelecting,pinching,toggle,match:!!match,feedback:status}),
    [marker,paint,marks,selected,select,copy,setSelecting,pinching,toggle,match,status]);
  return <Context.Provider value={value}>
    {children}
    {selected&&!selected.touch&&!selected.dragging&&<View style={{flexDirection:"row",alignItems:"center",justifyContent:"center",flexWrap:"wrap",backgroundColor:"#143963"}}>
      {status==="limit"&&<Text style={{color:"white"}}>{t("mark.limit",{limit})}</Text>}
      <Action label={t("mark.copyTitle")} title={t(status==="copied"?"mark.copied":status==="retryCopy"?"mark.retryCopy":"mark.copy")} onPress={copy}/>
      <Action label={t(match?"mark.removeTitle":"mark.highlightTitle")} title={t(match?"mark.remove":"mark.highlight")} onPress={toggle}/>
      <Action label={t("mark.clear")} title={t("mark.close")} onPress={()=>select(null)}/>
    </View>}
  </Context.Provider>;
}

export function TouchMenu({all,available}:{all:()=>void;available:number}){
  const t=useT();
  const {selected,select,copy,toggle,match,feedback}=useSelection();
  const [more,setMore]=useState(false);
  const [failed,setFailed]=useState(false);
  if(!selected)return null;
  const share=Platform.OS==="web"?webShare():Share?.share?
    (text:string)=>Share.share({message:text}):undefined;
  // Keep touch targets at least 44dp even when translations are long.
  const narrow=available<280;
  return <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-evenly",
    height:44,borderRadius:22,backgroundColor:"#303234",elevation:5}}>
    {more?<>
      <Action label={t("mark.allTitle")} title={t("mark.all")} onPress={()=>{setMore(false);all();}}/>
      {share&&available>=204&&<Action label={t("mark.shareTitle")} title={t(failed?"mark.retry":"mark.share")} icon={narrow?(failed?"RefreshCw":"Share"):undefined} onPress={()=>{
        void share(selected.text).catch(error=>{if(error?.name!=="AbortError")setFailed(true);});
      }}/>}
      {available<204&&<Action label={t("mark.clear")} title="×" onPress={()=>select(null)}/>}
      <Action label={t("mark.back")} title="‹" onPress={()=>setMore(false)}/>
    </>:<>
      <Action label={t("mark.copyTitle")} title={t(feedback==="limit"?"mark.limitShort":feedback==="copied"?"mark.copied":feedback==="retryCopy"?"mark.retryCopy":"mark.copy")} onPress={copy}/>
      <Action label={t(match?"mark.removeTitle":"mark.highlightTitle")} title={t(match?"mark.remove":"mark.highlight")} icon={narrow?(match?"Eraser":"Highlighter"):undefined} onPress={toggle}/>
      <Action label={t("mark.more")} title="⋯" onPress={()=>setMore(true)}/>
      {available>=204&&<Action label={t("mark.clear")} title="×" onPress={()=>select(null)}/>}
    </>}
  </View>;
}
