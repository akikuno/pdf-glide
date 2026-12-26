import {Platform,Share} from "react-native";

type Sharing = {
  shareAsync(uri:string, options:{mimeType:string;UTI:string;dialogTitle:string}):Promise<void>;
};

// Paseo owns the cached file. Never share the daemon's path or send a file://
// string as text. ExpoSharing grants the receiving Android app read access.
export async function sharePdf(file:{name:string;url():Promise<string>},active:()=>boolean){
  const uri=await file.url();
  if(!active())return;
  if(!/^file:\/\/\/[^?#]+\.pdf$/i.test(uri))throw Error("No local PDF");
  const title=file.name||"Save PDF";
  // The host bundles expo-sharing but the plugin SDK does not expose an import.
  const sharing=(globalThis as {expo?:{modules?:{ExpoSharing?:Sharing}}}).expo?.modules?.ExpoSharing;
  if(typeof sharing?.shareAsync==="function"){
    await sharing.shareAsync(uri,{mimeType:"application/pdf",UTI:"com.adobe.pdf",dialogTitle:title});
  }else if(Platform.OS==="ios"&&Share?.share){
    await Share.share({url:uri,title});
  }else throw Error("File sharing unavailable");
}
