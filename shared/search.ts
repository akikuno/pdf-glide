export interface SearchBox { x: number; y: number; width: number; height: number }
export interface TextMatch { start: number; count: number; snippet: string }
// Search literal text, ignoring case and treating any run of whitespace as one space.
// Keep original character offsets for PDFium's rectangle API.
export function findText(text: string, query: string): TextMatch[] {
  const words = query.trim().split(/\s+/u).filter(Boolean);
  if (!words.length) return [];
  const escape = (s: string) => s.replace(/[.*+?^$\x24{}()|[\]\\]/g, "\\$&");
  const re = new RegExp(words.map(escape).join("\\s+"), "giu");
  return Array.from(text.matchAll(re), m => ({
    start: m.index!, count: m[0].length,
    snippet: text.slice(Math.max(0, m.index! - 48), m.index! + m[0].length + 68).replace(/\s+/g, " ").trim(),
  }));
}
