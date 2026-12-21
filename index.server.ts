import type { PluginServerContext } from "@getpaseo/plugin/server";
import { openRpc, pageRpc, tileRpc, searchRpc, outlineRpc, selectionRpc, textRpc } from "./shared/rpc";
import { workspaceRoot } from "./server/paths";
import { openDocument, renderPage, searchDocument, documentOutline, pageText, pageSelection, shutdownReader } from "./server/documents";
export default function contribute(server: PluginServerContext) {
  server.handle(openRpc, async ({workspaceId,path},{paseo}) => openDocument(await workspaceRoot(paseo,workspaceId),path));
  server.handle(pageRpc, async ({workspaceId,path,revision,page,width,rotation},{paseo}) => renderPage(await workspaceRoot(paseo,workspaceId),path,revision,page,width,rotation));
  server.handle(tileRpc, async ({workspaceId,path,revision,page,rotation,...tile},{paseo}) => renderPage(await workspaceRoot(paseo,workspaceId),path,revision,page,tile.fullWidth,rotation,tile));
  server.handle(searchRpc, async ({workspaceId,path,revision,from,query,skip,countOnly},{paseo}) => searchDocument(await workspaceRoot(paseo,workspaceId),path,revision,from,query,skip,countOnly));
  server.handle(outlineRpc, async ({workspaceId,path,revision},{paseo}) => documentOutline(await workspaceRoot(paseo,workspaceId),path,revision));
  server.handle(selectionRpc, async ({workspaceId,path,revision,page},{paseo}) => pageSelection(await workspaceRoot(paseo,workspaceId),path,revision,page));
  server.handle(textRpc, async ({workspaceId,path,revision,page},{paseo}) => pageText(await workspaceRoot(paseo,workspaceId),path,revision,page));
  return shutdownReader;
}
