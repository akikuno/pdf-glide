import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {View,Platform,type GestureResponderEvent} from "react-native";
import {clampZoom,MIN_ZOOM,MAX_ZOOM} from "./zoom";
import {useSelection} from "./highlights";
import {bindPinch} from "./web";

type Center={x:number;y:number};
type Gesture={center:Center;end:Center;distance:number;zoom:number};
type Props={fullscreen:boolean;width:number;height:number;zoom:number;children:ReactNode;
  onActive:(value:boolean)=>void;commit:(zoom:number,center:Center,end:Center)=>void};

// Scale the visible raster during a gesture. Only request a new resolution on release.
export function PinchViewport({fullscreen,width,height,zoom,children,commit,onActive}:Props){
  const view=useRef<View>(null);
  const gesture=useRef<Gesture|null>(null);
  const [preview,setPreview]=useState<Gesture|null>(null);
  const latest=useRef(commit);
  latest.current=commit;
  const update=useCallback((distance:number,x:number,y:number)=>{
    if(!gesture.current){
      if(distance<8)return;
      gesture.current={distance,center:{x,y},end:{x,y},zoom};
      onActive(true);
      return;
    }
    const g=gesture.current;
    if(distance<2)return;
    const raw=zoom*distance/g.distance;
    const next=clampZoom(raw);
    // At a limit a small reverse motion must zoom immediately, even if
    // the user pinched much farther than the supported range.
    if(raw<MIN_ZOOM||raw>MAX_ZOOM)g.distance=zoom*distance/next;
    if(next!==g.zoom||x!==g.end.x||y!==g.end.y){
      gesture.current={...g,end:{x,y},zoom:next};
      setPreview(gesture.current);
    }
  },[zoom,onActive]);
  const finish=useCallback((cancel:boolean)=>{
    const g=gesture.current;
    gesture.current=null;
    setPreview(null);
    if(g)onActive(false);
    if(g&&!cancel&&(g.zoom!==zoom||Math.hypot(g.center.x-g.end.x,g.center.y-g.end.y)>2))latest.current(g.zoom,g.center,g.end);
  },[zoom,onActive]);
  const origin=useRef({x:0,y:0});
  const measure=useCallback(()=>view.current?.measureInWindow((x,y)=>{origin.current={x,y};}),[]);
  useEffect(()=>{
    finish(true);
    return bindPinch(view.current,update,finish);
  },[update,finish,width,height]);
  function nativeMove(e:GestureResponderEvent){
    const touches=e.nativeEvent.touches;
    if(touches.length!==2){finish(false);return;}
    const [a,b]=touches;
    update(Math.hypot(a.pageX-b.pageX,a.pageY-b.pageY),
      (a.pageX+b.pageX)/2-origin.current.x,(a.pageY+b.pageY)/2-origin.current.y);
  }
  const capture=(e:GestureResponderEvent)=>e.nativeEvent.touches.length===2;
  const responders=Platform.OS==="web"?{}:{
    onStartShouldSetResponderCapture:capture,onMoveShouldSetResponderCapture:capture,
    onResponderGrant:(e:GestureResponderEvent)=>{nativeMove(e);return true;},onResponderMove:nativeMove,onResponderStart:nativeMove,
    // The last finger can lift much later than the first. Finish only once.
    onResponderRelease:()=>finish(false),
    onResponderTerminate:()=>finish(true),onResponderTerminationRequest:()=>!gesture.current,
  };
  // Keep browser page zoom out of the reader, including blank margins.
  // Single-finger panning still belongs to the nested scroll views.
  const touchStyle=Platform.OS==="web"?{touchAction:"pan-x pan-y"} as import("react-native").ViewStyle:{};
  const {selected}=useSelection();
  const tap=useRef<(Center&{time:number})|null>(null);
  const previousTap=useRef<typeof tap.current>(null);
  function resetTap(){tap.current=previousTap.current=null;}
  function beginTap(e:GestureResponderEvent){
    const points=e.nativeEvent.touches;
    if(Platform.OS!=="web"&&points.length>=2)nativeMove(e);
    if(!fullscreen||selected||points.length!==1){resetTap();return;}
    tap.current={x:points[0].pageX,y:points[0].pageY,time:Date.now()};
  }
  function moveTap(e:GestureResponderEvent){
    if(Platform.OS!=="web"&&capture(e))nativeMove(e);
    const p=e.nativeEvent.touches[0],a=tap.current;
    if(a&&(!p||Math.hypot(p.pageX-a.x,p.pageY-a.y)>9))resetTap();
  }
  function endTap(e:GestureResponderEvent){
    if(e.nativeEvent.touches.length<2)finish(false);
    const a=tap.current,b=previousTap.current;
    if(!a||selected||e.nativeEvent.touches.length||Date.now()-a.time>240){resetTap();return;}
    tap.current=null;
    previousTap.current=a;
    if(!b||a.time-b.time>340||Math.hypot(a.x-b.x,a.y-b.y)>30)return;
    resetTap();
    const point={x:a.x-origin.current.x,y:a.y-origin.current.y};
    latest.current(zoom===1?1.5:1,point,point);
  }
  const scale=preview?preview.zoom/zoom:1;
  return <View ref={view} collapsable={false} {...responders} onLayout={measure}
    onTouchStart={beginTap} onTouchMove={moveTap} onTouchEnd={endTap}
    onTouchCancel={()=>{resetTap();finish(true);}} style={[{flex:1,minHeight:0,overflow:"hidden"},touchStyle]}>
    <View style={{flex:1,minHeight:0,transform:preview?[
      {translateX:preview.end.x-preview.center.x+(preview.center.x-width/2)*(1-scale)},
      {translateY:preview.end.y-preview.center.y+(preview.center.y-height/2)*(1-scale)},{scale}
    ]:undefined}}>
      {children}
    </View>
  </View>;
}
