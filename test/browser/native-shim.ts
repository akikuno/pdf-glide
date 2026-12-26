// Browser-only simulation. Native platform exports are not modified.
export * from "react-native-web";
import {createElement} from "react";
import { Image as WebImage, Platform as WebPlatform, StatusBar as WebStatusBar } from "react-native-web";
const params=new URLSearchParams(window.location.search);
const android=params.has("android");
export const Share={share:(data:unknown)=>(window as any).nativeShare(data)};
export const Platform = android ? { ...WebPlatform, OS: "android" } : params.has("ios") ? {...WebPlatform,OS:"ios"} : WebPlatform;
// Simulate a failure confined to the optional high-resolution image component.
export const Image=params.has("failDetail")?function TestImage(props:any){
  if(props.testID==="pdf-detail"){
    (window as any).detailFault=true;
    throw new TypeError("Cannot read property 'id' of undefined");
  }
  return createElement(WebImage,props);
}:params.has("measureScroll")?function CountedImage(props:any){
  if(props.accessibilityLabel==="PDF page 1"){
    const w=window as any;
    w.firstPageRenders=(w.firstPageRenders??0)+1;
  }
  return createElement(WebImage,props);
}:WebImage;
export const StatusBar = android ? { currentHeight: 36 } : WebStatusBar;
