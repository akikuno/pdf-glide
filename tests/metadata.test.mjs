import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);

test("manifest displays the package version and preserves the existing plugin ID", async () => {
  const manifest = JSON.parse(await readFile(new URL("paseo-plugin.json", root), "utf8"));
  const pkg = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
  assert.equal(manifest.id, "paseo-pdf-reader");
  assert.equal(manifest.name, "PDF Glide");
  assert.ok(manifest.description.startsWith(`v${pkg.version} — `));
  assert.equal(manifest.icon, "assets/icon.png");
  const icon = await readFile(new URL(manifest.icon, root));
  assert.equal(icon.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(icon.subarray(12, 16).toString("ascii"), "IHDR");
  assert.equal(icon.readUInt32BE(16), 256);
  assert.equal(icon.readUInt32BE(20), 256);
});
