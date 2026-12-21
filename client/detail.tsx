import {useRpc} from "@getpaseo/plugin/client";
import {useQueryClient} from "@tanstack/react-query";
import {Component,memo,useEffect,useMemo,useRef,useState} from "react";
import {Image,PixelRatio,View} from "react-native";
import {tileRpc} from "../shared/rpc";
import {MAX_EDGE,TILE_SIZE,tileBounds} from "../shared/tiles";

type Props={
  source:{workspaceId:string;path:string;revision:string};index:number;rotation:number;
  width:number;height:number;previewWidth:number;
  x:number;y:number;visibleWidth:number;visibleHeight:number;
};
type Sources=Record<string,string>;

// Detail is optional. Keep failures here out of the host's file-panel boundary.
class DetailBoundary extends Component<{children:import("react").ReactNode}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?null:this.props.children;}
}

export function Detail(props:Props){
  return <DetailBoundary><DetailGrid {...props}/></DetailBoundary>;
}

// The preview stays underneath. Keep overlapping tiles while scrolling, and
// stop queuing work for the old viewport as soon as its grid changes.
const DetailGrid=memo(function DetailGrid({source,index,rotation,width,height,previewWidth,x,y,visibleWidth,visibleHeight}:Props){
  const render=useRpc(tileRpc);
  const rpc=useRef(render);
  rpc.current=render;
  const cache=useQueryClient();
  const {workspaceId,path,revision}=source;
  const [sources,setSources]=useState<Sources>({});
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
      const key=[index,rotation,fullWidth,fullHeight,row,col].join("/");
      const distance=Math.abs(row-(firstRow+lastRow)/2)+Math.abs(col-(firstCol+lastCol)/2);
      result.push({tile,key,distance,bounds:tileBounds(tile)});
    }
    return result.sort((a,b)=>a.distance-b.distance);
  },[index,rotation,fullWidth,fullHeight,firstRow,lastRow,firstCol,lastCol,needed]);
  useEffect(()=>{
    let stopped=false;
    // The current grid owns geometry. Async results supply only the URI for a
    // coordinate, never a second array whose entries must match the grid.
    setSources(old=>{
      const keep:Sources={};
      for(const {key} of tiles)if(old[key])keep[key]=old[key];
      return keep;
    });
    if(!tiles.length)return;
    function publish(key:string,uri:string){
      setSources(old=>old[key]===uri?old:{...old,[key]:uri});
    }
    async function refine(){
      for(const {tile,key} of tiles){
        if(stopped)return;
        try{
          const image=await cache.fetchQuery({
            queryKey:["pdf-reader.tile",workspaceId,path,revision,key],retry:false,gcTime:2500,staleTime:Infinity,
            queryFn:()=>rpc.current({workspaceId,path,revision,page:index,rotation,...tile})
          });
          if(stopped)return;
          if(!image?.data||!image.mimeType)continue;
          publish(key,`data:${image.mimeType};base64,${image.data}`);
        }catch{
          // A failed enhancement must never obscure the working preview.
          return;
        }
      }
    }
    const timer=setTimeout(()=>void refine(),160);
    return ()=>{stopped=true;clearTimeout(timer);};
  },[workspaceId,path,revision,index,rotation,tiles,cache]);
  return <>{tiles.map(({key,bounds:b})=>sources[key]?
    <View key={key} pointerEvents="none" style={{position:"absolute",overflow:"hidden",left:b.left/sx,top:b.top/sy,width:Math.min(TILE_SIZE,b.fullWidth-b.left)/sx,height:Math.min(TILE_SIZE,b.fullHeight-b.top)/sy}}>
      <Image testID="pdf-detail" accessible={false} source={{uri:sources[key]}} resizeMode="stretch" style={{position:"absolute",left:(b.x-b.left)/sx,top:(b.y-b.top)/sy,width:b.width/sx,height:b.height/sy}}/>
    </View>:null)}</>;
});
