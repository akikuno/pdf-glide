import type { PluginFilePanelProps } from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useT } from "./i18n";
import { MAX_ZOOM, MIN_ZOOM } from "./zoom";
import { bindEscape } from "./web";

type Colors=PluginFilePanelProps["theme"]["colors"];
export type NavigationTab="contents"|"thumbnails";
export type ToolPanel=NavigationTab|"text";
export type ToolbarMenu="zoom"|"more"|null;
type Fit="width"|"page";
type Props={
  c:Colors; width:number; landscapePhone:boolean;
  current:number; pages:number; go:(page:number)=>void;
  zoom:number; fit:Fit; step:(direction:1|-1)=>void; scale:(fit:Fit,zoom:number)=>void;
  menu:ToolbarMenu; setMenu:(menu:ToolbarMenu)=>void;
  panel:ToolPanel|null; setPanel:(panel:ToolPanel)=>void; toggleSidebar:()=>void;
  marker:boolean; highlight:()=>void; searching:boolean; find:()=>void;
  print:()=>void; printing:boolean; download:()=>void; downloading:boolean;
  reload:()=>void; rotate:()=>void; enter:()=>void;
};
type Action={
  icon:string; label:string; run:()=>void; active?:boolean; disabled?:boolean; busy?:boolean;
};

function Tool({action,c,size,inMenu=false}:{action:Action;c:Colors;size:number;inMenu?:boolean}){
  const {icon,label,run,active,busy,disabled=busy}=action;
  const [over,setOver]=useState(false);
  const [focused,setFocused]=useState(false);
  const pen=icon==="Highlighter";
  const color=active?(pen?"#382600":c.accentForeground):c.foreground;
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{selected:active,disabled,busy}} disabled={disabled} onPress={run}
    onHoverIn={()=>setOver(true)} onHoverOut={()=>setOver(false)}
    onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
    style={({pressed})=>({height:inMenu?40:size,width:inMenu?"100%":size,flexDirection:"row",
      paddingHorizontal:inMenu?12:0,gap:inMenu?10:0,alignItems:"center",justifyContent:inMenu?"flex-start":"center",
      borderRadius:6,opacity:disabled&&!busy?0.4:1,
      backgroundColor:active?(pen?"#ffe081":c.accent):pressed||focused||over?c.border:"transparent"})}>
    <View style={{alignItems:"center",justifyContent:"center",width:20,height:22}}>
      {busy?<ActivityIndicator size="small" color={color}/>:!!icon&&<Icon name={icon} size={pen?17:18} color={color}/>}
      {pen&&<View style={{width:17,height:2,marginTop:1,borderRadius:1,backgroundColor:active?"#946000":"#efbc3c"}}/>}
    </View>
    {inMenu&&<Text numberOfLines={1} style={{flex:1,fontSize:13,color}}>{label}</Text>}
  </Pressable>;
}

function PageNumber({current,pages,go,c,fieldWidth,total}:{current:number;pages:number;go:Props["go"];c:Colors;fieldWidth:number;total:boolean}){
  const [draft,setDraft]=useState<string|null>(null);
  const input=useRef<TextInput>(null);
  const cancelled=useRef(false);
  useEffect(()=>bindEscape(input.current,()=>{
    cancelled.current=true;
    input.current?.blur();
  }),[]);
  function finish(){
    setDraft(null);
    if(cancelled.current||draft===null||!/^\d+$/.test(draft))return;
    const n=Number(draft);
    if(n>=1&&n<=pages&&n!==current+1)go(n-1);
  }
  const t=useT();
  return <View style={{flexDirection:"row",alignItems:"center",direction:"ltr"}}>
    <TextInput ref={input} accessibilityLabel={t("pageInput")} value={draft??String(current+1)}
      keyboardType={Platform.OS==="ios"?"numbers-and-punctuation":"numeric"} returnKeyType="go" selectTextOnFocus
      onFocus={()=>{cancelled.current=false}} onChangeText={setDraft}
      onSubmitEditing={()=>input.current?.blur()} onBlur={finish}
      style={{width:fieldWidth,height:28,textAlign:"right",fontSize:13,color:c.foreground,
        borderWidth:1,borderColor:draft!==null?c.accent:c.foregroundMuted,borderRadius:7,
        backgroundColor:c.surface1,paddingHorizontal:fieldWidth<48?3:5,paddingVertical:0}}/>
    {total&&<Text numberOfLines={1} adjustsFontSizeToFit style={{marginLeft:6,maxWidth:42,color:c.foreground,fontSize:13}}>/ {pages}</Text>}
  </View>;
}

export function Toolbar(p:Props){
  const {c,width,current,pages,zoom,fit,menu,setMenu,panel,setPanel,landscapePhone}=p;
  const t=useT();
  const root=useRef<View>(null);
  const popup=useRef<View>(null);
  useEffect(()=>{
    if(!menu)return;
    const close=()=>setMenu(null);
    const headerKeys=bindEscape(root.current,close),menuKeys=bindEscape(popup.current,close);
    return ()=>{headerKeys?.();menuKeys?.();};
  },[menu,setMenu]);
  const web=Platform.OS==="web";
  const cell=web&&width>=600?34:40;
  const height=cell+5;
  const wide=width>=680;
  const multiple=pages>1;
  const arrows=multiple&&width>=600;
  const sidebar=width>=440;
  const marker=width>=360||(!multiple&&width>=300);
  const download=width>=480;
  const print=web&&width>=740;
  const rotate=width>=840;
  const steps=width>=300;
  const pad=width>=680?7:4;
  const fieldWidth=width>=600?48:40;
  const showFit=width>=640;
  const pill=showFit?Math.max(132,Math.min(204,Math.floor(width*.16))):width>=350?62:50;
  const zoomWidth=pill+(steps?2*cell+1:0)+(showFit?3:0);
  const showTotal=width>=440||width-2*pad-zoomWidth-fieldWidth-cell*(marker?4:3)>=18+8*String(pages).length;
  const caption=zoom===1&&showFit?t(fit==="width"?"fitWidth":"fitPage"):Math.round(zoom*100)+"%";
  const divider=<View style={{height:19,width:1,backgroundColor:c.border}}/>;
  function action(icon:string,label:string,run:()=>void,options:Partial<Action>={}):Action{
    return {icon,label,run:()=>{setMenu(null);run();},...options};
  }
  const draw=(item:Action,inMenu=false)=><Tool key={item.icon||item.label} action={item} c={c} size={cell} inMenu={inMenu}/>;
  const minus=action("Minus",t("zoomOut"),()=>p.step(-1),{disabled:zoom<=MIN_ZOOM});
  const plus=action("Plus",t("zoomIn"),()=>p.step(1),{disabled:zoom>=MAX_ZOOM});
  const enter=action("Maximize",t("enter"),p.enter,{disabled:p.downloading});
  const pen=action("Highlighter",t("highlight"),p.highlight,{active:p.marker});
  const turn=action("RotateCw",t("rotateLabel"),p.rotate);
  const save=action("Download",t("download"),p.download,{busy:p.downloading});
  const printer=action("Printer",t("print"),p.print,{busy:p.printing});
  const more=menu==="more";
  const options=menu==="zoom";
  const popupWidth=Math.min(Math.max(0,width-8),more?252:238);
  return <>
    <View ref={root} testID="pdf-toolbar" accessibilityLabel={t("toolbar",{page:current+1,total:pages})}
      style={{height,flexDirection:"row",alignItems:"center",paddingHorizontal:pad,
        backgroundColor:c.surface0,borderBottomWidth:1,borderColor:c.border}}>
      <View style={{flexDirection:"row",alignItems:"center",...(wide?{flex:1}:{})}}>
        {sidebar&&draw(action("PanelLeft",t("sidebar"),p.toggleSidebar,{active:!!panel}))}
        {arrows&&<>
          <View style={{width:wide?Math.min(96,Math.max(0,width*.09-60)):0}}/>
          {draw(action("ChevronUp",t("previousPage"),()=>p.go(current-1),{disabled:current===0}))}
          {divider}
          {draw(action("ChevronDown",t("nextPage"),()=>p.go(current+1),{disabled:current>=pages-1}))}
        </>}
        {multiple&&<PageNumber current={current} pages={pages} c={c} go={p.go} fieldWidth={fieldWidth} total={showTotal}/>}
      </View>
      {!wide&&<View style={{flex:1}}/>}
      <View style={{flexDirection:"row",alignItems:"center"}}>
        {steps&&<>{draw(minus)}{divider}{draw(plus)}</>}
        <Pressable accessibilityRole="button" accessibilityLabel={t("zoomOptions")} accessibilityState={{expanded:options}}
          onPress={()=>setMenu(options?null:"zoom")}
          style={({pressed})=>({width:pill,height:30,marginLeft:showFit?3:0,borderWidth:1,borderRadius:15,
            borderColor:options?c.accent:c.foregroundMuted,backgroundColor:pressed?c.border:c.surface1,
            flexDirection:"row",justifyContent:"center",alignItems:"center",paddingHorizontal:showFit?10:2})}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{flexShrink:1,fontSize:showFit?13:pill>=62?12:11,fontWeight:"600",color:c.foreground}}>{caption}</Text>
          {showFit&&<View style={{flex:1}}/>}
          <Icon name={options?"ChevronUp":"ChevronDown"} size={showFit?16:pill>=62?12:10} color={c.foreground}/>
        </Pressable>
        {landscapePhone&&draw(enter)}
      </View>
      {!wide&&<View style={{flex:1}}/>}
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"flex-end",...(wide?{flex:1}:{})}}>
        {draw(action("Search",t("find"),p.find,{active:p.searching}))}
        {marker&&draw(pen)}
        {rotate&&draw(turn)}
        {wide&&divider}
        {print&&draw(printer)}
        {download&&draw(save)}
        {!landscapePhone&&draw(enter)}
        {wide&&divider}
        {draw(action("ChevronsRight",t("more"),()=>setMenu(more?null:"more"),{active:more||(!marker&&p.marker)}))}
      </View>
    </View>
    {menu&&<View ref={popup} onAccessibilityEscape={()=>setMenu(null)}
      style={{position:"absolute",top:height,left:0,right:0,bottom:0,zIndex:30,padding:4,alignItems:more?"flex-end":"center"}}>
      <Pressable accessible={false} onPress={()=>setMenu(null)} style={{position:"absolute",left:0,top:0,right:0,bottom:0}}/>
      <ScrollView key={menu} keyboardShouldPersistTaps="handled" style={{flexGrow:0,width:popupWidth,backgroundColor:c.surface0,
        borderRadius:10,borderWidth:1,borderColor:c.border}} contentContainerStyle={{padding:4}}>
        {more?<>{draw(action("List",t("contents"),()=>setPanel("contents")),true)}
          {draw(action("LayoutGrid",t("thumbnails"),()=>setPanel("thumbnails")),true)}
          {draw(action("Text",t("readText"),()=>setPanel("text")),true)}
          {!marker&&draw(pen,true)}
          {!rotate&&draw(turn,true)}
          {!print&&web&&draw(printer,true)}
          {!download&&draw(save,true)}
          {draw(action("RefreshCw",t("reload"),p.reload),true)}
        </>:<>
          {!steps&&<>{draw(minus,true)}{draw(plus,true)}</>}
          {draw(action("MoveHorizontal",t("fitWidthLabel"),()=>p.scale("width",1),{active:zoom===1&&fit==="width"}),true)}
          {draw(action("Scan",t("fitWhole"),()=>p.scale("page",1),{active:zoom===1&&fit==="page"}),true)}
          <View style={{height:1,backgroundColor:c.border,margin:4}}/>
          {[50,75,100,125,150,175,200].map(percent=>
            draw(action("",percent+"%",()=>p.scale(fit,percent/100),{active:zoom!==1&&Math.round(zoom*100)===percent}),true))}
        </>}
      </ScrollView>
    </View>}
  </>;
}
