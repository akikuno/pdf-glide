import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {View,Platform,type GestureResponderEvent} from "react-native";
import {bindPinch} from "./web";

type Center={x:number;y:number};
type Gesture={center:Center;distance:number;zoom:number};
type Props={width:number;height:number;zoom:number;children:ReactNode;
  commit:(zoom:number,center:Center)=>void};

// Scale the visible raster during a gesture. Only request a new resolution on release.
export function PinchViewport({width,height,zoom,children,commit}:Props){
  const view=useRef<View>(null);
  const gesture=useRef<Gesture|null>(null);
  const [preview,setPreview]=useState<Gesture|null>(null);
  const latest=useRef(commit);
  latest.current=commit;
  const update=useCallback((distance:number,x:number,y:number)=>{
    if(!gesture.current){
      if(distance<8)return;
      gesture.current={distance,center:{x,y},zoom};
      return;
    }
    const g=gesture.current;
    const next=Math.min(2.5,Math.max(1,Math.round(zoom*distance/g.distance*100)/100));
    if(next!==g.zoom){
      gesture.current={...g,zoom:next};
      setPreview(gesture.current);
    }
  },[zoom]);
  const finish=useCallback((cancel:boolean)=>{
    const g=gesture.current;
    gesture.current=null;
    setPreview(null);
    if(g&&!cancel&&g.zoom!==zoom)latest.current(g.zoom,g.center);
  },[zoom]);
  const origin=useRef({x:0,y:0});
  const measure=useCallback(()=>view.current?.measureInWindow((x,y)=>{origin.current={x,y};}),[]);
  useEffect(()=>{
    finish(true);
    return bindPinch(view.current,update,finish);
  },[update,finish,width,height]);
  function nativeMove(e:GestureResponderEvent){
    const touches=e.nativeEvent.touches;
    if(touches.length!==2){finish(touches.length>2);return;}
    const [a,b]=touches;
    update(Math.hypot(a.pageX-b.pageX,a.pageY-b.pageY),
      (a.pageX+b.pageX)/2-origin.current.x,(a.pageY+b.pageY)/2-origin.current.y);
  }
  const capture=(e:GestureResponderEvent)=>e.nativeEvent.touches.length===2;
  const responders=Platform.OS==="web"?{}:{
    onLayout:measure,onStartShouldSetResponderCapture:capture,onMoveShouldSetResponderCapture:capture,
    onResponderGrant:nativeMove,onResponderMove:nativeMove,
    // End also fires on cancellation. Only release commits the gesture.
    onResponderRelease:()=>finish(false),
    onResponderTerminate:()=>finish(true),onResponderTerminationRequest:()=>!gesture.current,
  };
  const scale=preview?preview.zoom/zoom:1;
  return <View ref={view} collapsable={false} {...responders} style={{flex:1,minHeight:0,overflow:"hidden"}}>
    <View style={{flex:1,minHeight:0,transform:preview?[
      {translateX:(preview.center.x-width/2)*(1-scale)},
      {translateY:(preview.center.y-height/2)*(1-scale)},{scale}
    ]:undefined}}>
      {children}
    </View>
  </View>;
}
