import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PluginTranslationProvider, PluginTranslationRuntime } from "@getpaseo/plugin/client/host";
import { PdfReader } from "../../client/reader";
import { PdfReader as Baseline } from "../../client/.reader-baseline";

const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
const colors={surface0:"#15171a",surface1:"#202327",border:"#454b53",foreground:"#f5f7fa",foregroundMuted:"#aab1bc",accent:"#426ed6",accentForeground:"#fff",statusDanger:"#ef7171"};
const file={url:async()=> (window as any).mobileFileUrl(),name:"図 1.pdf",path:"fixture.pdf",readBytes:async()=>{
  const r=await fetch("/original.pdf");
  if(!r.ok)throw Error("Read failed");
  return new Uint8Array(await r.arrayBuffer());
},watch:()=>()=>{}};
const tab={state:(window as any).restoredTab,setState:(state:unknown)=>{(window as any).readingState=state;}};
const Reader=location.search.includes("baseline=1")?Baseline:PdfReader;
let locale="en";
const listeners=new Set<()=>void>();
const runtime=new PluginTranslationRuntime({
  getLocale:()=>locale,
  subscribe(listener){listeners.add(listener);return ()=>{listeners.delete(listener)};}
});
(window as any).setPaseoLocale=(next:string)=>{
  locale=next;
  for(const listener of listeners)listener();
};
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <div id="host-panel" style={{display:"flex",width:"min(650px, 94vw)",height:"70vh",overflow:"hidden",border:"1px solid #555"}}>
      <PluginTranslationProvider runtime={runtime}>
        <Reader {...({file,workspaceId:"test",theme:{colors},tab} as any)}/>
      </PluginTranslationProvider>
    </div>
  </QueryClientProvider>
);
