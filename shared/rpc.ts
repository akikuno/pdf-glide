import { defineRpc } from "@getpaseo/plugin";
import { MAX_EDGE } from "./tiles";
import { z } from "zod";
const source = { workspaceId: z.string().min(1), path: z.string().min(1).max(8192) };
const versioned = { ...source, revision: z.string() };
const page = z.number().int().nonnegative();
const dimension = z.object({ width: z.number().positive(), height: z.number().positive() });
const box = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });
export const hitSchema = z.object({ page, start: page, count: z.number().int().positive(), snippet: z.string(), boxes:z.array(box) });
export type Hit = z.infer<typeof hitSchema>;
export const openRpc = defineRpc({
  name: "pdf.open", input: z.object(source),
  output: z.object({ revision: z.string(), pages: z.array(dimension).min(1) }),
});
export const pageRpc = defineRpc({
  name: "pdf.page", input: z.object({ ...versioned, page, width: z.number().int().min(200).max(2200), rotation: z.number().int().min(0).max(3).default(0) }),
  output: z.object({ data: z.string(), width: z.number(), height: z.number(), mimeType: z.enum(["image/png","image/jpeg"]) }),
});
export const tileRpc=defineRpc({
  name:"pdf.tile",input:z.object({...versioned,page,rotation:z.number().int().min(0).max(3),
    fullWidth:z.number().int().positive().max(MAX_EDGE),fullHeight:z.number().int().positive().max(MAX_EDGE),col:page,row:page}),
  output:z.object({data:z.string(),width:z.number(),height:z.number(),mimeType:z.enum(["image/png","image/jpeg"])}),
});
export const searchRpc = defineRpc({
  name: "pdf.search", input: z.object({ ...versioned, from: page, query: z.string().min(1).max(300), skip: page.default(0), countOnly:z.boolean().default(false) }),
  output: z.object({ hits: z.array(hitSchema), totalOnBatch: page, next: page.nullable(), nextSkip: page, scanned: page }),
});

export const outlineRpc=defineRpc({
  name:"pdf.outline",input:z.object(versioned),
  output:z.array(z.object({title:z.string(),page:page.nullable(),depth:page})),
});
export const textRpc=defineRpc({
  name:"pdf.text",input:z.object({...versioned,page}),
  output:z.object({text:z.string(),truncated:z.boolean()}),
});

export const selectionRpc=defineRpc({
  name:"pdf.selection",input:z.object({...versioned,page}),
  output:z.object({glyphs:z.array(z.number().int()).max(150000)}),
});
