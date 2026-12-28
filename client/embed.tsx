import type {ComponentType} from "react";
import type {PluginClientContext,PluginFilePanelProps} from "@getpaseo/plugin/client";
import {openRpc} from "../shared/rpc";
import {PdfReader,type ReaderFile} from "./reader";
import {OwnRpc} from "./rpc";

// Other plugins find the reader here. Each connected host adds its own entry.
// Keep the key, find() and the props compatible with released plugins.
const KEY=Symbol.for("paseo-pdf-reader.embed");

export type EmbeddedReaderProps={
  workspaceId:string;
  /** Absolute, or relative to the workspace's directory. The same value as given to find(). */
  path:string;
  theme:PluginFilePanelProps["theme"];
  /** The original file, for downloading and printing. Keep its identity stable. */
  readBytes:()=>Promise<Uint8Array>;
};
export type EmbeddedReader={
  /** The reader, or null when this host cannot open the PDF: another host's workspace, a password, a size limit. */
  find(pdf:{workspaceId:string;path:string}):Promise<ComponentType<EmbeddedReaderProps>|null>;
};

export function offerReader(client:PluginClientContext){
  const rpc=client.rpc;
  const files=new WeakMap<EmbeddedReaderProps["readBytes"],ReaderFile>();
  function fileFor(path:string,readBytes:EmbeddedReaderProps["readBytes"]){
    let file=files.get(readBytes);
    if(!file||file.path!==path)files.set(readBytes,file={
      path,name:path.split(/[/\\]/).pop()!,readBytes,
      // The caller reloads by mounting the reader again.
      watch:()=>()=>{},
      url:()=>Promise.reject(new Error("Open the PDF in its workspace to share it.")),
    });
    return file;
  }
  function Embedded({workspaceId,path,theme,readBytes}:EmbeddedReaderProps){
    return <OwnRpc.Provider value={rpc}>
      <PdfReader file={fileFor(path,readBytes)} workspaceId={workspaceId} theme={theme}/>
    </OwnRpc.Provider>;
  }
  const entry:EmbeddedReader={
    find:({workspaceId,path})=>rpc(openRpc,{workspaceId,path}).then(()=>Embedded,()=>null),
  };
  const shared=globalThis as unknown as Record<symbol,Set<EmbeddedReader>|undefined>;
  const entries=shared[KEY]??=new Set();
  entries.add(entry);
  return ()=>{entries.delete(entry);};
}
