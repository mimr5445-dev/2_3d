import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseGlbBuffer } from "../src/engine/assetAnalyzer";

/**
 * Intake facts for prisma-hero.glb, measured with the engine's own analyser.
 *
 * They matter because the whole anime pass is keyed off them: no textures (so colour has to be
 * synthesised from the rig), 31 semantic bones (so zone painting and the head-frame derivation in
 * createAnimeFace have something to read), and ~17 m of off-origin root motion (which is what
 * made the authored cameras miss the character until normalisation ran on the first animated
 * frame). If a re-export changes any of these, the style layer needs revisiting — this test says
 * so loudly instead of shipping a grey figure.
 */
const GLB = path.join(process.cwd(), "public", "models", "prisma-hero.glb");
const bytes = new Uint8Array(readFileSync(GLB));
const a = parseGlbBuffer(bytes, "prisma-hero.glb");

test("it is a rigged humanoid, not a static prop", () => {
  assert.equal(a.boneCount, 31);
  assert.equal(a.skinCount, 1);
  assert.equal(a.meshCount, 1);
  assert.equal(a.vertexCount, 15106);
  assert.equal(a.triangleEstimate, 7554);
});

test("it is texture-less, so the anime layer must synthesise colour", () => {
  assert.equal(a.hasTextures, false);
  assert.equal(a.imageCount, 0);
  assert.equal(a.textureCount, 0);
  assert.equal(a.untexturedMaterials, 1);
});

test("double-sided is required — the mesh is an open surface, not a watertight shell", () => {
  assert.equal(a.doubleSidedMaterials, 1);
  // backface culling off is what the CPU proof renderer mirrors; if a future export is closed,
  // the silhouette lineart can be replaced by cheaper geometry-based edges.
});

test("the clip is one long animated take", () => {
  assert.deepEqual(a.animations, ["Animation"]);
  assert.equal(a.keyframeCount, 23880);
  assert.equal(a.clipDurations?.length, 1);
  assert.ok(Math.abs((a.clipDurations?.[0] ?? 0) - 19.8667) < 0.01, `duration ${(a.clipDurations ?? [])[0]}`);
});

test("root motion walks far off the origin and the bind height is human", () => {
  assert.ok((a.offOriginMeters ?? 0) > 15, `offOriginMeters=${a.offOriginMeters}`);
  assert.ok((a.bindHeightM ?? 0) > 1.5 && (a.bindHeightM ?? 0) < 2.0, `bindHeightM=${a.bindHeightM}`);
  assert.equal(a.suggestedCategory, "character");
});

test("skinning is normalised (weights sum to 1), which the analyser infers via notes", () => {
  // No warning about broken weights should surface for this file.
  const warns = a.notesAr.filter((n) => /أوزان|weights/i.test(n));
  assert.equal(warns.length, 0, `unexpected weight notes: ${warns.join(" | ")}`);
});

test("the file is a real GLB container", () => {
  assert.equal(bytes.length, 1_393_160);
  assert.equal(
    Buffer.from(bytes.slice(0, 4)).toString("ascii"),
    "glTF",
    "magic bytes"
  );
});
