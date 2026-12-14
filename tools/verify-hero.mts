import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { applyAnimeLook, DEFAULT_ANIME_LOOK } from "../src/engine/animeLook.js";

/**
 * Engine-level verification of the imported hero, run in plain Node (no WebGL needed).
 * It exercises the *same* code paths the browser does — GLTFLoader.parse, SkeletonUtils.clone,
 * the bbox normalisation from spawnEntity, AnimationMixer, and applyAnimeLook — and prints
 * measurements instead of opinions.  Run: npx tsx tools/verify-hero.mts [model.glb]
 */
const target = process.argv[2] ?? "public/models/prisma-hero.glb";
const buf = readFileSync(target);
const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

function load(): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    new GLTFLoader().parse(arrayBuffer, "", resolve, reject);
  });
}

type GLTF = { scene: THREE.Group; animations: THREE.AnimationClip[] };

const gltf = await load();
const cloned = SkeletonUtils.clone(gltf.scene);
cloned.updateMatrixWorld(true);

// ── 1. reproduce spawnEntity's normalisation ────────────────────────────────
const rawBox = new THREE.Box3().setFromObject(cloned);
const rawSize = rawBox.getSize(new THREE.Vector3());
const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
const targetSizeM = 1.75;
const normScale = targetSizeM / maxDim;
cloned.scale.multiplyScalar(normScale);
cloned.updateMatrixWorld(true);
const scaledBox = new THREE.Box3().setFromObject(cloned);
const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
cloned.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);

const wrap = new THREE.Group();
wrap.add(cloned);
wrap.updateMatrixWorld(true);

console.log("── import ────────────────────────────────────────────────");
console.log(`file                 : ${target} (${(buf.byteLength / 1024).toFixed(0)} KB)`);
console.log(`raw bbox (bind)      : min=[${rawBox.min.toArray().map((v) => v.toFixed(2))}] max=[${rawBox.max.toArray().map((v) => v.toFixed(2))}]`);
console.log(`normalisation scale  : ${normScale.toFixed(4)}  (fit to ${targetSizeM} m)`);
console.log(`post-fit re-centre   : (${cloned.position.x.toFixed(2)}, ${cloned.position.y.toFixed(2)}, ${cloned.position.z.toFixed(2)})`);

const fitted = new THREE.Box3().setFromObject(cloned);
console.log(`fitted bbox          : y=[${fitted.min.y.toFixed(3)} .. ${fitted.max.y.toFixed(3)}] x=[${fitted.min.x.toFixed(2)} .. ${fitted.max.x.toFixed(2)}] z=[${fitted.min.z.toFixed(2)} .. ${fitted.max.z.toFixed(2)}]`);
console.log(`feet on ground       : ${Math.abs(fitted.min.y) < 0.02 ? "PASS" : `FAIL (min.y=${fitted.min.y.toFixed(3)})`}`);
console.log(`horizon-centred      : ${Math.hypot(fitted.getCenter(new THREE.Vector3()).x, fitted.getCenter(new THREE.Vector3()).z) < 0.15 ? "PASS" : "FAIL"}`);

// ── 2. rig census ───────────────────────────────────────────────────────────
let bones: THREE.Bone[] = [];
let skinned: THREE.SkinnedMesh[] = [];
cloned.traverse((o) => {
  if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone);
  if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh);
});
const tri = skinned.reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count / 3 : 0), 0);
console.log("── rig ───────────────────────────────────────────────────");
console.log(`bones                : ${bones.length}`);
console.log(`skinned meshes       : ${skinned.length} (${tri.toFixed(0)} triangles, ${skinned[0]?.geometry.getAttribute("position").count} verts)`);
console.log(`skeleton bone names  : ${bones.slice(0, 8).map((b) => b.name).join(", ")} …`);
console.log(`clip                 : ${gltf.animations.map((c) => `${c.name || "?"} ${c.duration.toFixed(2)}s (${c.tracks.length} tracks)`).join(", ")}`);

// ── 3. motion proof: does the clip actually move the skeleton? ──────────────
const mixer = new THREE.AnimationMixer(cloned);
const clip = gltf.animations[0];
const action = mixer.clipAction(clip);
action.play();

const named = (n: string) => bones.find((b) => b.name === n);
const probes = ["hip", "head", "leftHand", "rightHand", "leftFoot", "chest"].map((n) => ({ n, b: named(n) }));
const sample = (t: number) => {
  action.time = t;
  mixer.update(0);
  cloned.updateMatrixWorld(true);
  return probes.map((p) => ({
    name: p.n,
    v: p.b ? p.b.getWorldPosition(new THREE.Vector3()) : null,
  }));
};

console.log("── animation drive ───────────────────────────────────────");
const times = [0, 2, 5, 8, 11, 14, 17, 19.8];
const tracks: Record<string, string[]> = {};
let bboxYmin = Infinity;
let bboxYmax = -Infinity;
for (const t of times) {
  const s = sample(t);
  for (const p of s) {
    if (!p.v) continue;
    (tracks[p.name] ??= []).push(`(${p.v.x.toFixed(2)},${p.v.y.toFixed(2)},${p.v.z.toFixed(2)})`);
  }
  const b = new THREE.Box3().setFromObject(cloned);
  bboxYmin = Math.min(bboxYmin, b.min.y);
  bboxYmax = Math.max(bboxYmax, b.max.y);
}
for (const [name, pts] of Object.entries(tracks)) {
  const moved = new Set(pts.map((p) => p.replace(/\(([-\d.,]+)\)/, "$1"))).size > 1;
  console.log(`${name.padEnd(10)} world @ t=${times.join("s,")}s`);
  console.log(`${" ".repeat(10)} ${pts.join("  ")}`);
  console.log(`${" ".repeat(10)} ${moved ? "MOVING ✓" : "static ✗"}`);
}
console.log(`skinned bbox over clip: y=[${bboxYmin.toFixed(3)} .. ${bboxYmax.toFixed(3)}] (height ${(bboxYmax - bboxYmin).toFixed(3)} m)`);

// ── 4. facing: which way does the character look? ───────────────────────────
sample(0);
const lh = named("leftHand")?.getWorldPosition(new THREE.Vector3());
const rh = named("rightHand")?.getWorldPosition(new THREE.Vector3());
const head = named("head")?.getWorldPosition(new THREE.Vector3());
const hip = named("hip")?.getWorldPosition(new THREE.Vector3());
if (lh && rh && head && hip) {
  const up = head.clone().sub(hip).normalize();
  const side = lh.clone().sub(rh); // left minus right → points to the character's left
  const forward = side.clone().cross(up).normalize();
  const flat = new THREE.Vector3(forward.x, 0, forward.z);
  const yawDeg = THREE.MathUtils.radToDeg(Math.atan2(flat.x, flat.z));
  console.log("── facing ────────────────────────────────────────────────");
  console.log(`character forward    : [${forward.toArray().map((v) => v.toFixed(2))}]  → yaw ${yawDeg.toFixed(1)}° from +Z`);
  console.log(`hip→head axis        : [${up.toArray().map((v) => v.toFixed(2))}]  (should be ≈ +Y if upright)`);
  console.log(`arm span             : ${side.length().toFixed(2)} m`);
}

// ── 5. anime conversion ─────────────────────────────────────────────────────
const before = skinned[0].material;
const handle = applyAnimeLook(cloned, { ...DEFAULT_ANIME_LOOK, enabled: true });
console.log("── anime look ────────────────────────────────────────────");
console.log(`material before      : ${(before as THREE.MeshStandardMaterial).type}`);
const after = skinned[0].material as THREE.MeshToonMaterial;
console.log(`material after       : ${after.type}  gradientMap=${after.gradientMap?.name}  vertexColors=${after.vertexColors}`);
const zones = (skinned[0].userData as { animeZones?: { boneDriven: number; total: number; breakdown: Record<string, number> } }).animeZones;
console.log(`zone painting        : ${zones ? `${zones.boneDriven}/${zones.total} vertices driven by bone names` : "off"}`);
console.log(`zone breakdown       : ${JSON.stringify(zones?.breakdown)}`);
const inks = (() => {
  let n = 0;
  cloned.traverse((o) => { if (o.userData.isAnimeOutline) n++; });
  return n;
})();
console.log(`ink hull meshes      : ${inks}`);
console.log(`color attribute      : ${Boolean(skinned[0].geometry.getAttribute("color"))}`);
console.log(`cel ramp size        : ${(handle?.gradientMap.image as { width: number } | undefined)?.width} steps`);
console.log(`toon castShadow kept : ${skinned[0].castShadow}`);
console.log("\nRESULT: " + (bones.length >= 30 && skinned.length > 0 && clip.duration > 15 && after.isMeshToonMaterial && inks > 0 ? "ENGINE INGESTION OK" : "ENGINE INGESTION PROBLEM"));
