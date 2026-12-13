import * as THREE from "three";
import type { BiomeType } from "./types";

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number, octaves = 4): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * valueNoise(x * freq, z * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic terrain height function shared between rendering and physics.
 * Keeps a clean cinematic staging plateau around the origin so vehicles and
 * characters sit accurately at y=0, framed by dramatic surrounding geography.
 */
export function sampleTerrainHeight(
  x: number,
  z: number,
  biome: BiomeType
): number {
  const dist = Math.hypot(x, z);
  if (biome === "urban") {
    return 0;
  }
  const plateau = smoothstep(13, 44, dist);
  const n1 = fbm(x * 0.025 + 11.3, z * 0.025 + 5.7, 4);
  const n2 = fbm(x * 0.07 - 3.1, z * 0.07 + 9.2, 3);

  if (biome === "desert") {
    // Sculpted Arabian canyon mesas & rolling dunes around a flat basin
    const ridge = Math.pow(Math.abs(n1 * 2 - 1), 0.75);
    const mesa = Math.min(1, n1 * 1.45);
    const h = (mesa * 14 + ridge * 6 + (n2 - 0.5) * 2.4) * plateau;
    // Slight dune ripple even closer in (outside 11m)
    const ripple = Math.sin(x * 0.35 + z * 0.2) * 0.12 * smoothstep(11, 20, dist);
    return h + ripple;
  }

  if (biome === "alpine") {
    const peak = Math.pow(n1, 1.35) * 32;
    const detail = (n2 - 0.5) * 4.5;
    return (peak + detail) * plateau;
  }

  // coastal: runway/shore plateau, ocean dips in +Z/-X, hills in -Z
  const seaSide = smoothstep(-8, -32, z - x * 0.3);
  const hillSide = smoothstep(14, 52, -z * 0.6 + dist * 0.55);
  const hills = (n1 * 15 + (n2 - 0.5) * 2) * hillSide * plateau;
  const basin = -3.2 * seaSide * smoothstep(14, 28, dist);
  return hills + basin;
}

function createDetailTexture(biome: BiomeType): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const n = hash2(x * 0.9, y * 0.9);
        const ripple =
          biome === "desert"
            ? Math.sin(y * 0.38 + Math.sin(x * 0.08) * 2.2) * 18
            : biome === "urban"
              ? (x % 64 < 2 || y % 64 < 2 ? -28 : 0)
              : 0;
        const v = Math.max(0, Math.min(255, 130 + (n - 0.5) * 55 + ripple));
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(biome === "urban" ? 28 : 34, biome === "urban" ? 28 : 34);
  return tex;
}

export interface BuiltTerrain {
  group: THREE.Group;
  waterMesh: THREE.Mesh | null;
  dispose: () => void;
}

export function buildTerrain(biome: BiomeType, lowDetail = false): BuiltTerrain {
  const group = new THREE.Group();
  group.name = `UFUQ_Terrain_${biome}`;
  const disposables: Array<{ dispose: () => void }> = [];

  const size = 220;
  const segs = lowDetail ? 96 : 140;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = sampleTerrainHeight(x, z, biome);
    pos.setY(i, y);

    const n = fbm(x * 0.06, z * 0.06, 2);
    if (biome === "desert") {
      if (y < 1.2) {
        c.set("#c79563").lerp(new THREE.Color("#b37d4e"), n);
      } else if (y < 7) {
        c.set("#a96b42").lerp(new THREE.Color("#8d5333"), n);
      } else {
        c.set("#7c472c").lerp(new THREE.Color("#5d3422"), n);
      }
    } else if (biome === "alpine") {
      if (y < 3) {
        c.set("#5d6f52").lerp(new THREE.Color("#4a5c42"), n);
      } else if (y < 11) {
        c.set("#6b7280").lerp(new THREE.Color("#4b5563"), n);
      } else {
        c.set("#e5eef6").lerp(new THREE.Color("#cbd5e1"), n * 0.5);
      }
    } else if (biome === "coastal") {
      const dist = Math.hypot(x, z);
      if (dist < 14 && Math.abs(z) < 9) {
        // Airstrip tarmac
        c.set("#3f4650").lerp(new THREE.Color("#333942"), n);
      } else if (y < 0.4) {
        c.set("#cbb892").lerp(new THREE.Color("#b8a37a"), n);
      } else if (y < 6) {
        c.set("#697d56").lerp(new THREE.Color("#556845"), n);
      } else {
        c.set("#6d7278").lerp(new THREE.Color("#52575d"), n);
      }
    } else {
      // urban wet plaza
      const dist = Math.hypot(x, z);
      if (dist < 18) {
        c.set("#252c38").lerp(new THREE.Color("#1d232e"), n);
      } else {
        c.set("#181e29").lerp(new THREE.Color("#131822"), n);
      }
    }

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  disposables.push(geo);

  const detailTex = createDetailTexture(biome);
  disposables.push(detailTex);

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    bumpMap: detailTex,
    bumpScale: biome === "urban" ? 0.04 : 0.18,
    roughnessMap: detailTex,
    roughness: biome === "urban" ? 0.34 : biome === "alpine" ? 0.86 : 0.92,
    metalness: biome === "urban" ? 0.25 : 0.02,
  });
  disposables.push(mat);

  const terrainMesh = new THREE.Mesh(geo, mat);
  terrainMesh.receiveShadow = true;
  terrainMesh.name = "TerrainSurface";
  group.add(terrainMesh);

  // Subtle runway markings on coastal biome
  if (biome === "coastal") {
    const stripGeo = new THREE.PlaneGeometry(24, 0.35);
    stripGeo.rotateX(-Math.PI / 2);
    const stripMat = new THREE.MeshStandardMaterial({
      color: "#e2e8f0",
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.set(0, 0.03, -1.5);
    strip.rotation.y = 0.42;
    strip.receiveShadow = true;
    group.add(strip);
    disposables.push(stripGeo, stripMat);
  }

  // Reflective animated water plane for coastal biome
  let waterMesh: THREE.Mesh | null = null;
  if (biome === "coastal") {
    const waterGeo = new THREE.PlaneGeometry(240, 240, 32, 32);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: "#0e5a78",
      roughness: 0.14,
      metalness: 0.35,
      transparent: true,
      opacity: 0.86,
      reflectivity: 0.9,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
    });
    waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = -0.55;
    waterMesh.receiveShadow = true;
    group.add(waterMesh);
    disposables.push(waterGeo, waterMat);
  }

  // Instanced sculpted environmental boulders (1 draw call!) for natural biomes
  if (biome !== "urban") {
    const rockCount = lowDetail ? 55 : 110;
    const rockGeo = new THREE.DodecahedronGeometry(1, 1);
    const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rPos.count; i++) {
      const vx = rPos.getX(i);
      const vy = rPos.getY(i);
      const vz = rPos.getZ(i);
      const n = 0.78 + hash2(vx * 7 + vy * 3, vz * 5) * 0.42;
      rPos.setXYZ(i, vx * n, vy * n * 0.72, vz * n);
    }
    rockGeo.computeVertexNormals();

    const rockColor =
      biome === "desert" ? "#8b5638" : biome === "alpine" ? "#64748b" : "#707880";
    const rockMat = new THREE.MeshStandardMaterial({
      color: rockColor,
      roughness: 0.9,
      metalness: 0.04,
      flatShading: true,
    });

    const inst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    inst.castShadow = !lowDetail;
    inst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < rockCount * 3 && placed < rockCount; i++) {
      const angle = hash2(i * 1.7, 3.1) * Math.PI * 2;
      const radius = 12 + hash2(i * 2.3, 9.4) * 78;
      const rx = Math.cos(angle) * radius;
      const rz = Math.sin(angle) * radius;
      const ry = sampleTerrainHeight(rx, rz, biome);
      if (biome === "coastal" && ry < 0.1) continue;

      const s = 0.35 + Math.pow(hash2(i * 4.1, 1.9), 2) * 3.2;
      dummy.position.set(rx, ry + s * 0.18, rz);
      dummy.rotation.set(
        hash2(i, 2) * 0.6,
        hash2(i, 5) * Math.PI * 2,
        hash2(i, 8) * 0.6
      );
      dummy.scale.set(s * 1.2, s * (0.65 + hash2(i, 11) * 0.6), s);
      dummy.updateMatrix();
      inst.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
    disposables.push(rockGeo, rockMat);
  } else {
    // Distant silhouetted urban skyline blocks around perimeter (1 draw call)
    const count = 42;
    const bGeo = new THREE.BoxGeometry(1, 1, 1);
    const bMat = new THREE.MeshStandardMaterial({
      color: "#141c2c",
      roughness: 0.45,
      metalness: 0.5,
      emissive: "#0c1a30",
      emissiveIntensity: 0.35,
    });
    const inst = new THREE.InstancedMesh(bGeo, bMat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + hash2(i, 1) * 0.12;
      const radius = 34 + hash2(i, 2) * 38;
      const w = 4 + hash2(i, 3) * 8;
      const d = 4 + hash2(i, 4) * 8;
      const h = 10 + hash2(i, 5) * 34;
      dummy.position.set(Math.cos(angle) * radius, h / 2, Math.sin(angle) * radius);
      dummy.rotation.y = -angle;
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
    disposables.push(bGeo, bMat);
  }

  return {
    group,
    waterMesh,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
