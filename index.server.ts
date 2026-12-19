import type { PluginServerContext } from "@getpaseo/plugin/server";
import { openRpc, pageRpc, searchRpc } from "./shared/rpc";
import { workspaceRoot } from "./server/paths";
import { openDocument, renderPage, searchDocument, shutdownReader } from "./server/documents";
export default function contribute(server: PluginServerContext) {
  server.handle(openRpc, async ({workspaceId,path},{paseo}) => openDocument(await workspaceRoot(paseo,workspaceId),path));
  server.handle(pageRpc, async ({workspaceId,path,revision,page,width},{paseo}) => renderPage(await workspaceRoot(paseo,workspaceId),path,revision,page,width));
  server.handle(searchRpc, async ({workspaceId,path,revision,from,query,skip},{paseo}) => searchDocument(await workspaceRoot(paseo,workspaceId),path,revision,from,query,skip));
  return shutdownReader;
}
