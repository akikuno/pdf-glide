export interface SearchBox { x: number; y: number; width: number; height: number }
export interface TextMatch { start: number; count: number; snippet: string }
// Search literal text, ignoring case and treating any run of whitespace as one space.
// Keep original character offsets for PDFium's rectangle API.
export function findText(text: string, query: string): TextMatch[] {
  return searchSlice(text, query, 0, 0, Infinity, false).matches;
}

// A continuation starts at the end of the last returned match. Only materialize
// snippets for hits the client can display, even on very dense pages.
export function searchSlice(text: string, query: string, start: number, skip: number, limit: number, countOnly: boolean) {
  const matches: TextMatch[] = [];
  let count = 0, next = 0;
  const words = query.trim().split(/\s+/u).filter(Boolean);
  if (!words.length) return { matches, count, next };
  const escape = (s: string) => s.replace(/[.*+?^$\x24{}()|[\]\\]/g, "\\$&");
  // Match PDF line breaks in the original string so rectangle offsets and
  // continuation positions still include every extracted character.
  const wrapped = /[\u00ad\u0002]|[-\u2010][ \t]*[\r\n]/.test(text);
  const wrap = "(?:[-\\u2010][ \\t]*[\\r\\n]+[ \\t]*|[\\u00ad\\u0002]\\s*)?";
  function pattern(word:string){
    if(!wrapped)return escape(word);
    const chars=Array.from(word);
    return chars.map((c,i)=>{
      const between=i>0&&/[a-z]/i.test(chars[i-1])&&/[a-z]/i.test(c);
      if(c==="-"&&/[a-z]/i.test(chars[i+1]??""))return "[-\\u2010\\u00ad\\u0002](?:[ \\t]*[\\r\\n]+[ \\t]*)?";
      return (between?wrap:"")+escape(c);
    }).join("");
  }
  const re = new RegExp(words.map(pattern).join("\\s+"), "giu");
  re.lastIndex = start;
  for (let m; (m = re.exec(text));) {
    if (skip > 0) { skip--; continue; }
    if (!countOnly && count === limit) return { matches, count, next };
    count++;
    if (countOnly) continue;
    next = re.lastIndex;
    matches.push({start:m.index, count:m[0].length,
      snippet:text.slice(Math.max(0,m.index-48),next+68).replace(/[\u0002\u00ad]/g,"").replace(/\s+/g," ").trim()});
  }
  return { matches, count, next:0 };
}
