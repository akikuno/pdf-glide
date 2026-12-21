// Paseo bundles workers without a module directory or a JS text loader.
// Preserve the pinned encoder, including its license, as a string in the bundle.
import {readFile,writeFile} from "node:fs/promises";
const src = await readFile(new URL("../node_modules/jpeg-js/lib/encoder.js",import.meta.url),"utf8");
await writeFile(new URL("../server/jpeg-source.json",import.meta.url),JSON.stringify(src)+"\n");
