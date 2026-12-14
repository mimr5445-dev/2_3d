import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
const buf = readFileSync("public/models/prisma-hero.glb");
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
const gltf: any = await new Promise((res, rej) => new GLTFLoader().parse(ab, "", res, rej));
let m: THREE.SkinnedMesh | null = null;
gltf.scene.traverse((o: any) => { if (o.isSkinnedMesh) m = o; });
const sm = m as unknown as THREE.SkinnedMesh;
console.log("isSkinnedMesh:", Boolean((sm as any).isSkinnedMesh), "ctor:", sm.constructor.name);
console.log("skeleton bones:", sm.skeleton?.bones?.length, "names:", sm.skeleton?.bones?.slice(0,5).map(b=>b.name));
const g = sm.geometry;
console.log("attrs:", Object.keys(g.attributes));
const si = g.getAttribute("skinIndex"), sw = g.getAttribute("skinWeight");
console.log("skinIndex:", si ? `${si.count}x${si.itemSize} type=${si.array.constructor.name}` : "MISSING");
console.log("skinWeight:", sw ? `${sw.count}x${sw.itemSize}` : "MISSING");
if (si && sw) {
  for (const i of [0, 3000, 9000, 14000]) {
    const j = [0,1,2,3].map(k => sm.skeleton.bones[si.getComponent(i,k)]?.name ?? `#${si.getComponent(i,k)}`);
    const w = [0,1,2,3].map(k => sw.getComponent(i,k).toFixed(2));
    console.log(` v${i}: bones=[${j}] w=[${w}] sum=${w.reduce((a,b)=>a+Number(b),0).toFixed(3)}`);
  }
}
// root motion trajectory
const mixer = new THREE.AnimationMixer(gltf.scene);
const act = mixer.clipAction(gltf.animations[0]); act.play();
const hip = sm.skeleton.bones.find(b=>b.name==="hip")!;
console.log("\nroot trajectory (hip world z, raw gltf space):");
let mn = new THREE.Vector3(1e9,1e9,1e9), mx = new THREE.Vector3(-1e9,-1e9,-1e9);
for (let t=0; t<=19.8; t+=0.6) { act.time = t; mixer.update(0); gltf.scene.updateMatrixWorld(true);
  const p = hip.getWorldPosition(new THREE.Vector3());
  mn.min(p); mx.max(p);
  if (t % 2.4 < 0.05) console.log(`  t=${t.toFixed(1)}  (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`);
}
console.log(`  travel box: min=[${mn.toArray().map(v=>v.toFixed(2))}] max=[${mx.toArray().map(v=>v.toFixed(2))}]`);
