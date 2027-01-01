import { useCallback } from "react";
// Keep Paseo's real locale subscription, fallback and interpolation.
export { defineTranslations, useTranslation } from "@getpaseo/plugin/client";
export const defineRpc=(rpc:any)=>rpc;
export function useRpc(rpc:{name:string}){
  return useCallback(async(input:any)=>{
    const r=await fetch("/rpc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:rpc.name,input})});
    if(!r.ok)throw Error(await r.text());
    return r.json();
  },[rpc.name]);
}
export { FlatList, ScrollView } from "react-native";
export const copyText=async(text:string)=>{await navigator.clipboard.writeText(text);};

export const Icon=({name}:{name:string})=>name==="Search"?"⌕":name==="Highlighter"?"✎":"□";
