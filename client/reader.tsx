import { useRpc, type PluginFilePanelProps } from "@getpaseo/plugin/client";
import { FlatList, ScrollView } from "@getpaseo/plugin/client/ui";
import { keepPreviousData,useQuery } from "@tanstack/react-query";
import { memo,useState,useEffect,useMemo,useRef,useCallback } from "react";
import { View,Text,TextInput,Pressable,Image,ActivityIndicator,PixelRatio, type FlatList as NativeList, type ScrollView as NativeScroll, type NativeSyntheticEvent,type NativeScrollEvent } from "react-native";
import { openRpc,pageRpc,searchRpc,type Hit } from "../shared/rpc";

type Colors = PluginFilePanelProps["theme"]["colors"];
type Dimensions = {width:number;height:number};
type Source = {workspaceId:string;path:string;revision:string};
const LABEL_HEIGHT=24, PAGE_GAP=10;
const EMPTY_HITS:Hit[]=[];
const formatError=(e:unknown)=>e instanceof Error?e.message:String(e);
function Button({label,accessibilityLabel,onPress,disabled=false,c,primary=false}:{label:string;accessibilityLabel?:string;onPress:()=>void;disabled?:boolean;c:Colors;primary?:boolean}){
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel??label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
    style={({pressed})=>({minHeight:40,minWidth:40,paddingHorizontal:10,justifyContent:"center",alignItems:"center",borderWidth:1,borderColor:primary?c.accent:c.border,borderRadius:7,backgroundColor:primary?c.accent:c.surface1,opacity:disabled?0.4:pressed?0.7:1})}>
    <Text style={{fontSize:13,fontWeight:"600",color:primary?c.accentForeground:c.foreground}}>{label}</Text>
  </Pressable>;
}
function Message({text,c,retry}:{text:string;c:Colors;retry?:()=>void}){
  return <View style={{flex:1,justifyContent:"center",alignItems:"center",padding:20,gap:12}}>
    <Text selectable style={{color:c.foreground,textAlign:"center"}}>{text}</Text>
    {retry&&<Button c={c} label="Retry" onPress={retry}/>}
  </View>;
}
export function PdfReader({file,workspaceId,theme}:PluginFilePanelProps){
  const [refresh,setRefresh]=useState(0);
  const open=useRpc(openRpc);
  const c=theme.colors;
  const res=useQuery({queryKey:["pdf-reader.open",workspaceId,file.path,refresh],queryFn:()=>open({workspaceId,path:file.path}),retry:false,staleTime:Infinity,gcTime:30000});
  useEffect(()=>file.watch(event=>{if(event.type==="changed"||event.type==="deleted")setRefresh(v=>v+1);}),[file]);
  return <View style={{flex:1,minHeight:0,backgroundColor:c.surface0}}>
    {res.isPending?<View style={{flex:1,alignItems:"center",justifyContent:"center",gap:8}}><ActivityIndicator color={c.accent}/><Text style={{color:c.foregroundMuted}}>Opening PDF…</Text></View>:
     res.error?<Message c={c} text={formatError(res.error)} retry={()=>setRefresh(v=>v+1)}/>:
     res.data?<ReadyReader key={workspaceId+"\0"+file.path+"\0"+res.data.revision} c={c} source={{workspaceId,path:file.path,revision:res.data.revision}} pages={res.data.pages} reload={()=>setRefresh(v=>v+1)}/>:null}
  </View>;
}

const Page=memo(function Page({index,source,width,height,viewport,boxes,active,c,enabled}:{index:number;source:Source;width:number;height:number;viewport:number;boxes:Hit[];active:Hit|undefined;c:Colors;enabled:boolean}){
  const render=useRpc(pageRpc);
  const pixels=Math.max(200,Math.min(2200,Math.ceil(width*Math.min(2,PixelRatio.get())/128)*128));
  const q=useQuery({queryKey:["pdf-reader.page",source.workspaceId,source.path,source.revision,index,pixels],
    queryFn:()=>render({...source,page:index,width:pixels}),staleTime:Infinity,gcTime:60000,retry:false,enabled,placeholderData:keepPreviousData});
  const body=<View style={{width,height,backgroundColor:"#fff",position:"relative",overflow:"hidden"}}>
    {q.data?<Image accessibilityLabel={`PDF page ${index+1}`} source={{uri:`data:${q.data.mimeType??"image/png"};base64,${q.data.data}`}} style={{width,height}} resizeMode="stretch"/>:
     q.error?<Message c={{...c,foreground:"#182230"} as Colors} text={formatError(q.error)} retry={()=>void q.refetch()}/>:
     <View style={{flex:1,alignItems:"center",justifyContent:"center"}}><ActivityIndicator color="#52687d"/></View>}
    {q.data&&boxes.map(hit=>hit.boxes.map((b,i)=><View key={hit.start+":"+i} pointerEvents="none" style={{position:"absolute",left:b.x*width,top:b.y*height,width:Math.max(2,b.width*width),height:Math.max(2,b.height*height),backgroundColor:active?.page===index&&active.start===hit.start?"rgba(255,153,38,0.52)":"rgba(255,225,38,0.40)",borderWidth:active?.page===index&&active.start===hit.start?1:0,borderColor:"#dc6900"}}/>))}
  </View>;
  return <View style={{height:height+LABEL_HEIGHT+PAGE_GAP,width:viewport,alignItems:"center",paddingBottom:PAGE_GAP}}>
    <Text style={{height:LABEL_HEIGHT,lineHeight:LABEL_HEIGHT,fontSize:11,color:c.foregroundMuted}}>Page {index+1}</Text>
    {body}
  </View>;
});

// A persistent, draggable track also works on platforms that hide native scroll indicators.
function HorizontalBar({c,viewport,contentWidth,offset,scrollTo}:{c:Colors;viewport:number;contentWidth:number;offset:number;scrollTo:(x:number)=>void}){
  const overflow=contentWidth-viewport;
  const [track,setTrack]=useState(0);
  const thumb=Math.min(track,Math.max(28,track*viewport/contentWidth));
  const travel=Math.max(0,track-thumb);
  const fromTrack=(x:number)=>scrollTo(travel>0?Math.max(0,Math.min(1,(x-thumb/2)/travel))*overflow:0);
  const gesture=useRef({pageX:0,localX:0});
  if(overflow<=0)return null;
  return <View style={{paddingHorizontal:8,paddingVertical:5,backgroundColor:c.surface0,borderTopWidth:1,borderColor:c.border}}>
    <View accessibilityRole="adjustable" accessibilityLabel="Horizontal page scroll"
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

function ReadyReader({c,source,pages,reload}:{c:Colors;source:Source;pages:Dimensions[];reload:()=>void}){
  const list=useRef<NativeList<number>>(null);
  const horizontal=useRef<NativeScroll>(null);
  const [readingHeight,setReadingHeight]=useState(0);
  const [horizontalOffset,setHorizontalOffset]=useState(0);
  const [top,setTop]=useState(0);
  const [bottom,setBottom]=useState(0);
  const [prefetch,setPrefetch]=useState<{first:number;last:number}|null>(null);
  const [viewport,setViewport]=useState(0);
  const [zoom,setZoom]=useState(1);
  const [current,setCurrent]=useState(0);
  const [jump,setJump]=useState("");
  const [draft,setDraft]=useState("");
  const [request,setRequest]=useState<{query:string;id:number}|null>(null);
  const [hits,setHits]=useState<Hit[]>([]);
  const [total,setTotal]=useState(0);
  const [active,setActive]=useState(0);
  const [scanned,setScanned]=useState(0);
  const [searching,setSearching]=useState(false);
  const [searchError,setSearchError]=useState("");
  const [showSearch,setShowSearch]=useState(false);
  const [truncated,setTruncated]=useState(false);
  const search=useRpc(searchRpc);
  const token=useRef(0);
  const sequence=useRef(0);
  const layout=useMemo(()=>{
    const width=Math.max(1,Math.min(1100,viewport-16))*zoom;
    const rows: {offset:number;length:number;height:number}[]=[];
    let offset=0;
    for(const page of pages){const height=Math.max(1,width*page.height/page.width);const length=height+LABEL_HEIGHT+PAGE_GAP;rows.push({offset,length,height});offset+=length;}
    return {width,rows};
  },[pages,viewport,zoom]);
  const contentWidth=Math.max(viewport,layout.width+16);
  const overflow=Math.max(0,contentWidth-viewport);
  const scrollToX=useCallback((x:number)=>{horizontal.current?.scrollTo({x:Math.max(0,Math.min(overflow,x)),y:0,animated:false});setHorizontalOffset(Math.max(0,Math.min(overflow,x)));},[overflow]);
  useEffect(()=>{if(horizontalOffset>overflow)scrollToX(overflow);},[overflow,horizontalOffset,scrollToX]);
  const indexAt=useCallback((y:number)=>{
    let low=0,high=layout.rows.length-1;
    while(low<high){const middle=Math.ceil((low+high)/2);if(layout.rows[middle].offset<=y)low=middle;else high=middle-1;}
    return low;
  },[layout]);
  useEffect(()=>{
    setPrefetch(null);
    const timer=setTimeout(()=>setPrefetch({first:Math.max(0,top-1),last:Math.min(pages.length-1,Math.max(bottom,current)+1)}),250);
    return()=>clearTimeout(timer);
  },[current,top,bottom,pages.length,layout.width]);
  useEffect(()=>{setBottom(indexAt((layout.rows[current]?.offset??0)+Math.max(0,readingHeight-12)));},[readingHeight,layout,indexAt,current]);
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
      setCurrent(index);
      setTop(index);
      setBottom(indexAt(row.offset+Math.max(0,Math.min(row.height-10,y*row.height))+Math.max(0,readingHeight-12)));
    }
  },[layout,pages.length,viewport,indexAt,readingHeight]);
  const previousLayout=useRef(layout);
  useEffect(()=>{if(previousLayout.current!==layout){previousLayout.current=layout;if(viewport>0)go(current);}},[layout,viewport,go,current]);
  const scroll=useCallback((e:NativeSyntheticEvent<NativeScrollEvent>)=>{
    const y=e.nativeEvent.contentOffset.y+12;
    let low=indexAt(y);
    setTop(low);
    setBottom(indexAt(y+Math.max(0,e.nativeEvent.layoutMeasurement.height-24)));
    if(e.nativeEvent.contentOffset.y+e.nativeEvent.layoutMeasurement.height>=e.nativeEvent.contentSize.height-8)low=pages.length-1;
    setCurrent(low);
  },[indexAt,pages.length]);
  const searchRef=useRef(search);
  searchRef.current=search;
  useEffect(()=>{
    if(!request)return;
    const run=++token.current;
    setSearching(true);setSearchError("");setHits([]);setTotal(0);setActive(0);setScanned(0);setTruncated(false);
    let found:Hit[]=[];let count=0;let cursor:number|null=0;let skip=0;
    void (async()=>{
      try{
        while(cursor!==null&&token.current===run){
          const result=await searchRef.current({...source,query:request.query,from:cursor,skip});
          if(token.current!==run)return;
          count+=result.totalOnBatch;
          if(found.length<3000)found=found.concat(result.hits.slice(0,3000-found.length));
          setHits(found);setTotal(count);setScanned(result.scanned);setTruncated(count>found.length);
          cursor=result.next;skip=result.nextSkip;
        }
      }catch(e){if(token.current===run)setSearchError(formatError(e));}
      finally{if(token.current===run)setSearching(false);}
    })();
    return()=>{if(token.current===run)token.current++;};
  },[request,source.workspaceId,source.path,source.revision]);
  const firstHit=hits[0];
  const jumped=useRef(0);
  useEffect(()=>{if(request&&firstHit&&viewport>0&&jumped.current!==request.id){jumped.current=request.id;go(firstHit.page,Math.max(0,(firstHit.boxes[0]?.y??0)-0.12));}},[request,firstHit,viewport,go]);
  const start=()=>{const query=draft.trim();if(query){token.current++;setRequest({query,id:++sequence.current});}};
  const cancel=()=>{token.current++;setRequest(null);setSearching(false);setHits([]);setActive(0);setTotal(0);setScanned(0);setSearchError("");setTruncated(false);};
  const move=(d:number)=>{
    if(!hits.length)return;
    const index=(active+d+hits.length)%hits.length;
    setActive(index);const hit=hits[index];go(hit.page,Math.max(0,(hit.boxes[0]?.y??0)-0.12));
  };
  const input={height:40,borderColor:c.border,borderRadius:7,borderWidth:1,color:c.foreground,backgroundColor:c.surface1,paddingHorizontal:10,fontSize:14};
  return <View style={{flex:1,minHeight:0,backgroundColor:c.surface1}} onLayout={e=>setViewport(Math.floor(e.nativeEvent.layout.width))}>
    <View style={{padding:8,gap:6,backgroundColor:c.surface0,borderBottomWidth:1,borderColor:c.border}}>
      <View style={{flexDirection:viewport>0&&viewport<460?"column":"row",alignItems:viewport>0&&viewport<460?"stretch":"center",gap:6}}>
        <View style={{flexDirection:"row",alignItems:"center",gap:6}}>
          <Text style={{color:c.foreground,fontSize:14,fontWeight:"600",marginRight:2}}>{current+1} / {pages.length}</Text>
          <TextInput accessibilityLabel="Go to page" placeholder="Page" placeholderTextColor={c.foregroundMuted} keyboardType="number-pad" value={jump} onChangeText={setJump}
            onSubmitEditing={()=>{const n=Number(jump);if(Number.isInteger(n)&&n>=1&&n<=pages.length){go(n-1);setJump("");}}} style={[input,{width:65}]}/>
          <Button c={c} label="Go" accessibilityLabel="Jump to page" disabled={!/^\d+$/.test(jump)||Number(jump)<1||Number(jump)>pages.length} onPress={()=>{go(Number(jump)-1);setJump("");}}/>
          {viewport>0&&viewport<460&&<View style={{flex:1}}/>}
          {viewport>0&&viewport<460&&<Button c={c} label="↻" accessibilityLabel="Reload PDF" onPress={reload}/>}
        </View>
        <View style={{flexDirection:"row",alignItems:"center",gap:6}}>
          <Button c={c} label="−" accessibilityLabel="Zoom out" disabled={zoom<=1} onPress={()=>setZoom(v=>Math.max(1,v-0.5))}/>
          <Button c={c} label={zoom===1?"Fit width":Math.round(zoom*100)+"%"} accessibilityLabel="Fit page to width" onPress={()=>setZoom(1)}/>
          <Button c={c} label="+" accessibilityLabel="Zoom in" disabled={zoom>=2.5} onPress={()=>setZoom(v=>Math.min(2.5,v+0.5))}/>
          {viewport>0&&viewport<460&&<View style={{flex:1}}/>}
          <Button c={c} label="Find" accessibilityLabel="Search entire PDF" primary={showSearch} onPress={()=>{if(showSearch){cancel();setShowSearch(false);}else setShowSearch(true);}}/>
          {viewport>=460&&<Button c={c} label="↻" accessibilityLabel="Reload PDF" onPress={reload}/>}
        </View>
      </View>
      {showSearch&&<View style={{gap:6}}>
        <View style={{flexDirection:"row",gap:6,alignItems:"center"}}>
          <TextInput autoFocus accessibilityLabel="Search PDF text" placeholder="Search entire document" placeholderTextColor={c.foregroundMuted} style={[input,{flex:1,minWidth:0}]} value={draft} maxLength={300} onChangeText={v=>{setDraft(v);if(request)cancel();}} onSubmitEditing={start} returnKeyType="search"/>
          <Button c={c} label="Search" disabled={!draft.trim()} primary onPress={start}/>
          <Button c={c} label="×" accessibilityLabel="Clear search" onPress={()=>{cancel();setDraft("");}}/>
        </View>
        {request&&<View style={{flexDirection:"row",gap:6,alignItems:"center",flexWrap:"wrap"}}>
          <Text style={{color:c.foregroundMuted,fontSize:12,flex:1,minWidth:100}}>{hits.length?`${active+1} / ${total}${searching?"+":""}`:searching?"Searching…":searchError?"Search failed":"No matches"}{searching?` · ${scanned}/${pages.length} pages`:""}{truncated?" · navigation limited to first 3000":""}</Text>
          {searching&&<Button c={c} label="Stop" onPress={()=>{token.current++;setSearching(false);setSearchError("Search stopped; results are partial.");}}/>}
          <Button c={c} label="‹" accessibilityLabel="Previous match" disabled={!hits.length} onPress={()=>move(-1)}/>
          <Button c={c} label="›" accessibilityLabel="Next match" disabled={!hits.length} onPress={()=>move(1)}/>
        </View>}
        {searchError&&<Text style={{color:c.statusDanger,fontSize:12}}>{searchError}</Text>}
        {!!hits.length&&<Text numberOfLines={2} style={{color:c.foreground,fontSize:12}}>Page {hits[active]?.page+1}: {hits[active]?.snippet}</Text>}
      </View>}
    </View>
    <View style={{flex:1,minHeight:0}} onLayout={e=>setReadingHeight(Math.floor(e.nativeEvent.layout.height))}>
      {viewport>0&&readingHeight>0&&<ScrollView ref={horizontal} horizontal nestedScrollEnabled style={{flex:1}} contentContainerStyle={{height:readingHeight}}
        showsHorizontalScrollIndicator={false} scrollEventThrottle={32} onScroll={e=>setHorizontalOffset(e.nativeEvent.contentOffset.x)}>
        <View style={{width:contentWidth,height:readingHeight,flexShrink:0}}>
          <FlatList ref={list} data={indexes} keyExtractor={i=>String(i)} style={{flex:1}} initialNumToRender={1} maxToRenderPerBatch={2} windowSize={3} scrollEventThrottle={60}
            nestedScrollEnabled keyboardShouldPersistTaps="handled" onScroll={scroll} getItemLayout={(_,index)=>({index,offset:layout.rows[index].offset,length:layout.rows[index].length})}
            renderItem={({item})=><Page index={item} source={source} width={layout.width} height={layout.rows[item].height} viewport={contentWidth} c={c}
              boxes={byPage.get(item)??EMPTY_HITS} active={hits[active]?.page===item?hits[active]:undefined}
              enabled={item===current||(item>=top&&item<=bottom)||(prefetch!==null&&item>=prefetch.first&&item<=prefetch.last&&item>=top-1&&item<=bottom+1)}/>}/>
        </View>
      </ScrollView>}
    </View>
    {viewport>0&&<HorizontalBar c={c} viewport={viewport} contentWidth={contentWidth} offset={horizontalOffset} scrollTo={scrollToX}/>}
  </View>;
}
