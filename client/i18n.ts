import { defineTranslations, useTranslation } from "@getpaseo/plugin/client";
import { ERROR_MESSAGES } from "../shared/errors";
import { pdfChanged } from "./recovery";
import en from "./locales/en.json";
import ja from "./locales/ja.json";
import ko from "./locales/ko.json";
import zhCN from "./locales/zh-CN.json";
import fr from "./locales/fr.json";
import es from "./locales/es.json";
import ptBR from "./locales/pt-BR.json";
import ru from "./locales/ru.json";
import ar from "./locales/ar.json";

export const messages = defineTranslations({
  resources: {en, ja, ko, "zh-CN":zhCN, fr, es, "pt-BR":ptBR, ru, ar},
});

export function useT(){
  return useTranslation(messages).t;
}

// Keep the original RPC error for revision recovery. Translate at display
// time so changing the app language also updates an existing error.
export function formatError(t:ReturnType<typeof useT>, error:unknown){
  if(pdfChanged(error))return t("changed");
  const message=error instanceof Error?error.message:String(error);
  if(message.includes(ERROR_MESSAGES.pdfDamaged())||message.includes('PDFium could not load the document'))return t("damaged");
  if(message.includes(ERROR_MESSAGES.tooSlow()))return t("timeout");
  if(message.includes(ERROR_MESSAGES.busy())||message.includes("PDF reader is busy"))return t("busy");
  if(message.includes("outside the workspace"))return t("outside");
  if(message.includes("at most 64 MiB"))return t("fileSize");
  if(message.includes("1–3000 pages"))return t("pageLimit");
  if(message.includes("unsupported page dimensions"))return t("dimensions");
  if(message.includes("Only PDF files"))return t("pdfOnly");
  if(/ENOENT|EACCES|EPERM|Workspace not found|Workspace has no directory/.test(message))return t("missing");
  if(/render|Page is out of range/i.test(message))return t("renderFailed");
  return [t("unknown"),message].filter(Boolean).join("\n");
}
