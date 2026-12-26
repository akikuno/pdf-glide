import { useRecovery, pdfChanged } from "./recovery";
import {useRpc} from "@getpaseo/plugin/client";
import {useQueryClient} from "@tanstack/react-query";
import {Component,memo,useContext,useLayoutEffect,useMemo,useRef,useState} from "react";
import {Image,PixelRatio,View} from "react-native";
import {tileRpc} from "../shared/rpc";
import {MAX_EDGE,TILE_SIZE,tileBounds} from "../shared/tiles";
import {PageViewport} from "./viewport";

type Props={
  source:{workspaceId:string;path:string;revision:string};index:number;rotation:number;
  width:number;height:number;previewWidth:number;enabled:boolean;
};
type Sources=Record<string,string>;

// Detail is optional. Keep failures here out of the host's file-panel boundary.
class DetailBoundary extends Component<{children:import("react").ReactNode}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?null:this.props.children;}
}

export function Detail(props:Props){
  const {workspaceId,path,revision}=props.source;
  // Tile coordinates are local to a single document revision.
  return <DetailBoundary key={workspaceId+"\0"+path+"\0"+revision}><VisibleDetail {...props}/></DetailBoundary>;
}

function VisibleDetail({width,height,previewWidth,...props}:Props){
  const {x,y,visibleWidth,visibleHeight}=useContext(PageViewport);
  const scale=Math.min(Math.max(2,Math.min(4,PixelRatio.get())),MAX_EDGE/Math.max(width,height),
    Math.sqrt(10000000/(Math.min(width,visibleWidth)*Math.min(height,visibleHeight))));
  const fullWidth=Math.max(1,Math.round(width*scale)),fullHeight=Math.max(1,Math.round(height*scale));
  if(fullWidth<=previewWidth*1.03)return null;
  const sx=fullWidth/width,sy=fullHeight/height;
  const firstCol=Math.floor(Math.max(0,x)*sx/TILE_SIZE);
  const lastCol=Math.ceil(Math.min(fullWidth,(x+visibleWidth)*sx)/TILE_SIZE)-1;
  const firstRow=Math.floor(Math.max(0,y)*sy/TILE_SIZE);
  const lastRow=Math.ceil(Math.min(fullHeight,(y+visibleHeight)*sy)/TILE_SIZE)-1;
  return <DetailGrid {...props} fullWidth={fullWidth} fullHeight={fullHeight} sx={sx} sy={sy}
    firstCol={firstCol} lastCol={lastCol} firstRow={firstRow} lastRow={lastRow}/>;
}

type GridProps=Pick<Props,"source"|"index"|"rotation"|"enabled">&{
  fullWidth:number;fullHeight:number;sx:number;sy:number;
  firstCol:number;lastCol:number;firstRow:number;lastRow:number;
};

// Scrolls within the same grid leave all image nodes untouched.
const DetailGrid=memo(function DetailGrid({source,index,rotation,enabled,fullWidth,fullHeight,sx,sy,firstCol,lastCol,firstRow,lastRow}:GridProps){
  const render=useRpc(tileRpc);
  const recovery=useRecovery();
  const rpc=useRef(render);
  rpc.current=render;
  const cache=useQueryClient();
  const {workspaceId,path,revision}=source;
  const retained=useRef<Sources>({});
  const [sources,setSources]=useState(retained.current);
  const tiles=useMemo(()=>{
    const result=[];
    for(let row=firstRow;row<=lastRow;row++)for(let col=firstCol;col<=lastCol;col++){
      const tile={fullWidth,fullHeight,row,col};
      const key=[index,rotation,fullWidth,fullHeight,row,col].join("/");
      const distance=Math.abs(row-(firstRow+lastRow)/2)+Math.abs(col-(firstCol+lastCol)/2);
      result.push({tile,key,distance,bounds:tileBounds(tile)});
    }
    return result.sort((a,b)=>a.distance-b.distance);
  },[index,rotation,fullWidth,fullHeight,firstRow,lastRow,firstCol,lastCol]);
  useLayoutEffect(()=>{
    let stopped=false;
    // Keep a snapshot for the next grid even if React batches image updates.
    // A displayed URI can outlive the query cache. Only fetch missing tiles.
    function publish(next:Sources){
      retained.current=next;
      setSources(next);
    }
    const keep:Sources={};
    const missing=tiles.filter(({key})=>{
      const uri=retained.current[key];
      if(uri)keep[key]=uri;
      return !uri;
    });
    if(Object.keys(keep).length<Object.keys(retained.current).length)publish(keep);
    // Pause requests during a fling without losing the overlapping images.
    if(!enabled||!missing.length)return;
    async function refine(){
      for(const {tile,key} of missing){
        if(stopped)return;
        try{
          const image=await cache.fetchQuery({
            queryKey:["pdf-reader.tile",workspaceId,path,revision,key],retry:false,gcTime:2500,staleTime:Infinity,
            queryFn:()=>rpc.current({workspaceId,path,revision,page:index,rotation,...tile})
          });
          if(stopped)return;
          if(!image?.data||!image.mimeType)continue;
          publish({...retained.current,[key]:`data:${image.mimeType};base64,${image.data}`});
        }catch(error){
          if(stopped)return;
          if(pdfChanged(error)){recovery.changed();return;}
          // Leave the preview visible at this coordinate and finish the others.
          continue;
        }
      }
    }
    const timer=setTimeout(()=>void refine(),160);
    return ()=>{stopped=true;clearTimeout(timer);};
  },[workspaceId,path,revision,index,rotation,tiles,cache,enabled,recovery]);
  return <>{tiles.map(({key,bounds})=>sources[key]?
    <TileImage key={key} {...bounds} sx={sx} sy={sy} uri={sources[key]}/>:null)}</>;
});

const TileImage=memo(function TileImage({sx,sy,uri,...b}:ReturnType<typeof tileBounds>&{sx:number;sy:number;uri:string}){
  return <View pointerEvents="none" style={{position:"absolute",overflow:"hidden",left:b.left/sx,top:b.top/sy,width:Math.min(TILE_SIZE,b.fullWidth-b.left)/sx,height:Math.min(TILE_SIZE,b.fullHeight-b.top)/sy}}>
    <Image testID="pdf-detail" accessible={false} source={{uri}} resizeMode="stretch" style={{position:"absolute",left:(b.x-b.left)/sx,top:(b.y-b.top)/sy,width:b.width/sx,height:b.height/sy}}/>
  </View>;
});
