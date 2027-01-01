import { useT, formatError } from "./i18n";
import { Recovery, pdfChanged, useRecovery } from "./recovery";
import { HighlightProvider, readAnnotations, type Annotations, type Mark } from "./highlights";
import { Detail } from "./detail";
import { MIN_ZOOM, MAX_ZOOM, BUTTON_STEP, clampZoom } from "./zoom";
import { PinchViewport } from "./pinch";
import { sharePdf } from "./mobile-download";
import { bindScrollbar, bindFind, bindPrint, bindWheelZoom } from "./web";
import { SelectionLayer } from "./selection";
import { PageViewport } from "./viewport";
import type { PluginFilePanelProps } from "@getpaseo/plugin/client";
import { useRpc } from "./rpc";
import { FlatList, ScrollView, Icon, copyText } from "@getpaseo/plugin/client/ui";
import { keepPreviousData,useQuery,useQueryClient } from "@tanstack/react-query";
import { memo,useState,useLayoutEffect,useEffect,useMemo,useRef,useCallback } from "react";
import { View,Text,TextInput,Pressable,Image,ActivityIndicator,PixelRatio,Modal,SafeAreaView,Platform,StatusBar,useWindowDimensions, type FlatList as NativeList, type ScrollView as NativeScroll, type NativeSyntheticEvent,type NativeScrollEvent } from "react-native";
import { openRpc,pageRpc,searchRpc,outlineRpc,textRpc,type Hit } from "../shared/rpc";

type Colors = PluginFilePanelProps["theme"]["colors"];
type Dimensions = {width:number;height:number};
type Source = {workspaceId:string;path:string;revision:string};
const LABEL_HEIGHT=24, PAGE_GAP=10;
const EMPTY_HITS:Hit[]=[];
type ReadingPosition={annotations?:Annotations;page:number;selected:number;fraction:number;zoom:number;fit:"width"|"page";rotation:number;x:number};
const positions=new Map<string,ReadingPosition>();
let openSequence = 0;
function readPosition(value:unknown):ReadingPosition {
  const p=value as Partial<ReadingPosition>|null;
  const number=(n:unknown,min:number,max:number,fallback:number)=>typeof n==="number"&&Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback;
  return {annotations:readAnnotations(p?.annotations),page:Math.floor(number(p?.page,0,2999,0)),selected:Math.floor(number(p?.selected??p?.page,0,2999,0)),fraction:number(p?.fraction,0,1,0),zoom:number(p?.zoom,MIN_ZOOM,MAX_ZOOM,1),fit:p?.fit==="page"?"page":"width",rotation:Math.floor(number(p?.rotation,0,3,0)),x:number(p?.x,0,5000,0)};
}
function rotateBox(b:{x:number;y:number;width:number;height:number},r:number){
  if(r===1)return {x:1-b.y-b.height,y:b.x,width:b.height,height:b.width};
  if(r===2)return {x:1-b.x-b.width,y:1-b.y-b.height,width:b.width,height:b.height};
  if(r===3)return {x:b.y,y:1-b.x-b.width,width:b.height,height:b.width};
  return b;
}
function Button({icon,label,accessibilityLabel,onPress,disabled=false,c,primary=false}:{icon?:"Printer"|"Download"|"Search"|"Maximize";label:string;accessibilityLabel?:string;onPress:()=>void;disabled?:boolean;c:Colors;primary?:boolean}){
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel??label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
    style={({pressed})=>({minHeight:40,minWidth:40,paddingHorizontal:10,justifyContent:"center",alignItems:"center",borderWidth:1,borderColor:primary?c.accent:c.border,borderRadius:7,backgroundColor:primary?c.accent:c.surface1,opacity:disabled?0.4:pressed?0.7:1})}>
    {icon?(disabled?<ActivityIndicator size="small" color={c.foreground}/>:<Icon name={icon} size={19} color={primary?c.accentForeground:c.foreground}/>):<Text style={{fontSize:13,fontWeight:"600",color:primary?c.accentForeground:c.foreground}}>{label}</Text>}
  </Pressable>;
}
function Message({text,c,retry,reload}:{text:string;c:Colors;retry?:()=>void;reload?:()=>void}){
  const t=useT();
  return <View style={{flex:1,justifyContent:"center",alignItems:"center",padding:20,gap:12}}>
    <Text selectable style={{color:c.foreground,textAlign:"center"}}>{text}</Text>
    {reload&&<Button primary c={c} label={t("reload")} onPress={reload}/>}
    {retry&&<Button c={c} label={t("retry")} onPress={retry}/>}
  </View>;
}
export type ReaderFile=Pick<PluginFilePanelProps["file"],"path"|"name"|"readBytes"|"url"|"watch">;
type ReaderProps=Pick<PluginFilePanelProps,"workspaceId"|"theme">&{file:ReaderFile;tab?:PluginFilePanelProps["tab"]};
export function PdfReader({file,workspaceId,theme,tab}:ReaderProps){
  const t=useT();
  const [{refresh,preview},setRefresh]=useState(()=>({refresh:++openSequence,preview:false}));
  const id=workspaceId+"\0"+file.path;
  const last=useRef<ReadingPosition>(useMemo(()=>positions.get(id)??readPosition(tab?.state),[id]));
  const tabRef=useRef(tab);tabRef.current=tab;
  const persistTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const remember=useCallback((p:ReadingPosition)=>{
    last.current={...p,annotations:p.annotations??last.current.annotations};
    positions.delete(id);positions.set(id,last.current);
    if(positions.size>80)positions.delete(positions.keys().next().value!);
    clearTimeout(persistTimer.current);
    const persist=()=>{try{tabRef.current?.setState(last.current);}catch{}};
    if(p.annotations)persist();else persistTimer.current=setTimeout(persist,450);
  },[id]);
  useEffect(()=>()=>{clearTimeout(persistTimer.current);},[]);
  const open=useRpc(openRpc);
  const c=theme.colors;
  // Explicit reload remounts even when the file revision is unchanged,
  // allowing failed queries to restart. Watch events keep the old preview.
  const reload=useCallback(()=>setRefresh({refresh:++openSequence,preview:false}),[]);
  const res=useQuery({queryKey:["pdf-reader.open",workspaceId,file.path,refresh],queryFn:()=>open({workspaceId,path:file.path}),retry:false,staleTime:Infinity,gcTime:0,placeholderData:(prev,q)=>preview&&q?.queryKey[1]===workspaceId&&q?.queryKey[2]===file.path?prev:undefined});
  const lastAttempt=useRef<{id:string;revision?:string;at:number} | null>(null);
  const revision=res.data?.revision;
  const recovery=useMemo(()=>({reload,changed(){
    const previous=lastAttempt.current;
    const at=Date.now();
    if(previous?.id===id && (previous.revision===revision || at-previous.at<3000))return;
    lastAttempt.current={id,revision,at};
    reload();
  }}),[id,revision,reload]);
  useEffect(()=>{if(pdfChanged(res.error))recovery.changed();},[res.error,recovery]);
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    const unsubscribe=file.watch(event=>{
      if(event.type!=="changed"&&event.type!=="deleted")return;
      clearTimeout(timer);
      timer=setTimeout(()=>setRefresh({refresh:++openSequence,preview:true}),250);
    });
    return ()=>{clearTimeout(timer);unsubscribe();};
  },[file]);
  return <View style={{flex:1,minHeight:0,backgroundColor:c.surface0}}>
    {res.isPending?<View style={{flex:1,alignItems:"center",justifyContent:"center",gap:8}}><ActivityIndicator color={c.accent}/><Text style={{color:c.foregroundMuted}}>{t("opening")}</Text></View>:
     res.error?<Message c={c} text={formatError(t,res.error)} reload={reload}/>:
     res.data?<Recovery.Provider value={recovery}><ReadyReader file={file} key={workspaceId+"\0"+file.path+"\0"+res.data.revision} c={c} source={{workspaceId,path:file.path,revision:res.data.revision}} pages={res.data.pages} initial={last.current} remember={remember} reload={reload}/></Recovery.Provider>:null}
  </View>;
}

const Page=memo(function Page({index,source,width,height,viewport,visible,boxes,active,c,enabled,rotation,restorePreview}:{index:number;source:Source;width:number;height:number;viewport:number;visible:boolean;boxes:Hit[];active:Hit|undefined;c:Colors;enabled:boolean;rotation:number;restorePreview:boolean}){
  const t=useT();
  const render=useRpc(pageRpc);
  const cache=useQueryClient();
  // Do not scan query-cache entries for ordinary page loads or fast scrolling.
  const reuseRaster=useRef(restorePreview).current;
  const pixels=Math.max(200,Math.min(2200,Math.ceil(width*Math.min(2,PixelRatio.get())/128)*128));
  const q=useQuery({queryKey:["pdf-reader.page",source.workspaceId,source.path,source.revision,index,pixels,rotation],
    queryFn:()=>render({...source,page:index,width:pixels,rotation}),staleTime:Infinity,gcTime:15000,retry:false,enabled,placeholderData:(prev,query)=>{
      if(prev&&query?.queryKey.at(-1)===rotation)return prev;
      if(!reuseRaster)return undefined;
      // Reuse a cached raster immediately when the list moves into/out of a modal.
      // A new raster at the normal target resolution still replaces this preview.
      const candidates=cache.getQueriesData<{data:string;width:number;height:number;mimeType:"image/png"|"image/jpeg"}>({queryKey:["pdf-reader.page",source.workspaceId,source.path,source.revision,index]});
      let best:typeof prev;
      for(const [key,image] of candidates)if(key.at(-1)===rotation&&image&&(!best||image.width>best.width))best=image;
      return best;
    }});
  const recovery=useRecovery(q.error);
  const imageSource=useMemo(()=>q.data ? {uri:`data:${q.data.mimeType??"image/png"};base64,${q.data.data}`} : undefined,[q.data]);
  // Adjacent pages can prefetch their raster. Only visible pages need glyphs or tiles.
  const body=<View style={{width,height,backgroundColor:"#fff",position:"relative",overflow:"hidden"}}>
    {imageSource?<Image accessibilityLabel={t("pdfPage",{page:index+1})} source={imageSource} style={{width,height}} resizeMode="stretch"/>:
     q.error?<Message c={{...c,surface1:"#fff",foreground:"#182230",accent:"#2056a8",accentForeground:"#fff"} as Colors} text={formatError(t,q.error)} reload={recovery.reload} retry={pdfChanged(q.error)?undefined:()=>void q.refetch()}/>:
     <View style={{flex:1,alignItems:"center",justifyContent:"center"}}><ActivityIndicator color="#52687d"/></View>}
    {visible&&q.data&&!q.isPlaceholderData&&
      <Detail enabled={enabled} source={source} index={index} rotation={rotation} width={width} height={height} previewWidth={q.data.width}/>}
    {visible&&q.data&&<SelectionLayer enabled={enabled} source={source} index={index} width={width} height={height} rotation={rotation}/>}
    {q.data&&boxes.map(hit=>hit.boxes.map((box,i)=>{const b=rotateBox(box,rotation);return <View key={hit.start+":"+i} pointerEvents="none" style={{position:"absolute",left:b.x*width,top:b.y*height,width:Math.max(2,b.width*width),height:Math.max(2,b.height*height),backgroundColor:active?.page===index&&active.start===hit.start?"rgba(255,153,38,0.52)":"rgba(255,225,38,0.40)",borderWidth:active?.page===index&&active.start===hit.start?1:0,borderColor:"#dc6900"}}/>;}))}
  </View>;
  return <View style={{height:height+LABEL_HEIGHT+PAGE_GAP,width:viewport,alignItems:"center",paddingBottom:PAGE_GAP}}>
    <Text style={{height:LABEL_HEIGHT,lineHeight:LABEL_HEIGHT,fontSize:11,color:c.foregroundMuted}}>{t("page",{page:index+1})}</Text>
    {body}
  </View>;
});

// A persistent, draggable track also works on platforms that hide native scroll indicators.
function VerticalBar({height,total,offset,scrollTo}:{height:number;total:number;offset:number;scrollTo:(y:number)=>void}){
  const t=useT();
  const drag=useRef({pageY:0,top:0});
  const overflow=total-height;
  const rail=useRef<View>(null);
  const thumb=Math.min(height-8,Math.max(38,height*height/total));
  const travel=height-thumb;
  const progress=Math.max(0,Math.min(1,offset/overflow));
  const top=travel*progress;
  const move=(y:number)=>scrollTo(Math.max(0,Math.min(1,y/travel))*overflow);
  function start(locationY:number,pageY:number){
    const inside=locationY>=top&&locationY<=top+thumb;
    const initial=inside?top:Math.max(0,Math.min(travel,locationY-thumb/2));
    drag.current={pageY,top:initial};
    if(!inside)move(initial);
  }
  const update=(y:number)=>move(drag.current.top+y-drag.current.pageY);
  const wheelOffset=useRef(offset);
  useLayoutEffect(()=>{wheelOffset.current=offset;},[offset]);
  const actions={start,update,wheel:(delta:number)=>{
    wheelOffset.current=Math.max(0,Math.min(overflow,wheelOffset.current+delta));
    scrollTo(wheelOffset.current);
  }};
  const latest=useRef(actions);
  useLayoutEffect(()=>{latest.current=actions;});
  const visible=height>=24&&overflow>0;
  useLayoutEffect(()=>bindScrollbar(rail.current,(local,y)=>latest.current.start(local,y),
    y=>latest.current.update(y),delta=>latest.current.wheel(delta)),[visible]);
  if(!visible)return null;
  const touch=Platform.OS!=="web"||(globalThis as {matchMedia?:(q:string)=>{matches:boolean}}).matchMedia?.("(pointer: coarse)")?.matches;
  return <View ref={rail} pointerEvents={touch?"box-none":"auto"} accessibilityRole="adjustable" accessibilityLabel={t("vertical")}
    accessibilityValue={{min:0,max:100,now:Math.round(100*progress)}}
    accessibilityActions={[{name:"increment"},{name:"decrement"}]}
    onAccessibilityAction={e=>scrollTo(Math.max(0,Math.min(overflow,offset+(e.nativeEvent.actionName==="increment"?1:-1)*height*.9)))}
    style={{position:"absolute",right:0,top:0,height,width:touch?22:14}}>
    <View pointerEvents="none" style={{position:"absolute",top:0,right:1,width:10,height,backgroundColor:"rgba(128,128,128,0.22)",borderRadius:5}}/>
    <View pointerEvents="auto" onStartShouldSetResponder={()=>Platform.OS!=="web"}
      onResponderTerminationRequest={()=>false}
      onResponderGrant={e=>start(top,e.nativeEvent.pageY)}
      onResponderMove={e=>{if(e.nativeEvent.touches.length===1)update(e.nativeEvent.pageY);}}
      style={{position:"absolute",top,height:thumb,width:"100%",...(Platform.OS==="web"?{touchAction:"none"}:{})}}>
      <View pointerEvents="none" testID="pdf-scroll-thumb" style={{position:"absolute",right:1,height:thumb,width:10,borderRadius:5,backgroundColor:"#697785",borderWidth:1,borderColor:"rgba(255,255,255,0.8)"}}/>
    </View>
  </View>;
}

function HorizontalBar({c,viewport,contentWidth,offset,scrollTo}:{c:Colors;viewport:number;contentWidth:number;offset:number;scrollTo:(x:number)=>void}){
  const t=useT();
  const overflow=contentWidth-viewport;
  const [track,setTrack]=useState(0);
  const thumb=Math.min(track,Math.max(28,track*viewport/contentWidth));
  const travel=Math.max(0,track-thumb);
  const fromTrack=(x:number)=>scrollTo(travel>0?Math.max(0,Math.min(1,(x-thumb/2)/travel))*overflow:0);
  const gesture=useRef({pageX:0,localX:0});
  if(overflow<=0)return null;
  return <View style={{direction:"ltr",paddingHorizontal:8,paddingVertical:5,backgroundColor:c.surface0,borderTopWidth:1,borderColor:c.border}}>
    <View accessibilityRole="adjustable" accessibilityLabel={t("horizontal")}
      accessibilityValue={{min:0,max:100,now:Math.round(100*Math.max(0,Math.min(1,offset/overflow)))}}
      accessibilityActions={[{name:"increment"},{name:"decrement"}]}
      onAccessibilityAction={e=>scrollTo(Math.max(0,Math.min(overflow,offset+(e.nativeEvent.actionName==="increment"?1:-1)*viewport*0.7)))}
      onLayout={e=>setTrack(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={()=>true} onMoveShouldSetResponder={()=>true}
      onResponderGrant={e=>{const {pageX,locationX}=e.nativeEvent;gesture.current={pageX,localX:locationX};fromTrack(locationX);}}
      onResponderMove={e=>fromTrack(gesture.current.localX+e.nativeEvent.pageX-gesture.current.pageX)}
      style={{height:22,justifyContent:"center"}}>
      <View pointerEvents="none" style={{height:8,borderRadius:4,backgroundColor:c.border}}>
        <View style={{position:"absolute",left:travel*Math.max(0,Math.min(1,offset/overflow)),width:thumb,height:8,borderRadius:4,backgroundColor:c.foregroundMuted}}/>
      </View>
    </View>
  </View>;
}

type ToolPanel="contents"|"thumbnails"|"text";
function Contents({source,c,go,collapsed,setCollapsed}:{collapsed:Set<number>;setCollapsed:(fn:(old:Set<number>)=>Set<number>)=>void;source:Source;c:Colors;go:(page:number)=>void}){
  const t=useT();
  const fetch=useRpc(outlineRpc);
  const q=useQuery({queryKey:["pdf-reader.outline",source.workspaceId,source.path,source.revision],queryFn:()=>fetch(source),staleTime:Infinity,gcTime:60000,retry:false});
  const recovery=useRecovery(q.error);
  const rows=useMemo(()=>{
    const all=q.data??[];
    let hiddenBelow=Infinity;
    return all.flatMap((item,index)=>{
      if(item.depth>hiddenBelow)return [];
      const branch=(all[index+1]?.depth??-1)>item.depth;
      const folded=branch&&collapsed.has(index);
      hiddenBelow=folded?item.depth:Infinity;
      return [{...item,index,branch,folded}];
    });
  },[q.data,collapsed]);
  if(q.isPending)return <Message c={c} text={t("loadingContents")}/>;
  if(q.error)return <Message c={c} text={formatError(t,q.error)} reload={recovery.reload} retry={pdfChanged(q.error)?undefined:()=>void q.refetch()}/>;
  if(!q.data?.length)return <Message c={c} text={t("noContents")}/>;
  return <FlatList style={{flex:1}} data={rows} keyExtractor={item=>String(item.index)} initialNumToRender={14} windowSize={5}
    renderItem={({item})=>{
      const toggle=()=>setCollapsed(previous=>{
        const next=new Set(previous);
        if(next.has(item.index))next.delete(item.index);else next.add(item.index);
        return next;
      });
      return <View style={{paddingLeft:Math.min(item.depth,6)*14,paddingRight:12,borderBottomWidth:1,borderColor:c.border,flexDirection:"row",alignItems:"center"}}>
        {item.branch?<Pressable accessibilityRole="button" accessibilityLabel={t(item.folded?"expand":"collapse",{title:item.title})}
          accessibilityState={{expanded:!item.folded}} onPress={toggle}
          style={{width:44,minHeight:44,alignItems:"center",justifyContent:"center"}}>
          <Icon name={item.folded?"ChevronRight":"ChevronDown"} size={18} color={c.foreground}/>
        </Pressable>:<View style={{width:44}}/>}
        <Pressable accessibilityRole="button" disabled={item.page===null&&!item.branch}
          onPress={()=>item.page===null?toggle():go(item.page)}
          style={{flex:1,minHeight:44,paddingVertical:10,flexDirection:"row",alignItems:"center",gap:10}}>
          <Text style={{flex:1,color:c.foreground,fontSize:14,fontWeight:item.depth===0?"600":"400"}}>{item.title}</Text>
          {item.page!==null&&<Text style={{color:c.foregroundMuted}}>{item.page+1}</Text>}
        </Pressable>
      </View>;
    }}/>;
}
function TextPanel({source,page,c}:{source:Source;page:number;c:Colors}){
  const t=useT();
  const fetch=useRpc(textRpc);
  const q=useQuery({queryKey:["pdf-reader.text",source.workspaceId,source.path,source.revision,page],queryFn:()=>fetch({...source,page}),staleTime:Infinity,gcTime:60000,retry:false});
  const recovery=useRecovery(q.error);
  const [status,setStatus]=useState<"copied"|"copyFailed"|null>(null);
  if(q.isPending)return <Message c={c} text={t("extracting")}/>;
  if(q.error)return <Message c={c} text={formatError(t,q.error)} reload={recovery.reload} retry={pdfChanged(q.error)?undefined:()=>void q.refetch()}/>;
  if(!q.data?.text.trim())return <Message c={c} text={t("noText")}/>;
  return <View style={{flex:1,padding:12,gap:8}}>
    <Button c={c} label={t("copyPage")} onPress={()=>{void copyText(q.data!.text).then(()=>setStatus("copied")).catch(()=>setStatus("copyFailed"));}}/>
    {!!status&&<Text style={{color:c.foregroundMuted}}>{t(status)}</Text>}
    {q.data.truncated&&<Text style={{color:c.foregroundMuted}}>{t("textLimit")}</Text>}
    <ScrollView style={{flex:1}}><Text selectable style={{color:c.foreground,fontSize:15,lineHeight:22}}>{q.data.text}</Text></ScrollView>
  </View>;
}
const THUMB_HEIGHT=142;
function Thumbnails({source,pages,indexes,current,c,go}:{source:Source;pages:Dimensions[];indexes:number[];current:number;c:Colors;go:(page:number)=>void}){
  const ref=useRef<NativeList<number>>(null);
  const [height,setHeight]=useState(0);
  const [content,setContent]=useState(0);
  // Start at a valid window even if the host drops the initial scroll event.
  // Wait for the actual list below the panel heading before positioning it.
  const positioned=useRef(false);
  useLayoutEffect(()=>{
    if(positioned.current||!height||!content||!ref.current)return;
    const offset=Math.max(0,Math.min(content-height,current*THUMB_HEIGHT-(height-THUMB_HEIGHT)/2));
    ref.current.scrollToOffset({offset,animated:false});
    positioned.current=true;
  },[height,content,current]);
  return <FlatList ref={ref} data={indexes} keyExtractor={String}
    onLayout={e=>setHeight(e.nativeEvent.layout.height)} onContentSizeChange={(_,h)=>setContent(h)}
    getItemLayout={(_,index)=>({index,length:THUMB_HEIGHT,offset:index*THUMB_HEIGHT})}
    initialNumToRender={2} maxToRenderPerBatch={4} windowSize={3} style={{flex:1}}
    renderItem={({item})=><Thumbnail c={c} source={source} index={item} page={pages[item]} go={go}/>}/>;
}
const Thumbnail=memo(function Thumbnail({source,index,page,c,go}:{source:Source;index:number;page:Dimensions;c:Colors;go:(page:number)=>void}){
  const t=useT();
  const render=useRpc(pageRpc);
  const q=useQuery({queryKey:["pdf-reader.page",source.workspaceId,source.path,source.revision,index,200,0],queryFn:()=>render({...source,page:index,width:200,rotation:0}),staleTime:Infinity,gcTime:20000,retry:false});
  useRecovery(q.error);
  const width=Math.min(115,116*page.width/page.height),height=Math.min(116,115*page.height/page.width);
  return <Pressable accessibilityRole="button" accessibilityLabel={t("openPage",{page:index+1})} onPress={()=>go(index)} style={{height:THUMB_HEIGHT,flexDirection:"row",alignItems:"center",padding:10,gap:16,borderBottomWidth:1,borderColor:c.border}}>
    <View style={{width:120,height:120,justifyContent:"center",alignItems:"center"}}>
      {q.data?<Image accessibilityLabel={t("thumbnail",{page:index+1})} source={{uri:`data:${q.data.mimeType};base64,${q.data.data}`}} style={{width,height,backgroundColor:"#fff"}} resizeMode="contain"/>:q.error?<Text style={{color:c.foregroundMuted}}>{t("previewFailed")}</Text>:<ActivityIndicator color={c.accent}/>}
    </View><Text style={{color:c.foreground}}>{t("page",{page:index+1})}</Text>
  </Pressable>;
});
function ReadyReader({file,c,source,pages,initial,remember,reload}:{file:ReaderFile;c:Colors;source:Source;pages:Dimensions[];initial:ReadingPosition;remember:(p:ReadingPosition)=>void;reload:()=>void}){
  const t=useT();
  const saved=useRef({...initial,page:Math.min(pages.length-1,initial.page),selected:Math.min(pages.length-1,initial.selected)}).current;
  const [marks,setMarks]=useState<Mark[]>(()=>saved.annotations?.revision===source.revision?saved.annotations.marks:[]);
  const fraction=useRef(saved.fraction);
  const restored=useRef(false);
  // Only one reader state and one page list exist. The list is re-mounted when
  // it changes its native parent; its document/search state stays here.
  const [surface,setSurface]=useState(0);
  const surfaceRef=useRef(0);
  const fullscreen=surface%2===1;
  const restoreTarget=useRef(saved);
  const [readySurface,setReadySurface]=useState(-1);
  const [fit,setFit]=useState(saved.fit);
  const [rotation,setRotation]=useState(saved.rotation);
  const [marker,setMarker]=useState(false);
  const [more,setMore]=useState(false);
  const [collapsed,setCollapsed]=useState(()=>new Set<number>());
  const [panel,setPanel]=useState<ToolPanel|null>(null);
  const list=useRef<NativeList<number>>(null);
  const horizontal=useRef<NativeScroll>(null);
  const [readingHeight,setReadingHeight]=useState(0);
  const [verticalOffset,setVerticalOffset]=useState(0);
  const [horizontalOffset,setHorizontalOffset]=useState(saved.x);
  const [top,setTop]=useState(saved.page);
  const [viewport,setViewport]=useState(0);
  const [zoom,setZoom]=useState(saved.zoom);
  const detachWheel=useRef<(() => void)|undefined>(undefined);
  const wheelSurface=useCallback((node:View|null)=>{
    detachWheel.current?.();
    detachWheel.current=node&&!panel?bindWheelZoom(node,direction=>{
      setZoom(value=>clampZoom(value+direction/10));
    }):undefined;
  },[panel]);
  const [current,setCurrent]=useState(saved.selected);
  const [jump,setJump]=useState("");
  const [draft,setDraft]=useState("");
  const [request,setRequest]=useState<{query:string;id:number}|null>(null);
  const [hits,setHits]=useState<Hit[]>([]);
  const [total,setTotal]=useState(0);
  const [active,setActive]=useState(0);
  const [scanned,setScanned]=useState(0);
  const [searching,setSearching]=useState(false);
  const [searchError,setSearchError]=useState<Error|"stopped"|null>(null);
  const readerNode=useRef<View|null>(null);
  const searchInput=useRef<TextInput>(null);
  const [focusFind,setFocusFind]=useState(false);
  const [modalFind,setModalFind]=useState(false);
  const [showSearch,setShowSearch]=useState(false);
  const [truncated,setTruncated]=useState(false);
  const search=useRpc(searchRpc);
  const token=useRef(0);
  const sequence=useRef(0);
  const layout=useMemo(()=>{
    const base=Math.max(1,Math.min(1100,viewport-16));
    const rows: {offset:number;length:number;height:number;width:number}[]=[];
    let offset=0,maxWidth=1;
    for(const page of pages){
      const ratio=rotation%2?page.width/page.height:page.height/page.width;
      const width=Math.max(1,fit==="page"&&readingHeight>0?Math.min(base,(readingHeight-LABEL_HEIGHT-PAGE_GAP)/ratio):base)*zoom;
      const height=Math.max(1,width*ratio);
      const length=height+LABEL_HEIGHT+PAGE_GAP;rows.push({offset,length,height,width});offset+=length;maxWidth=Math.max(maxWidth,width);
    }
    return {width:maxWidth,rows};
  },[pages,viewport,zoom,fit,rotation,fit==="page"?readingHeight:0]);
  const contentWidth=Math.max(viewport,layout.width+16);
  const overflow=Math.max(0,contentWidth-viewport);
  const scrollToX=useCallback((x:number)=>{horizontal.current?.scrollTo({x:Math.max(0,Math.min(overflow,x)),y:0,animated:false});setHorizontalOffset(Math.max(0,Math.min(overflow,x)));},[overflow]);
  useEffect(()=>{if(viewport>0&&restored.current&&horizontalOffset>overflow)scrollToX(overflow);},[viewport,overflow,horizontalOffset,scrollToX]);
  const indexAt=useCallback((y:number)=>{
    let low=0,high=layout.rows.length-1;
    while(low<high){const middle=Math.ceil((low+high)/2);if(layout.rows[middle].offset<=y)low=middle;else high=middle-1;}
    return low;
  },[layout]);
  const indexes=useMemo(()=>pages.map((_,i)=>i),[pages]);
  const byPage=useMemo(()=>{
    const map=new Map<number,Hit[]>();
    for(const hit of hits){const found=map.get(hit.page)??[];found.push(hit);map.set(hit.page,found);}
    return map;
  },[hits]);
  const go=useCallback((index:number,y=0)=>{
    if(index<0||index>=pages.length)return;
    const row=layout.rows[index];
    if(row&&viewport>0){
      list.current?.scrollToOffset({offset:row.offset+Math.max(0,Math.min(row.height-10,y*row.height)),animated:false});
      fraction.current=Math.max(0,Math.min(row.height-10,y*row.height))/row.length;
      setCurrent(index);
      setVerticalOffset(row.offset+fraction.current*row.length);
      setTop(index);
      if(restored.current)remember({page:index,selected:index,fraction:fraction.current,...positionRef.current});
    }
  },[layout,pages.length,viewport,remember]);
  const previousLayout=useRef(layout);
  const lastRow=layout.rows[layout.rows.length-1];
  const totalHeight=lastRow.offset+lastRow.length;
  // A jump near the end can be clamped without another native scroll event.
  // While restoring or resizing, project the anchor into the new layout first.
  const target=restoreTarget.current;
  const projectedY=readySurface!==surface
    ?layout.rows[target.page].offset+target.fraction*layout.rows[target.page].length
    :previousLayout.current!==layout?layout.rows[top].offset+fraction.current*layout.rows[top].length:verticalOffset;
  const viewY=Math.max(0,Math.min(projectedY,totalHeight-readingHeight));
  const viewX=Math.max(0,Math.min(horizontalOffset,overflow));
  // Anchor to a page, not a fraction of the whole document: labels and gaps do not scale.
  const pinchAnchor=useRef<{page:number;u:number;v:number;x:number;y:number}|null>(null);
  // Android can clamp a scroll command to the previous content size.
  // Repeat it once when the resized content has actually been laid out.
  const correction=useRef<{width:number;height:number;x:number;y:number;timer:ReturnType<typeof setTimeout>} | null>(null);
  const cancelCorrection=useCallback(()=>{
    if(correction.current)clearTimeout(correction.current.timer);
    correction.current=null;
  },[]);
  useEffect(()=>cancelCorrection,[surface,viewport,readingHeight,cancelCorrection]);
  function applyCorrection(w?:number,h?:number){
    const c=correction.current;
    if(!c)return;
    if(w===undefined||Math.abs(w-c.width)<2)scrollToX(c.x);
    if(h===undefined||Math.abs(h-c.height)<2)list.current?.scrollToOffset({offset:c.y,animated:false});
    if(w===undefined)cancelCorrection();
  }
  function commitPinch(next:number,{x,y}:{x:number;y:number},end:{x:number;y:number}){
    if(!restored.current)return;
    cancelCorrection();
    if(next===zoom){
      scrollToX(viewX+x-end.x);
      const offset=Math.max(0,Math.min(totalHeight-readingHeight,viewY+y-end.y));
      list.current?.scrollToOffset({offset,animated:false});
      return;
    }
    const absoluteY=viewY+y;
    const page=indexAt(absoluteY),row=layout.rows[page];
    pinchAnchor.current={page,x:end.x,y:end.y,u:(viewX+x-contentWidth/2)/row.width,
      v:(absoluteY-row.offset-LABEL_HEIGHT)/row.height};
    setZoom(next);
  }
  useLayoutEffect(()=>{
    const anchor=pinchAnchor.current;
    if(!anchor||previousLayout.current===layout)return;
    pinchAnchor.current=null;
    previousLayout.current=layout;
    const row=layout.rows[anchor.page],last=layout.rows[layout.rows.length-1];
    const offset=Math.max(0,Math.min(last.offset+last.length-readingHeight,
      row.offset+LABEL_HEIGHT+anchor.v*row.height-anchor.y));
    const first=indexAt(offset);
    fraction.current=(offset-layout.rows[first].offset)/layout.rows[first].length;
    setVerticalOffset(offset);
    setTop(first);
    setCurrent(first);
    list.current?.scrollToOffset({offset,animated:false});
    const x=contentWidth/2+anchor.u*row.width-anchor.x;
    scrollToX(x);
    if(Platform.OS==="android"){
      correction.current={width:contentWidth,height:last.offset+last.length,x,y:offset,
        timer:setTimeout(()=>applyCorrection(),120)};
    }
  },[layout,contentWidth,readingHeight,indexAt,scrollToX]);
  useEffect(()=>{
    if(!viewport||!readingHeight)return;
    if(!restored.current){
      const anchor=restoreTarget.current;
      const frame=setTimeout(()=>{
        if(surfaceRef.current!==surface)return;
        const row=layout.rows[anchor.page];
        const offset=row.offset+Math.min(row.length-1,anchor.fraction*row.length);
        list.current?.scrollToOffset({offset,animated:false});
        fraction.current=anchor.fraction;
        setVerticalOffset(offset);
        setTop(anchor.page);setCurrent(anchor.selected);
        scrollToX(anchor.x);previousLayout.current=layout;restored.current=true;setReadySurface(surface);
      },30);
      return()=>clearTimeout(frame);
    }
    if(previousLayout.current!==layout){previousLayout.current=layout;go(top,fraction.current*layout.rows[top].length/layout.rows[top].height);}
  },[layout,viewport,readingHeight,go,top,surface,scrollToX]);
  const positionRef=useRef({zoom,fit,rotation,x:horizontalOffset});
  positionRef.current={zoom,fit,rotation,x:horizontalOffset};
  const saveMarks=useCallback((next:Mark[])=>{
    setMarks(next);
    remember({page:top,selected:current,fraction:fraction.current,...positionRef.current,
      annotations:{revision:source.revision,marks:next}});
  },[top,current,remember,source.revision]);
  useEffect(()=>{if(restored.current)remember({page:top,selected:current,fraction:fraction.current,...positionRef.current});},[top,current,zoom,fit,rotation,horizontalOffset,remember]);
  // Admit new requests only after a fling settles. Cached images remain visible.
  const [flinging,setFlinging]=useState(false);
  const motion=useRef({at:0,y:0,timer:undefined as ReturnType<typeof setTimeout>|undefined});
  useEffect(()=>()=>clearTimeout(motion.current.timer),[]);
  const scroll=useCallback((e:NativeSyntheticEvent<NativeScrollEvent>)=>{
    if(surfaceRef.current!==surface||!restored.current)return;
    const y=e.nativeEvent.contentOffset.y;
    setVerticalOffset(y);
    const now=Date.now(),m=motion.current;
    if((now-m.at<150&&Math.abs(y-m.y)>Math.max(120,readingHeight*.35))||m.timer!==undefined){
      setFlinging(true);
      clearTimeout(m.timer);
      m.timer=setTimeout(()=>{m.timer=undefined;setFlinging(false);},110);
    }
    m.at=now;m.y=y;
    let low=indexAt(y+1);
    setTop(low);
    const actual=low;
    fraction.current=Math.max(0,Math.min(1,(y-layout.rows[low].offset)/layout.rows[low].length));
    if(e.nativeEvent.contentOffset.y+e.nativeEvent.layoutMeasurement.height>=e.nativeEvent.contentSize.height-8)low=pages.length-1;
    setCurrent(low);
    if(restored.current)remember({page:actual,selected:low,fraction:fraction.current,...positionRef.current});
  },[indexAt,pages.length,layout,remember,readingHeight,surface]);
  useRecovery(searchError);
  const searchRef=useRef(search);
  searchRef.current=search;
  useEffect(()=>{
    if(!request)return;
    const run=++token.current;
    setSearching(true);setSearchError(null);setHits([]);setTotal(0);setActive(0);setScanned(0);setTruncated(false);
    let found:Hit[]=[];let count=0;let cursor:number|null=0;let skip=0;
    void (async()=>{
      try{
        while(cursor!==null&&token.current===run){
          const result=await searchRef.current({...source,query:request.query,from:cursor,skip,countOnly:found.length>=3000});
          if(token.current!==run)return;
          count+=result.totalOnBatch;
          if(found.length<3000)found=found.concat(result.hits.slice(0,3000-found.length));
          setHits(found);setTotal(count);setScanned(result.scanned);setTruncated(count>found.length);
          cursor=result.next;skip=result.nextSkip;
        }
      }catch(e){if(token.current===run)setSearchError(e instanceof Error?e:new Error(String(e)));}
      finally{if(token.current===run)setSearching(false);}
    })();
    return()=>{if(token.current===run)token.current++;};
  },[request,source.workspaceId,source.path,source.revision]);
  const goToMatch=useCallback((hit:Hit)=>{
    const row=layout.rows[hit.page];
    const box=hit.boxes[0]&&rotateBox(hit.boxes[0],rotation);
    go(hit.page,Math.max(0,(box?.y??0)-0.12));
    if(!box||!row||!overflow)return;
    const left=(contentWidth-row.width)/2+box.x*row.width;
    const width=box.width*row.width;
    if(left<horizontalOffset||left+width>horizontalOffset+viewport){
      scrollToX(width>viewport?left-8:left+(width-viewport)/2);
    }
  },[layout,rotation,go,overflow,contentWidth,horizontalOffset,viewport,scrollToX]);
  const firstHit=hits[0];
  const jumped=useRef(0);
  useEffect(()=>{if(request&&firstHit&&readySurface===surface&&viewport>0&&jumped.current!==request.id){jumped.current=request.id;goToMatch(firstHit);}},[request,firstHit,viewport,goToMatch,readySurface,surface]);
  const start=()=>{const query=draft.trim();if(query){token.current++;setHits([]);setRequest({query,id:++sequence.current});}};
  const cancel=()=>{token.current++;setRequest(null);setSearching(false);setHits([]);setActive(0);setTotal(0);setScanned(0);setSearchError(null);setTruncated(false);};
  const move=(d:number)=>{
    if(!hits.length)return;
    const index=(active+d+hits.length)%hits.length;
    setActive(index);goToMatch(hits[index]);
  };
  const openFind=useCallback(()=>{
    setMore(false);setPanel(null);
    setFocusFind(true);setShowSearch(true);
    if(fullscreen)setModalFind(true);
    searchInput.current?.focus();
  },[fullscreen]);
  useEffect(()=>bindFind(readerNode.current,openFind),[openFind]);
  const changeSurface=(open:boolean)=>{
    if(surfaceRef.current!==surface||fullscreen===open)return;
    setMarker(false);
    // Snapshot before unmounting either scroll view. Initial layout/scroll
    // notifications from the old native surface must not replace this anchor.
    const anchor:ReadingPosition={page:top,selected:current,fraction:fraction.current,...positionRef.current};
    restoreTarget.current=anchor;
    remember(anchor);
    restored.current=false;
    surfaceRef.current=surface+1;
    clearTimeout(motion.current.timer);
    motion.current={at:0,y:0,timer:undefined};
    setFlinging(false);
    setViewport(0);
    setReadingHeight(0);
    setPanel(null);setMore(false);setSelecting(false);setPinching(false);
    setFocusFind(false);setModalFind(false);setSurface(surface+1);
  };
  const [pinching,showPinch]=useState(false);
  const [selecting,showSelection]=useState(false);
  // Take the native scroll lock immediately, before React renders the next frame.
  const locks=useRef({pinch:false,selection:false});
  const lock=useCallback((kind:"pinch"|"selection",active:boolean)=>{
    locks.current[kind]=active;
    if(active)cancelCorrection();
    if(Platform.OS==="web")return;
    const props={scrollEnabled:!locks.current.pinch&&!locks.current.selection};
    horizontal.current?.setNativeProps?.(props);
    const vertical=list.current?.getNativeScrollRef?.();
    if(vertical&&"setNativeProps" in vertical)vertical.setNativeProps?.(props);
  },[cancelCorrection]);
  const setPinching=useCallback((value:boolean)=>{lock("pinch",value);showPinch(value);},[lock]);
  const setSelecting=useCallback((value:boolean)=>{lock("selection",value);showSelection(value);},[lock]);
  const view=useMemo(()=>({x:viewX,y:viewY,width:viewport,height:readingHeight}),
    [viewX,viewY,viewport,readingHeight,layout,surface]);
  // Tie permission to prefetch to this exact viewport, never the previous stop.
  const [settled,setSettled]=useState<typeof view>();
  const loadingAllowed=!panel&&!flinging&&!pinching;
  useEffect(()=>{
    if(!loadingAllowed||readySurface!==surface||!view.width||!view.height||totalHeight<=view.height||pages.length<2)return;
    const timer=setTimeout(()=>setSettled(view),250);
    return ()=>clearTimeout(timer);
  },[view,loadingAllowed,readySurface,surface,totalHeight,pages.length]);
  const prefetch=settled===view;
  // Exclude a trailing gap at the top and a page label alone at the bottom.
  const first=prefetch?indexAt(view.y+PAGE_GAP):0;
  const edge=view.y+view.height-LABEL_HEIGHT;
  const end=prefetch?indexAt(edge):0;
  const last=layout.rows[end].offset<edge?end:end-1;
  // Android phones can place the whole reader under the landscape navigation
  // strip. The plugin SDK has no safe-area insets. Measure the reader inside
  // the 48dp clearance so fit-to-width and the scrollbar use the visible area.
  const screen=useWindowDimensions();
  const landscapePhone=Platform.OS==="android"&&screen.width>screen.height&&screen.height<600;
  const compact=viewport<700;
  const printer=useRef<ReturnType<typeof bindPrint>>(undefined);
  const [downloadState,setDownloadState]=useState<"idle"|"loading"|"error">("idle");
  const [printState,setPrintState]=useState<"idle"|"loading"|"error"|"fallback">("idle");
  const mobileJob=useRef<object|null>(null);
  useLayoutEffect(()=>{
    setDownloadState("idle");
    return ()=>{mobileJob.current=null;};
  },[surface,source.workspaceId,source.path,source.revision]);
  const previewTitle=useRef(t("printPreview"));
  previewTitle.current=t("printPreview");
  const printSurface=useCallback((node:View|null)=>{
    readerNode.current=node;
    printer.current?.dispose();
    printer.current=undefined;
    if(node){
      if(Platform.OS==="web")setDownloadState("idle");
      setPrintState("idle");
      printer.current=bindPrint(node,()=>file.readBytes(),setPrintState,()=>previewTitle.current);
    }
  },[file]);
  const printButton=Platform.OS==="web"&&<Button c={c} icon="Printer" label={t("print")} disabled={printState==="loading"} onPress={()=>{
      if(printer.current)void printer.current.print();else setPrintState("error");
    }}/>;
  const downloadInMenu=viewport<480;
  const mobile=Platform.OS==="ios"||Platform.OS==="android";
  function download(){
    if(mobile){
      if(mobileJob.current)return;
      const job=mobileJob.current={};
      const active=()=>mobileJob.current===job;
      const finish=(state:"idle"|"error")=>{
        if(!active())return;
        mobileJob.current=null;
        setDownloadState(state);
      };
      setDownloadState("loading");
      void sharePdf(file,active).then(()=>finish("idle"),()=>finish("error"));
      return;
    }
    if(printer.current)void printer.current.download(file.name||"document.pdf",setDownloadState);
    else setDownloadState("error");
  }
  const downloadButton=(mobile||Platform.OS==="web")&&<Button c={c} icon="Download" label={t("download")}
    disabled={downloadState==="loading"} onPress={download}/>;
  const printInMenu=viewport<740;
  const input={height:40,borderColor:c.border,borderRadius:7,borderWidth:1,color:c.foreground,backgroundColor:c.surface1,paddingHorizontal:10,fontSize:14};
  function finishJump(){setJump("");if(compact)setMore(false);}
  const pageControls=pages.length>1&&<>
    <Text style={{color:c.foreground,fontSize:14,fontWeight:"600",marginRight:2}}>{current+1} / {pages.length}</Text>
    <TextInput accessibilityLabel={t("pageInput")} placeholder={t("pageHint")} placeholderTextColor={c.foregroundMuted} keyboardType="number-pad" value={jump} onChangeText={setJump}
      onSubmitEditing={()=>{const n=Number(jump);if(Number.isInteger(n)&&n>=1&&n<=pages.length){go(n-1);finishJump();}}} style={[input,{width:65}]}/>
    <Button c={c} label={t("go")} accessibilityLabel={t("jump")} disabled={!/^\d+$/.test(jump)||Number(jump)<1||Number(jump)>pages.length} onPress={()=>{go(Number(jump)-1);finishJump();}}/>
  </>;
  const reloadButton=<Button c={c} label="↻" accessibilityLabel={t("reload")} onPress={reload}/>;
  const fitButton=<Button c={c} label={zoom===1&&viewport>=450?t(fit==="width"?"fitWidth":"fitPage"):Math.round(zoom*100)+"%"} accessibilityLabel={t("fitWidthLabel")} onPress={()=>{setFit("width");setZoom(1);}}/>;
  const zoomControls=<>
    <Button c={c} label="−" accessibilityLabel={t("zoomOut")} disabled={zoom<=MIN_ZOOM} onPress={()=>setZoom(v=>clampZoom(v-BUTTON_STEP))}/>
    {viewport>=300&&fitButton}
    <Button c={c} label="+" accessibilityLabel={t("zoomIn")} disabled={zoom>=MAX_ZOOM} onPress={()=>setZoom(v=>clampZoom(v+BUTTON_STEP))}/>
  </>;
  const markerInMenu=viewport<(pages.length>1?390:355);
  const markerButton=<Pressable accessibilityRole="button" accessibilityLabel={t("highlight")}
    accessibilityState={{selected:marker}} onPress={()=>{setMarker(v=>!v);setPanel(null);if(markerInMenu)setMore(false);}}
    style={{width:40,height:40,alignItems:"center",justifyContent:"center",backgroundColor:marker?"#ffe081":c.surface1,
      borderColor:marker?"#d59d00":c.border,borderWidth:1,borderRadius:7}}>
    <Icon name="Highlighter" size={19} color={marker?"#382600":c.foreground}/>
    <View style={{width:21,height:3,marginTop:2,borderRadius:2,backgroundColor:marker?"#946000":"#efbc3c"}}/>
  </Pressable>;
  const documentControls=<>
    {!downloadInMenu&&downloadButton}
    {!printInMenu&&printButton}
    {!markerInMenu&&markerButton}
    <Button c={c} label={t("find")} icon="Search" primary={showSearch} onPress={()=>{if(showSearch){cancel();setShowSearch(false);}else openFind();}}/>
    <Button c={c} label="⋯" accessibilityLabel={t("more")} primary={more||!!panel||(markerInMenu&&marker)} onPress={()=>{setMore(v=>!v);if(more)setPanel(null);}}/>
  </>;
  const fullscreenButton=<Button c={c} disabled={downloadState==="loading"} icon={fullscreen?undefined:"Maximize"} label={fullscreen?t("exit"):t("enter")} accessibilityLabel={fullscreen?t("exitFull"):t("enter")} primary={fullscreen} onPress={()=>changeSurface(!fullscreen)}/>;
  const enterButton=<View style={{width:compact?52:40}}>{fullscreenButton}</View>;
  const body=<View ref={printSurface} focusable style={{flex:1,minHeight:0,marginRight:landscapePhone?48:0,backgroundColor:c.surface1}} onLayout={e=>{if(surfaceRef.current===surface)setViewport(Math.floor(e.nativeEvent.layout.width));}}>
    {(!fullscreen||modalFind)&&<View testID="pdf-toolbar" accessibilityLabel={t("toolbar",{page:current+1,total:pages.length})} style={{paddingVertical:4,paddingHorizontal:6,gap:4,backgroundColor:c.surface0,borderBottomWidth:1,borderColor:c.border}}>
      {!fullscreen&&<View style={{flexDirection:"row",alignItems:"center",gap:compact?3:6}}>
        {!compact&&pageControls}
        {compact&&pages.length>1&&viewport>=360&&
          <Pressable accessibilityRole="button" accessibilityLabel={t("pageControls")} onPress={()=>setMore(v=>!v)}
            style={{minHeight:40,minWidth:40,maxWidth:viewport-(markerInMenu?310:351),justifyContent:"center",alignItems:"center"}}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{color:c.foreground,fontSize:13,fontWeight:"600"}}>{current+1}/{pages.length}</Text>
          </Pressable>}
        {zoomControls}
        {landscapePhone&&enterButton}
        <View style={{flex:1}}/>
        {documentControls}
        {!compact&&reloadButton}
        {!landscapePhone&&enterButton}
      </View>}
      {more&&<View style={{flexDirection:"row",alignItems:"center",flexWrap:"wrap",gap:6}}>
        {compact&&pageControls}
        {compact&&reloadButton}
        {viewport<300&&fitButton}
        {markerInMenu&&markerButton}
        {downloadInMenu&&downloadButton}
        {printInMenu&&printButton}
        <Button c={c} label={t("contents")} primary={panel==="contents"} onPress={()=>setPanel(v=>v==="contents"?null:"contents")}/>
        <Button c={c} label={t("pages")} accessibilityLabel={t("thumbnails")} primary={panel==="thumbnails"} onPress={()=>setPanel(v=>v==="thumbnails"?null:"thumbnails")}/>
        <Button c={c} label={t("text")} accessibilityLabel={t("readText")} primary={panel==="text"} onPress={()=>setPanel(v=>v==="text"?null:"text")}/>
        <Button c={c} label={t("fitPage")} accessibilityLabel={t("fitWhole")} onPress={()=>{setPanel(null);setFit("page");setZoom(1);}}/>
        <Button c={c} label={t("rotate")} accessibilityLabel={t("rotateLabel")} onPress={()=>{setPanel(null);setRotation(v=>(v+1)%4);}}/>
      </View>}
      {showSearch&&<View style={{gap:6}}>
        <View style={{flexDirection:"row",gap:6,alignItems:"center"}}>
          <TextInput ref={searchInput} autoFocus={focusFind} selectTextOnFocus blurOnSubmit={Platform.OS!=="web"} accessibilityLabel={t("searchInput")} placeholder={t("searchHint")} placeholderTextColor={c.foregroundMuted} style={[input,{flex:1,minWidth:0}]} value={draft} maxLength={300} onChangeText={v=>{setDraft(v);if(request)cancel();}} onSubmitEditing={()=>{if(request&&hits.length)move(1);else if(!searching)start();}} returnKeyType="search"/>
          <Button c={c} label={t("search")} disabled={!draft.trim()} primary onPress={start}/>
          <Button c={c} label="×" accessibilityLabel={t("clear")} onPress={()=>{cancel();setDraft("");if(fullscreen){setShowSearch(false);setModalFind(false);}else searchInput.current?.focus();}}/>
          {fullscreen&&fullscreenButton}
        </View>
        {request&&<View style={{flexDirection:"row",gap:6,alignItems:"center",flexWrap:"wrap"}}>
          <Text style={{color:c.foregroundMuted,fontSize:12,flex:1,minWidth:100}}>{hits.length?`${active+1} / ${total}${searching?"+":""}`:searching?t("searching"):searchError?t("searchFailed"):t("noMatches")}{searching?" · "+t("scan",{scanned,total:pages.length}):""}{truncated?" · "+t("navigationLimit"):""}</Text>
          {searching&&<Button c={c} label={t("stop")} onPress={()=>{token.current++;setSearching(false);setSearchError("stopped");}}/>}
          <Button c={c} label="‹" accessibilityLabel={t("previous")} disabled={!hits.length} onPress={()=>move(-1)}/>
          <Button c={c} label="›" accessibilityLabel={t("next")} disabled={!hits.length} onPress={()=>move(1)}/>
        </View>}
        {searchError&&<Text style={{color:c.statusDanger,fontSize:12}}>{searchError==="stopped"?t("stopped"):formatError(t,searchError)}</Text>}
        {!!hits.length&&<Text numberOfLines={2} style={{color:c.foreground,fontSize:12}}>{t("page",{page:hits[active]?.page+1})}: {hits[active]?.snippet}</Text>}
      </View>}
    </View>}
      {downloadState==="error"&&<View style={{flexDirection:"row",alignItems:"center",gap:6,flexWrap:"wrap"}}>
        <Text style={{flex:1,minWidth:100,color:c.statusDanger}}>{t(mobile?"shareFailed":"downloadFailed")}</Text>
        <Button c={c} label={t("retry")} accessibilityLabel={t("retryDownload")} onPress={download}/>
        <Button c={c} label={t("dismiss")} accessibilityLabel={t("dismissDownload")} onPress={()=>setDownloadState("idle")}/>
      </View>}
      {printState==="fallback"&&<View style={{flexDirection:"row",alignItems:"center",gap:6,flexWrap:"wrap"}}>
        <Text style={{flex:1,minWidth:120,color:c.foreground}}>{t("printHint")}</Text>
        <Button c={c} label={t("save")} onPress={()=>printer.current?.save(file.name||"document.pdf")}/>
        <Button c={c} label={t("dismiss")} onPress={()=>printer.current?.dismiss()}/>
      </View>}
      {printState==="error"&&<View style={{flexDirection:"row",alignItems:"center",gap:6}}>
        <Text style={{flex:1,color:c.statusDanger}}>{t("printFailed")}</Text>
        <Button c={c} label={t("dismiss")} onPress={()=>setPrintState("idle")}/>
      </View>}
    {/* PDF coordinates always start at the left edge, also on RTL hosts. */}
    <View ref={wheelSurface} style={{flex:1,minHeight:0,direction:"ltr"}} onLayout={e=>{if(surfaceRef.current===surface)setReadingHeight(Math.floor(e.nativeEvent.layout.height));}}>
      <HighlightProvider marker={marker} pinching={pinching} setSelecting={setSelecting} marks={marks} save={saveMarks}>
      {viewport>0&&readingHeight>0&&<PinchViewport fullscreen={fullscreen} onActive={setPinching} width={viewport} height={readingHeight} zoom={zoom} commit={commitPinch}>
      <ScrollView onScrollBeginDrag={cancelCorrection} onContentSizeChange={w=>applyCorrection(w,NaN)} scrollEnabled={!selecting&&!pinching} ref={horizontal} horizontal nestedScrollEnabled style={{flex:1}} contentContainerStyle={{height:readingHeight}}
        showsHorizontalScrollIndicator={false} scrollEventThrottle={32} onScroll={e=>{if(surfaceRef.current===surface&&restored.current)setHorizontalOffset(e.nativeEvent.contentOffset.x);}}>
        <View style={{width:contentWidth,height:readingHeight,flexShrink:0}}>
          <FlatList showsVerticalScrollIndicator={false} onScrollBeginDrag={cancelCorrection} onContentSizeChange={(_,h)=>applyCorrection(NaN,h)} scrollEnabled={!selecting&&!pinching} ref={list} data={indexes} keyExtractor={i=>String(i)} style={{flex:1}} initialScrollIndex={indexAt(Math.min(layout.rows[restoreTarget.current.page].offset,Math.max(0,(layout.rows.at(-1)!.offset+layout.rows.at(-1)!.length)-readingHeight)))} initialNumToRender={1} maxToRenderPerBatch={2} windowSize={3} scrollEventThrottle={60}
            nestedScrollEnabled keyboardShouldPersistTaps="handled" onScroll={scroll} getItemLayout={(_,index)=>({index,offset:layout.rows[index].offset,length:layout.rows[index].length})}
            renderItem={({item})=>{
              const {width,height,offset}=layout.rows[item];
              const x=view.x-(contentWidth-width)/2,y=view.y-offset-LABEL_HEIGHT;
              const visible=x<width&&y<height&&x+view.width>0&&y+view.height>0;
              const adjacent=prefetch&&(item===first-1||item===last+1);
              return <PageViewport.Provider value={{x,y,visibleWidth:view.width,visibleHeight:view.height}}>
                <Page index={item} source={source} width={width} height={height} rotation={rotation} viewport={contentWidth}
                  c={c} restorePreview={surface>0&&readySurface!==surface} visible={visible} enabled={loadingAllowed&&(visible||adjacent)}
                  boxes={byPage.get(item)??EMPTY_HITS} active={hits[active]?.page===item?hits[active]:undefined}/>
              </PageViewport.Provider>;
            }}/>
        </View>
      </ScrollView></PinchViewport>}
      {viewport>0&&!selecting&&!pinching&&!panel&&<VerticalBar height={readingHeight} total={totalHeight} offset={viewY}
        scrollTo={offset=>{cancelCorrection();list.current?.scrollToOffset({offset,animated:false});}}/>}
      </HighlightProvider>
      {panel&&<View style={{position:"absolute",top:0,left:0,right:0,bottom:0,backgroundColor:c.surface0}}>
        <View style={{padding:8,borderBottomWidth:1,borderColor:c.border,flexDirection:"row",alignItems:"center",gap:8}}>
          <Text style={{flex:1,fontSize:16,fontWeight:"600",color:c.foreground}}>{panel==="contents"?t("contents"):panel==="text"?t("pageText",{page:current+1}):t("thumbnails")}</Text>
          <Button c={c} label={t("close")} accessibilityLabel={t("closeTool")} onPress={()=>setPanel(null)}/>
        </View>
        {panel==="contents"?<Contents collapsed={collapsed} setCollapsed={setCollapsed} c={c} source={source} go={p=>{setPanel(null);go(p);}}/>:panel==="text"?<TextPanel key={current} c={c} source={source} page={current}/>:<Thumbnails source={source} pages={pages} indexes={indexes} current={current} c={c} go={p=>{setPanel(null);go(p);}}/>}
      </View>}
    </View>
    {fullscreen&&!modalFind&&<View style={{position:"absolute",top:8,right:24,zIndex:10,opacity:0.9}}>{fullscreenButton}</View>}
    {viewport>0&&<HorizontalBar c={c} viewport={viewport} contentWidth={contentWidth} offset={horizontalOffset} scrollTo={scrollToX}/>}
  </View>;
  if(!fullscreen)return body;
  // On modern Android, edge-to-edge can place the modal behind system bars
  // even when statusBarTranslucent is false. Android's legacy SafeAreaView
  // does not reliably supply insets; reserve a conservative top clearance.
  const android=Platform.OS==="android";
  const modalStyle={flex:1,minHeight:0,backgroundColor:c.surface0};
  return <Modal visible animationType="none" presentationStyle="fullScreen" statusBarTranslucent={false} navigationBarTranslucent={false} onRequestClose={()=>changeSurface(false)} supportedOrientations={["portrait","portrait-upside-down","landscape-left","landscape-right"]}>
    {android?<View style={[modalStyle,{paddingTop:Math.max(48,StatusBar.currentHeight??0),paddingBottom:24}]}>{body}</View>:<SafeAreaView style={modalStyle}>{body}</SafeAreaView>}
  </Modal>;
}
