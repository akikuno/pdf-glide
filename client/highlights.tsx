import {createContext,useCallback,useContext,useState,type ReactNode} from "react";
import {Pressable,Text,View} from "react-native";
import {copyText} from "@getpaseo/plugin/client/ui";

export type Mark={page:number;lo:number;hi:number};
export type Annotations={revision:string;marks:Mark[]};
type Selection=Mark&{text:string;pending:boolean;dragging?:boolean};
const limit=200;
export function readAnnotations(value:unknown):Annotations|undefined{
  const a=value as Partial<Annotations>|undefined;
  if(typeof a?.revision!=="string"||!Array.isArray(a.marks))return;
  return {revision:a.revision,marks:a.marks.slice(0,limit).filter(m=>m&&
    [m.page,m.lo,m.hi].every(i=>Number.isInteger(i)&&i>=0)&&m.lo<=m.hi&&m.hi<30000)
    .map(({page,lo,hi})=>({page,lo,hi}))};
}

type State={marks:Mark[];selected:Selection|null;select:(s:Selection|null)=>void;copy:()=>void};
const Context=createContext<State|null>(null);
export function useSelection(){return useContext(Context)!;}
function Action({label,title,onPress}:{label:string;title:string;onPress:()=>void}){
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={{minHeight:44,minWidth:44,paddingHorizontal:9,alignItems:"center",justifyContent:"center"}}>
    <Text style={{fontSize:14,fontWeight:"600",color:"white"}}>{title}</Text>
  </Pressable>;
}
export function HighlightProvider({children,marks,save}:{children:ReactNode;marks:Mark[];save:(m:Mark[])=>void}){
  const [selected,setSelected]=useState<Selection|null>(null);
  const [feedback,setFeedback]=useState<{selection:Selection;label:string}|null>(null);
  const select=useCallback((s:Selection|null)=>{setSelected(s);setFeedback(null);},[]);
  const match=selected?marks.find(m=>m.page===selected.page&&m.lo===selected.lo&&m.hi===selected.hi):undefined;
  function toggle(){
    if(!selected)return;
    const {page,lo,hi}=selected;
    if(match)save(marks.filter(m=>m!==match));
    else {
      // A glyph belongs to only one marker, so every marker can be tapped and removed.
      const merged={page,lo,hi};
      const keep=marks.filter(m=>{
        if(m.page!==page||m.hi<lo||m.lo>hi)return true;
        merged.lo=Math.min(merged.lo,m.lo);
        merged.hi=Math.max(merged.hi,m.hi);
        return false;
      });
      if(keep.length>=limit){setFeedback({selection:selected,label:"Limit reached"});return;}
      save([...keep,merged]);
    }
    select(null);
  }
  function copy(){
    if(selected?.text)void copyText(selected.text).then(()=>setFeedback({selection:selected,label:"Copied"}),
      ()=>setFeedback({selection:selected,label:"Retry copy"}));
  }
  const label=feedback?.selection===selected?feedback?.label:undefined;
  return <Context.Provider value={{marks,selected,select,copy}}>
    {children}
    {selected&&!selected.dragging&&<View style={{flexDirection:"row",alignItems:"center",justifyContent:"center",flexWrap:"wrap",backgroundColor:"#143963"}}>
      {selected.pending&&<Text style={{fontSize:13,color:"white",paddingHorizontal:6}}>Tap last character</Text>}
      {label==="Limit reached"&&<Text style={{color:"white"}}>200 highlight limit</Text>}
      <Action label="Copy selected text" title={label==="Limit reached"?"Copy":label??"Copy"} onPress={copy}/>
      {!selected.pending&&<Action label={match?"Remove highlight":"Highlight selection"} title={match?"Remove":"Highlight"} onPress={toggle}/>}
      <Action label="Clear selection" title="Close" onPress={()=>select(null)}/>
    </View>}
  </Context.Provider>;
}
