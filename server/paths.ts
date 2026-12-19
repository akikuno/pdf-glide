import { realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep, extname } from "node:path";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { MAX_BYTES } from "../shared/limits";
export type Source = { workspaceId: string; path: string };
export async function workspaceRoot(paseo: PluginHandlerContext["paseo"], workspaceId: string): Promise<string> {
  let cursor: string | undefined;
  for (let i=0; i<100; i++) {
    const result = await paseo.workspaces.list({ filter: { query: workspaceId }, page: { limit: 200, ...(cursor ? { cursor } : {}) } });
    const workspace = result.entries.find(entry => entry.id === workspaceId);
    if (workspace) {
      const directory = workspace.workspaceDirectory || workspace.projectRootPath;
      if (!directory) throw new Error("Workspace has no directory.");
      return realpath(directory);
    }
    const next = result.pageInfo?.nextCursor ?? undefined;
    if (!result.pageInfo?.hasMore || !next || next === cursor) break;
    cursor = next;
  }
  throw new Error("Workspace not found.");
}
function contains(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel !== "" && rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}
export async function resolvePdf(root: string, name: string) {
  if (name.includes("\0") || extname(name).toLowerCase() !== ".pdf") throw new Error("Only PDF files are supported.");
  const base = await realpath(root);
  const candidate = resolve(base, name);
  if (!contains(base, candidate)) throw new Error("File is outside the workspace.");
  const path = await realpath(candidate);
  if (!contains(base, path)) throw new Error("File is outside the workspace.");
  const info = await stat(path);
  if (!info.isFile() || info.size <= 0 || info.size > MAX_BYTES) throw new Error("PDF must be a regular nonempty file of at most 64 MiB.");
  return { path, size: info.size, revision: [info.size, info.mtimeMs, info.ctimeMs, info.ino].join(":") };
}
