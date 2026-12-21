import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

test("worker encoder matches the locked jpeg-js source including attribution",async()=>{
  assert.equal(JSON.parse(await read("server/jpeg-source.json")),
    await read("node_modules/jpeg-js/lib/encoder.js"),"Run node scripts/sync-jpeg.mjs after a jpeg-js update");
});

test("runtime license copies match the pinned npm packages", async () => {
  const pkg = JSON.parse(await read("package.json"));
  const lock = JSON.parse(await read("package-lock.json"));
  const notice = await read("NOTICE");
  for (const name of ["@hyzyla/pdfium", "jpeg-js", "pngjs"]) {
    const installed = JSON.parse(await read(`node_modules/${name}/package.json`));
    assert.equal(installed.version, pkg.dependencies[name]);
    assert.equal(installed.version, lock.packages[`node_modules/${name}`].version);
    assert.ok(notice.includes(`${name} ${installed.version}`));
  }
  for (const [installed, retained] of [
    ["@hyzyla/pdfium/LICENSE.md", "hyzyla-pdfium/LICENSE.md"],
    ["@hyzyla/pdfium/THIRD_PARTY_NOTICES.md", "hyzyla-pdfium/THIRD_PARTY_NOTICES.md"],
    ["jpeg-js/LICENSE", "jpeg-js/LICENSE"],
    ["pngjs/LICENSE", "pngjs/LICENSE"],
  ]) {
    assert.equal(await read(`node_modules/${installed}`), await read(`third-party-licenses/${retained}`));
  }
  const jpegReadme = await read("node_modules/jpeg-js/README.md");
  const start = jpegReadme.indexOf("\n## License\n");
  const end = jpegReadme.indexOf("\n## Contributing\n", start);
  assert.ok(start >= 0 && end > start);
  assert.equal((await read("third-party-licenses/jpeg-js/UPSTREAM-NOTICES.md")).trim(), jpegReadme.slice(start, end).trim());
  assert.match(await read("third-party-licenses/jpeg-js/APACHE-2.0.txt"), /TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION/);
});

test("upstream plugin copyright and MIT terms are retained", async () => {
  const notice = await read("NOTICE");
  assert.match(notice, /nkwib\/paseo-doc-viewer/);
  assert.match(await read("LICENSE"), /Copyright \(c\) 2026 nkwib/);
  assert.match(notice, /dbhq-uk\/paseo-file-viewer/);
  assert.match(notice, /server\/paths\.ts/);
  const dbhq = await read("third-party-licenses/dbhq-paseo-file-viewer/LICENSE");
  assert.match(dbhq, /Copyright \(c\) 2026 DBHQ Consulting Ltd/);
  assert.match(dbhq, /Permission is hereby granted/);
  assert.match(dbhq, /The above copyright notice and this permission notice shall be included/);
  assert.match(dbhq, /THE SOFTWARE IS PROVIDED "AS IS"/);
});
