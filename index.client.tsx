import type { PluginClientContext } from "@getpaseo/plugin/client";
import { PdfReader } from "./client/reader";
export default function contribute(client: PluginClientContext) {
  return client.addFilePanel({id:"reader",title:"PDF Reader",icon:"FileText",files:{extensions:["pdf"]},Component:PdfReader});
}
