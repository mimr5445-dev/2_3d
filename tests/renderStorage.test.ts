import test from "node:test";
import assert from "node:assert/strict";
import {
  renderExtForFormat,
  renderFileName,
  RENDER_MIME,
  assetFileName,
} from "../src/lib/storage";

/**
 * These names are concatenated into filesystem paths, so the id check is the only thing between
 * a render id and a write outside the upload directory.
 */
test("render ids: accepted shapes", () => {
  assert.equal(renderFileName("render-0f5071a10c", ".png"), "render-0f5071a10c.png");
  // the seeded row uses a human slug, so underscores/hyphens must survive
  assert.equal(renderFileName("render-demo-1", ".json"), "render-demo-1.json");
});

test("render ids: traversal and junk are refused, not sanitised", () => {
  const hostile = [
    "../../etc/passwd",
    "render-../x",
    "render-a/../../b",
    "render%2f..%2f..",
    "asset-0f5071a10c", // right length, wrong namespace
    "render-",
    "render-UPPER!!",
    "",
  ];
  for (const id of hostile) {
    assert.throws(() => renderFileName(id, ".png"), /unexpected render id/, `id: ${id}`);
  }
});

test("render extensions are whitelisted", () => {
  assert.equal(renderFileName("render-demo-1", ".webm"), "render-demo-1.webm");
  for (const bad of [".svg", ".html", ".js", ".php", ".glb", ".sh", ""]) {
    assert.throws(() => renderFileName("render-demo-1", bad), /Unsupported render extension/);
  }
});

test("mime map covers every format the API can create", () => {
  assert.deepEqual(Object.keys(RENDER_MIME).sort(), [".json", ".png", ".webm"]);
  for (const format of ["webm", "png", "json"] as const) {
    const ext = renderExtForFormat(format);
    assert.ok(ext, `${format} must map to an extension`);
    assert.ok(RENDER_MIME[ext as string], `${ext} needs a mime`);
  }
  assert.equal(renderExtForFormat("mp4"), null);
  assert.equal(renderExtForFormat(""), null);
});

test("asset ids are a separate namespace and only accept model extensions", () => {
  assert.equal(assetFileName("asset-0f5071a10c", "GLB"), "asset-0f5071a10c.glb");
  assert.equal(assetFileName("asset-0f5071a10c", ".gltf"), "asset-0f5071a10c.gltf");
  // anything else collapses to .glb rather than passing the extension through
  assert.equal(assetFileName("asset-0f5071a10c", ".svg"), "asset-0f5071a10c.glb");
  assert.throws(() => assetFileName("render-demo-1", ".glb"), /unexpected asset id/);
});
