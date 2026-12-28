import type { PluginClientContext } from "@getpaseo/plugin/client";
import { offerReader } from "./client/embed";
import { PdfReader } from "./client/reader";
export default function contribute(client: PluginClientContext) {
  const removePanel=client.addFilePanel({id:"reader",title:"PDF Glide",icon:"FileText",files:{extensions:["pdf"]},Component:PdfReader});
  const withdraw=offerReader(client);
  return ()=>{withdraw();removePanel();};
}
