import * as THREE from "three";

/**
 * UFUQ anime look — cel shading, silhouette lineart and skeletal zone painting.
 *
 * Why this module exists: the imported Prisma3D hero (`/models/prisma-hero.glb`) ships with
 * a single untextured material (`baseColorFactor` white, metallic 0, roughness 0, doubleSided)
 * and UVs that point at no image. Fed through the default PBR path it renders as a grey rubber
 * mannequin. Anime film framing needs flat colour zones, hard terminator bands and ink lines,
 * so instead of forcing the artist to add textures we synthesise the look from what the file
 * *does* carry: a clean 31-bone skeleton. Bone identity + bind height is enough to assign
 * hair / skin / garment / gear zones, which is exactly how cel animation is planned anyway.
 */

export interface AnimePalette {
  /** crown of the head */
  hair: string;
  /** face + neck */
  skin: string;
  /** torso / upper suit, lit */
  garment: string;
  /** torso shadow side + sleeves */
  garmentShade: string;
  /** boots / gloves / hardware */
  gear: string;
  /** emissive trim (draws the eye in a dark shot) */
  accent: string;
  /** ink colour of the silhouette lineart */
  line: string;
}

export interface AnimeLookConfig {
  enabled: boolean;
  /** hard terminator bands in the cel ramp (2 = poster, 4 = softest) */
  celBands: number;
  /** inverted-hull ink outline */
  outline: boolean;
  /** outline thickness in clip-space fraction of screen height */
  outlineWidth: number;
  /** paint skeletal colour zones (needed for texture-less imports) */
  zonePaint: boolean;
  /** synthesise anime eyes on the head bone (only meaningful when there are no textures) */
  eyes: boolean;
  palette: AnimePalette;
}

export const ANIME_PALETTE_DEFAULT: AnimePalette = {
  hair: "#2b2f45",
  skin: "#f3c9a4",
  garment: "#eef3fb",
  garmentShade: "#8ea3c4",
  gear: "#272f44",
  accent: "#5fd8f0",
  line: "#10141f",
};

export const DEFAULT_ANIME_LOOK: AnimeLookConfig = {
  enabled: true,
  celBands: 3,
  outline: true,
  outlineWidth: 0.0055,
  zonePaint: true,
  eyes: true,
  palette: ANIME_PALETTE_DEFAULT,
};

/** What we mutated, so the engine can restore the model byte-for-byte on toggle-off. */
export interface AnimeLookHandle {
  originals: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
  outlines: THREE.Mesh[];
  painted: THREE.Mesh[];
  gradientMap: THREE.DataTexture;
  face: AnimeFaceHandle | null;
}

const clampBand = (n: number) => Math.max(2, Math.min(5, Math.round(n) || 3));

/**
 * Cel ramp. MeshToonMaterial samples gradientMap as a 1D luminance lookup, so a
 * NearestFilter'd strip of N steps is what turns smooth lambert into flat anime bands.
 */
export function createCelGradientMap(bands: number): THREE.DataTexture {
  const n = clampBand(bands);
  const data = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    // weighted so the shadow band stays bright enough to read colour on screen
    const t = n === 1 ? 1 : i / (n - 1);
    data[i] = Math.round(255 * (0.42 + 0.58 * Math.pow(t, 0.85)));
  }
  const tex = new THREE.DataTexture(data, n, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  tex.name = `celRamp_${n}`;
  return tex;
}

type Zone = keyof Pick<AnimePalette, "hair" | "skin" | "garment" | "garmentShade" | "gear">;

/**
 * Bone-name semantics. Prisma3D exports a readable rig (hip/waist/chest/head/leftHand...),
 * so the skeleton doubles as a UV-free material map: anything weighted mostly to a hand bone
 * is glove/gear, a foot bone is a boot, head+top is hair-or-skin by bind height.
 */
/**
 * Exported for tests: the *ordering* of this chain is load-bearing, not just its patterns. A
 * generic `head|skull|top|jaw` arm placed before the specific limb arms relabelled collar and
 * shoulder vertices as hair on the 31-bone rig, which is what made the zone census wrong.
 */
export function zoneFromBone(name: string, relHeight: number): Zone | null {
  const n = name.toLowerCase();
  // Order matters: "leftUpperArm" must not be caught by the shoulder test, and
  // hands/boots are checked first so a wrist vertex never reads as torso.
  if (/hand|finger|wrist/.test(n)) return "gear";
  if (/foot|toe|ankle/.test(n)) return "gear";
  if (/head|skull|jaw/.test(n)) return relHeight > 0.88 ? "hair" : "skin";
  if (/^top$|topbone/.test(n)) return "hair";
  if (/neck|collar/.test(n)) return "skin";
  if (/shoulder/.test(n)) return "garment";
  if (/thigh|calf|knee|leg|foot/.test(n)) return "garmentShade";
  if (/arm|elbow|twist/.test(n)) return "garmentShade";
  if (/chest|waist|spine|hip|pelvis|torso|breast/.test(n)) return "garment";
  return null;
}

function zoneFromHeight(relHeight: number): Zone {
  if (relHeight > 0.9) return "hair";
  if (relHeight > 0.78) return "skin";
  if (relHeight > 0.46) return "garment";
  if (relHeight > 0.24) return "garmentShade";
  return "gear";
}

/**
 * Write a colour attribute driven by the dominant bone weight, falling back to body height
 * when a vertex is bound to a generic node. Runs on bind-pose positions, so it is stable
 * across animation frames (the attribute is authored, never recomputed per frame).
 */
export function paintSkeletalZones(
  mesh: THREE.Mesh,
  palette: AnimePalette,
  bindBox: THREE.Box3
): boolean {
  const geo = mesh.geometry;
  const position = geo.getAttribute("position");
  if (!position) return false;

  const skinIndex = geo.getAttribute("skinIndex");
  const skinWeight = geo.getAttribute("skinWeight");
  // Duck-typed on purpose: `instanceof` silently fails whenever two copies of three are
  // live (ESM build + the CJS build a bundler/test-runner may pull in), which would drop
  // the bone-driven zones without any error. isSkinnedMesh is what three itself tests.
  const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : null;
  const bones = skinned?.skeleton?.bones ?? [];
  const boneNames = bones.map((b) => b.name ?? "");

  const colors = new Float32Array(position.count * 3);
  const c = new THREE.Color();
  const minY = bindBox.min.y;
  const spanY = Math.max(0.0001, bindBox.max.y - minY);

  const yTop = position.getY(0);
  void yTop;

  let zoneHits = 0;
  const zoneCounts = new Map<string, number>();

  for (let i = 0; i < position.count; i++) {
    const rel = THREE.MathUtils.clamp((position.getY(i) - minY) / spanY, 0, 1);
    let zone: Zone | null = null;

    if (skinIndex && skinWeight && boneNames.length > 0) {
      let bestW = -1;
      let bestName = "";
      for (let k = 0; k < 4; k++) {
        const w = skinWeight.getComponent(i, k);
        if (w <= bestW) continue;
        const jointIdx = skinIndex.getComponent(i, k);
        const name = boneNames[jointIdx];
        if (name) {
          bestW = w;
          bestName = name;
        }
      }
      if (bestW > 0.25) {
        zone = zoneFromBone(bestName, rel);
        if (zone) zoneHits++;
      }
    }
    if (!zone) zone = zoneFromHeight(rel);
    // height always wins for the hair cap so the crown reads dark from any angle
    if (rel > 0.94) zone = "hair";
    if (rel < 0.06) zone = "gear";

    c.set(palette[zone]);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
    zoneCounts.set(zone, (zoneCounts.get(zone) ?? 0) + 1);
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.getAttribute("color").needsUpdate = true;
  (mesh as THREE.Mesh & { userData: Record<string, unknown> }).userData.animeZones = {
    boneDriven: zoneHits,
    total: position.count,
    breakdown: Object.fromEntries(zoneCounts),
  };
  return true;
}

/**
 * Anime eyes for a texture-less import.
 *
 * The Prisma3D hero has 0 images, so its face renders as one flat patch. Rather than invent
 * a UV map, we recover the head's frame from the *skeleton weights* the file does carry:
 * left/right limb centroids give the shoulder line, head-minus-hip gives the body axis, and
 * their cross product is the true facing direction. That is immune to the heavy fringe on this
 * model, which defeats any "hair centroid vs skin centroid" shortcut (it reads as backwards).
 * The two discs are then parented to the head bone, so they ride every animated frame.
 */
export interface AnimeFaceHandle {
  group: THREE.Group;
  bone: THREE.Bone;
  /** Facing axis expressed in the head bone's own frame, for the per-frame turn-away cull. */
  normalBoneLocal: THREE.Vector3;
  /** Lateral axis in the same frame, so we can tell which eye the lens is on the near side of. */
  sideBoneLocal: THREE.Vector3;
  eyes: Array<{ obj: THREE.Object3D; sgn: number }>;
}

function centroidOf(points: THREE.Vector3[]): THREE.Vector3 | null {
  if (points.length < 30) return null;
  const c = new THREE.Vector3();
  for (const p of points) c.add(p);
  return c.multiplyScalar(1 / points.length);
}

export function createAnimeFace(
  model: THREE.Object3D,
  palette: AnimePalette
): AnimeFaceHandle | null {
  let target: THREE.SkinnedMesh | null = null;
  model.traverse((o) => {
    if (!target && (o as THREE.SkinnedMesh).isSkinnedMesh) target = o as THREE.SkinnedMesh;
  });
  const mesh = target as THREE.SkinnedMesh | null;
  if (!mesh) return null;
  const geo = mesh.geometry;
  const position = geo.getAttribute("position");
  const skinIndex = geo.getAttribute("skinIndex");
  const skinWeight = geo.getAttribute("skinWeight");
  const bones = mesh.skeleton?.bones ?? [];
  if (!position || !skinIndex || !skinWeight || bones.length === 0) return null;
  if (bones.some((b) => !b.name)) return null;

  const groups = new Map<string, THREE.Vector3[]>();
  for (let i = 0; i < position.count; i++) {
    let bestW = -1;
    let bestName = "";
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(i, k);
      if (w <= bestW) continue;
      const name = bones[skinIndex.getComponent(i, k)]?.name;
      if (name) {
        bestW = w;
        bestName = name;
      }
    }
    if (bestW < 0.4) continue;
    const key = bestName.toLowerCase();
    let arr = groups.get(key);
    if (!arr) {
      arr = [];
      groups.set(key, arr);
    }
    arr.push(new THREE.Vector3().fromBufferAttribute(position, i));
  }

  const pick = (prefixes: string[]): THREE.Vector3[] => {
    const out: THREE.Vector3[] = [];
    for (const [key, pts] of groups) {
      if (prefixes.some((p) => key.includes(p))) out.push(...pts);
    }
    return out;
  };

  const leftC = centroidOf(pick(["leftshoulder", "leftupperarm", "leftforearm", "lefthand"]));
  const rightC = centroidOf(pick(["rightshoulder", "rightupperarm", "rightforearm", "righthand"]));
  const headPts = pick(["head", "top", "neck"]);
  const headC = centroidOf(headPts);
  const hipC = centroidOf(pick(["hip", "waist"]));
  if (!leftC || !rightC || !headC || !hipC || headPts.length < 60) return null;

  const headBoneName = headPts.length
    ? [...groups.entries()]
        .filter(([k]) => k === "head" || k === "top")
        .sort((a, b) => b[1].length - a[1].length)[0]?.[0]
    : undefined;
  const headBone =
    bones.find((b) => b.name.toLowerCase() === headBoneName) ??
    bones.find((b) => /head|skull/i.test(b.name));
  if (!headBone) return null;

  const side0 = leftC.clone().sub(rightC).normalize();
  const up = headC.clone().sub(hipC).normalize();
  const forward = side0.clone().cross(up).normalize();
  // re-orthogonalise the lateral axis against the (forward, up) pair
  const side = forward.clone().cross(up).normalize();

  let depth = 0;
  let latMin = Infinity;
  let latMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  const d = new THREE.Vector3();
  for (const p of headPts) {
    d.copy(p).sub(headC);
    depth = Math.max(depth, d.dot(forward));
    const lat = d.dot(side);
    latMin = Math.min(latMin, lat);
    latMax = Math.max(latMax, lat);
    yMin = Math.min(yMin, p.y);
    yMax = Math.max(yMax, p.y);
  }
  const headH = yMax - yMin;
  if (depth < 0.02 || headH < 0.05) return null;
  const halfWidth = (latMax - latMin) / 2;

  // Children below are authored in *mesh* space, but the group is parented to a bone, so
  // pre-multiply by that bone's bind inverse: skinning maps a mesh-space point v to
  // boneWorld · boneInverse · v, and a bone child lands at boneWorld · local. Setting
  // local = boneInverse · v makes the disc follow the exact same transform the skin does.
  const headIdx = bones.indexOf(headBone);
  const bindInverse = mesh.skeleton?.boneInverses?.[headIdx];
  if (!bindInverse) return null;

  const group = new THREE.Group();
  group.name = "AnimeFace";
  group.matrixAutoUpdate = false;
  group.matrix.copy(bindInverse);
  group.matrixWorldNeedsUpdate = true;

  // Local basis: X → lateral, Y → vertical, Z → facing out of the face.
  const basis = new THREE.Matrix4().makeBasis(side, up, forward);
  const faceQuat = new THREE.Quaternion().setFromRotationMatrix(basis);

  const eyeW = headH * 0.105;
  const eyeH = headH * 0.15;
  const spacing = halfWidth * 0.34;
  const drop = headH * 0.205;

  const disc = (radius: number, color: string, z: number) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: z,
      polygonOffsetUnits: z,
      fog: false,
    });
    const m = new THREE.Mesh(new THREE.CircleGeometry(1, 28), mat);
    m.scale.set(eyeW * radius, eyeH * radius, 1);
    m.position.z = z * 0.004;
    m.renderOrder = 3;
    m.frustumCulled = false;
    m.userData.isAnimeFace = true;
    return m;
  };

  // The face is not a sphere: at the lateral offset of an eye the surface sits much shallower
  // than the fringe's max protrusion, so a single shared depth leaves the discs floating in
  // air (visible as a ring poking through the hair in profile). Sample the real surface depth
  // in a window around each eye instead.
  const band = headH * 0.12;
  const eyeDepthFor = (sgn: number): number => {
    const target = spacing * sgn;
    let best = -Infinity;
    let seen = 0;
    for (const p of headPts) {
      d.copy(p).sub(headC);
      const lat = d.dot(side);
      if (Math.abs(lat - target) > band) continue;
      const v = p.y - headC.y;
      if (v > band || v < -headH * 0.55) continue;
      best = Math.max(best, d.dot(forward));
      seen++;
    }
    return seen > 0 && Number.isFinite(best) ? best : depth * 0.6;
  };
  const dL = eyeDepthFor(-1);
  const dR = eyeDepthFor(1);
  const eyeNodes: Array<{ obj: THREE.Object3D; sgn: number }> = [];

  for (const sgn of [-1, 1]) {
    const eye = new THREE.Group();
    eye.frustumCulled = false;
    eye.position
      .copy(headC)
      .addScaledVector(forward, (sgn < 0 ? dL : dR) + headH * 0.012)
      .addScaledVector(side, spacing * sgn)
      .addScaledVector(up, -drop);
    eye.quaternion.copy(faceQuat);
    eye.add(disc(1.0, "#141826", 0)); // lash ring
    eye.add(disc(0.84, "#3f8fc0", 1)); // iris, palette-cooled
    eye.add(disc(0.42, "#101724", 2)); // pupil
    const hl = disc(0.3, "#ffffff", 3);
    hl.position.x = -eyeW * 0.3;
    hl.position.y = eyeH * 0.34;
    hl.position.z = 0.012;
    eye.add(hl);
    group.add(eye);
    eyeNodes.push({ obj: eye, sgn });
  }

  // Parenting to the bone means the clip drives the eyes for free, in every frame.
  headBone.add(group);
  headBone.updateMatrixWorld(true);

  // bindInverse maps mesh space → bone space, so the facing axis transforms with it too.
  const normalBoneLocal = forward.clone().transformDirection(bindInverse);
  const sideBoneLocal = side.clone().transformDirection(bindInverse);
  void palette;
  return { group, bone: headBone, normalBoneLocal, sideBoneLocal, eyes: eyeNodes };
}

/**
 * The eyes are flat discs tangent to a curved face, so near profile they would project as a
 * thin ring floating off the silhouette. Anime layouts hand-draw a single eye there instead;
 * for a procedural pass the honest move is to fade the pair out before that reads as an artefact.
 */
export function updateAnimeFace(
  face: AnimeFaceHandle | null,
  cameraPosition: THREE.Vector3,
  faceOn = 0.15,
  eyeOff = -0.72
): void {
  if (!face) return;
  const q = face.bone.getWorldQuaternion(_faceQuat);
  const n = _faceNormal.copy(face.normalBoneLocal).applyQuaternion(q);
  const lat = _faceSide.copy(face.sideBoneLocal).applyQuaternion(q);
  const p = face.bone.getWorldPosition(_facePos);
  const toCam0 = _faceView.copy(cameraPosition).sub(p).normalize();
  const turn = n.dot(toCam0);
  face.group.visible = turn >= faceOn;
  if (!face.group.visible) return;

  // The animated bone matrix can carry non-uniform scale, so the transformed axes are not
  // guaranteed orthonormal — Gram-Schmidt them, otherwise the facing dot and the lateral dot
  // disagree and an eye closes head-on. After this, turn = cos(theta) and lat = sin(theta)
  // for the real angle between the face and the lens.
  const perp = _faceTmp.copy(n).multiplyScalar(turn);
  const view = _faceView2.copy(toCam0).sub(perp);
  if (view.lengthSq() < 1e-8) return;
  view.normalize();
  lat.addScaledVector(n, -lat.dot(n));
  if (lat.lengthSq() < 1e-8) return;
  lat.normalize();

  // Anime layouts keep both eyes well into the 3/4 range, then close the far one and let the
  // near one carry the face, instead of both vanishing at once. Which side the lens sits on
  // decides the survivor, so this tracks the head turning *and* the camera orbiting it.
  const side = lat.dot(view);
  for (const eye of face.eyes) {
    eye.obj.visible = eye.sgn * side >= eyeOff;
  }
}

const _faceQuat = new THREE.Quaternion();
const _faceNormal = new THREE.Vector3();
const _faceSide = new THREE.Vector3();
const _faceTmp = new THREE.Vector3();
const _faceView2 = new THREE.Vector3();
const _facePos = new THREE.Vector3();
const _faceView = new THREE.Vector3();

/** Ink hull: a back-face-only copy pushed outward in clip space → screen-constant line weight. */
function createOutlineMesh(mesh: THREE.Mesh, cfg: AnimeLookConfig): THREE.Mesh | null {
  const geo = mesh.geometry;
  if (!geo.getAttribute("normal")) return null;

  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(cfg.palette.line),
    side: THREE.BackSide,
    transparent: false,
    fog: true,
  });
  // `attribute vec3 normal` is always declared by three's vertex prefix, so this injection
  // is safe for both Mesh and SkinnedMesh (skinning happens before <project_vertex>).
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uUfuqOutline = { value: cfg.outlineWidth };
    shader.vertexShader =
      "uniform float uUfuqOutline;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        {
          vec3 ufuqN = normalize( normalMatrix * normal );
          // w-scaled offset keeps the line the same pixel width at every depth
          gl_Position.xyz += ufuqN * uUfuqOutline * gl_Position.w;
        }`
      );
  };
  mat.customProgramCacheKey = () => `ufuq-anime-outline-${cfg.outlineWidth.toFixed(5)}`;

  let outline: THREE.Mesh;
  if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
    const src = mesh as THREE.SkinnedMesh;
    const sk = new THREE.SkinnedMesh(geo, mat);
    // bind() recomputes bindMatrixInverse from bindMatrix in r187 (2-arg signature)
    sk.bind(src.skeleton, src.bindMatrix);
    outline = sk;
  } else {
    outline = new THREE.Mesh(geo, mat);
  }
  outline.name = `${mesh.name || "mesh"}__ink`;
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.frustumCulled = false; // geometry lives far from its local origin in some imports
  outline.renderOrder = -1;
  outline.userData.isAnimeOutline = true;
  return outline;
}

function toToonMaterial(
  source: THREE.Material,
  gradientMap: THREE.DataTexture
): THREE.MeshToonMaterial {
  const std = source as THREE.MeshStandardMaterial;
  const toon = new THREE.MeshToonMaterial({
    gradientMap,
    color: std.color ? std.color.clone() : new THREE.Color("#ffffff"),
    map: (std as unknown as { map?: THREE.Texture }).map ?? null,
    emissive: std.emissive ? std.emissive.clone() : new THREE.Color(0x000000),
    side: std.side ?? THREE.FrontSide,
    transparent: std.transparent ?? false,
    opacity: std.opacity ?? 1,
    alphaTest: std.alphaTest ?? 0,
    wireframe: std.wireframe ?? false,
    fog: std.fog ?? true,
  });
  if (std.vertexColors) toon.vertexColors = true;
  toon.name = std.name ? `${std.name}_toon` : "ufuq_toon";
  return toon;
}

/**
 * Convert a spawned model to cel shading. Idempotent: re-applying replaces the previous
 * pass instead of stacking outlines.
 */
export function applyAnimeLook(
  model: THREE.Object3D,
  cfg: AnimeLookConfig
): AnimeLookHandle | null {
  if (!cfg.enabled) return null;

  const handle: AnimeLookHandle = {
    originals: new Map(),
    outlines: [],
    painted: [],
    gradientMap: createCelGradientMap(cfg.celBands),
    face: null,
  };

  const meshes: THREE.Mesh[] = [];
  model.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !o.userData.isAnimeOutline) meshes.push(o as THREE.Mesh);
  });
  if (meshes.length === 0) return null;

  // Bind box must come from the bind pose: skinning would otherwise report the current
  // animated frame and shift every zone threshold as the clip plays.
  const bindBox = new THREE.Box3();
  for (const mesh of meshes) {
    const geo = mesh.geometry;
    const pos = geo.getAttribute("position");
    if (!pos) continue;
    geo.computeBoundingBox();
    if (geo.boundingBox) bindBox.union(geo.boundingBox);
  }
  if (bindBox.isEmpty()) bindBox.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 2, 0.5));

  for (const mesh of meshes) {
    handle.originals.set(mesh, Array.isArray(mesh.material) ? [...mesh.material] : mesh.material);

    if (cfg.zonePaint) {
      if (paintSkeletalZones(mesh, cfg.palette, bindBox)) {
        handle.painted.push(mesh);
        // vertex colours carry the palette from here — the base material must not tint it away
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          (m as THREE.MeshStandardMaterial).vertexColors = true;
          if ((m as THREE.MeshStandardMaterial).color) {
            (m as THREE.MeshStandardMaterial).color.set("#ffffff");
          }
        }
      }
    }

    const toonMats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) =>
      toToonMaterial(m, handle.gradientMap)
    );
    for (const t of toonMats) t.vertexColors = handle.painted.includes(mesh) || t.vertexColors;
    mesh.material = Array.isArray(mesh.material) ? toonMats : toonMats[0];

    if (cfg.outline) {
      const ink = createOutlineMesh(mesh, cfg);
      if (ink) {
        mesh.parent?.add(ink);
        handle.outlines.push(ink);
      }
    }
  }

  // Eyes last: they need the skeleton (untouched by the material swap) and must not be
  // swept up by the outline/zone traversal above.
  if (cfg.eyes) {
    handle.face = createAnimeFace(model, cfg.palette);
  }

  return handle;
}

export function disposeAnimeLook(model: THREE.Object3D, handle: AnimeLookHandle | null): void {
  if (!handle) return;
  for (const ink of handle.outlines) {
    ink.parent?.remove(ink);
    (ink.material as THREE.Material)?.dispose();
  }
  for (const [mesh, mats] of handle.originals) {
    mesh.material = mats;
    const geo = mesh.geometry;
    if (geo.getAttribute("color")) {
      geo.deleteAttribute("color");
    }
  }
  const face = handle.face;
  if (face) {
    face.group.traverse((o) => {
      const m = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh) : null;
      if (m) {
        m.geometry.dispose();
        const mm = m.material as THREE.Material | THREE.Material[];
        if (Array.isArray(mm)) mm.forEach((x) => x.dispose());
        else mm?.dispose();
      }
    });
    face.group.parent?.remove(face.group);
  }
  handle.gradientMap.dispose();
  void model;
}

/**
 * Anime key/fill/rim rig. Cel shading lives or dies on the rim: a cool backlight separates
 * the hair and shoulders from the sky the way a hand-inked cel would.
 */
export interface AnimeLightRig {
  group: THREE.Group;
  rim: THREE.DirectionalLight;
  fill: THREE.HemisphereLight;
  key: THREE.DirectionalLight;
}

export function createAnimeLightRig(): AnimeLightRig {
  const group = new THREE.Group();
  group.name = "AnimeLightRig";

  const key = new THREE.DirectionalLight("#fff4e0", 2.35);
  key.position.set(4.2, 6.4, 4.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 40;
  key.shadow.bias = -0.0012;

  const rim = new THREE.DirectionalLight("#7fb2ff", 2.9);
  rim.position.set(-3.4, 2.6, -5.4);

  const fill = new THREE.HemisphereLight("#cfe0ff", "#1b2136", 0.85);

  group.add(key, rim, fill);
  return { group, key, rim, fill };
}

/**
 * Falling sakura — the single cheapest "anime film" read a scene can get.
 * Pure CPU point field, no textures, no physics: ~600 sprites at ~0 draw calls extra.
 */
export interface PetalField {
  points: THREE.Points;
  update: (dt: number, t: number, wind: number) => void;
  dispose: () => void;
}

export function createPetalField(opts?: {
  count?: number;
  area?: number;
  colorA?: string;
  colorB?: string;
  height?: number;
}): PetalField {
  const count = Math.max(1, Math.min(4000, opts?.count ?? 620));
  const area = opts?.area ?? 16;
  const height = opts?.height ?? 9;
  const colorA = new THREE.Color(opts?.colorA ?? "#ffc7dd");
  const colorB = new THREE.Color(opts?.colorB ?? "#fff3f7");

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3); // phase, fall speed, spin

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * area;
    positions[i * 3 + 1] = Math.random() * height;
    positions[i * 3 + 2] = (Math.random() - 0.5) * area;
    const mix = Math.random();
    const col = colorA.clone().lerp(colorB, mix);
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
    seeds[i * 3] = Math.random() * Math.PI * 2;
    seeds[i * 3 + 1] = 0.28 + Math.random() * 0.5;
    seeds[i * 3 + 2] = 0.4 + Math.random() * 1.2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height / 2, 0), area);

  const mat = new THREE.PointsMaterial({
    size: 0.075,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.NormalBlending,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  points.name = "PetalField";
  points.frustumCulled = false;
  points.renderOrder = 2;

  let clock = 0;
  const attribute = geo.getAttribute("position") as THREE.BufferAttribute;

  return {
    points,
    update(dt: number, _t: number, wind: number) {
      clock += dt;
      const arr = attribute.array as Float32Array;
      for (let i = 0; i < count; i++) {
        const phase = seeds[i * 3];
        const fall = seeds[i * 3 + 1];
        const spin = seeds[i * 3 + 2];
        arr[i * 3 + 1] -= fall * dt * 1.35;
        arr[i * 3] += (wind * 0.22 + Math.sin(clock * spin + phase) * 0.28) * dt;
        arr[i * 3 + 2] += Math.cos(clock * spin * 0.7 + phase) * 0.2 * dt;
        if (arr[i * 3 + 1] < -0.15) {
          arr[i * 3 + 1] = height;
          arr[i * 3] = (Math.random() - 0.5) * area;
          arr[i * 3 + 2] = (Math.random() - 0.5) * area;
        }
        if (arr[i * 3] > area / 2) arr[i * 3] = -area / 2;
        if (arr[i * 3] < -area / 2) arr[i * 3] = area / 2;
      }
      attribute.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
