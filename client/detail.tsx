import {useRpc} from "@getpaseo/plugin/client";
import {useQueryClient} from "@tanstack/react-query";
import {memo,useEffect,useMemo,useRef,useState} from "react";
import {Image,PixelRatio,View} from "react-native";
import {tileRpc} from "../shared/rpc";
import {MAX_EDGE,TILE_SIZE,tileBounds} from "../shared/tiles";

type Props={
  source:{workspaceId:string;path:string;revision:string};index:number;rotation:number;
  width:number;height:number;previewWidth:number;
  x:number;y:number;visibleWidth:number;visibleHeight:number;
};
type Patch={id:string;uri:string;bounds:ReturnType<typeof tileBounds>};

// The preview stays underneath. Keep overlapping tiles while scrolling, and
// stop queuing work for the old viewport as soon as its grid changes.
export const Detail=memo(function Detail({source,index,rotation,width,height,previewWidth,x,y,visibleWidth,visibleHeight}:Props){
  const render=useRpc(tileRpc);
  const rpc=useRef(render);
  rpc.current=render;
  const cache=useQueryClient();
  const {workspaceId,path,revision}=source;
  const [patches,setPatches]=useState<Patch[]>([]);
  const scale=Math.min(Math.max(2,Math.min(4,PixelRatio.get())),MAX_EDGE/Math.max(width,height),
    Math.sqrt(10000000/(Math.min(width,visibleWidth)*Math.min(height,visibleHeight))));
  const fullWidth=Math.max(1,Math.round(width*scale)),fullHeight=Math.max(1,Math.round(height*scale));
  const sx=fullWidth/width,sy=fullHeight/height;
  const firstCol=Math.floor(Math.max(0,x)*sx/TILE_SIZE);
  const lastCol=Math.ceil(Math.min(fullWidth,(x+visibleWidth)*sx)/TILE_SIZE)-1;
  const firstRow=Math.floor(Math.max(0,y)*sy/TILE_SIZE);
  const lastRow=Math.ceil(Math.min(fullHeight,(y+visibleHeight)*sy)/TILE_SIZE)-1;
  const needed=fullWidth>previewWidth*1.03;
  const tiles=useMemo(()=>{
    const result=[];
    if(needed)for(let row=firstRow;row<=lastRow;row++)for(let col=firstCol;col<=lastCol;col++){
      const tile={fullWidth,fullHeight,row,col};
      const id=[index,rotation,fullWidth,fullHeight,row,col].join("/");
      const distance=Math.abs(row-(firstRow+lastRow)/2)+Math.abs(col-(firstCol+lastCol)/2);
      result.push({tile,id,distance});
    }
    return result.sort((a,b)=>a.distance-b.distance);
  },[index,rotation,fullWidth,fullHeight,firstRow,lastRow,firstCol,lastCol,needed]);
  useEffect(()=>{
    let stopped=false;
    setPatches(previous=>previous.length?previous.filter(p=>tiles.some(t=>t.id===p.id)):previous);
    if(!tiles.length)return;
    async function refine(){
      for(const {tile,id} of tiles){
        if(stopped)return;
        try{
          const image=await cache.fetchQuery({
            queryKey:["pdf-reader.tile",workspaceId,path,revision,id],retry:false,gcTime:2500,staleTime:Infinity,
            queryFn:()=>rpc.current({workspaceId,path,revision,page:index,rotation,...tile})
          });
          if(stopped)return;
          const patch={id,bounds:tileBounds(tile),uri:`data:${image.mimeType};base64,${image.data}`};
          setPatches(prev=>prev.some(p=>p.id===id)?prev:[...prev,patch]);
        }catch{
          // A failed enhancement must never obscure the working preview.
          return;
        }
      }
    }
    const timer=setTimeout(()=>void refine(),160);
    return ()=>{stopped=true;clearTimeout(timer);};
  },[workspaceId,path,revision,index,rotation,tiles,cache]);
  return <>{patches.map(({id,bounds:b,uri})=>tiles.some(t=>t.id===id)?
    <View key={id} pointerEvents="none" style={{position:"absolute",overflow:"hidden",left:b.left/sx,top:b.top/sy,width:Math.min(TILE_SIZE,b.fullWidth-b.left)/sx,height:Math.min(TILE_SIZE,b.fullHeight-b.top)/sy}}>
      <Image testID="pdf-detail" accessible={false} source={{uri}} resizeMode="stretch" style={{position:"absolute",left:(b.x-b.left)/sx,top:(b.y-b.top)/sy,width:b.width/sx,height:b.height/sy}}/>
    </View>:null)}</>;
});
