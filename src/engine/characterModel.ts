import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import {
  CHARACTER_METADATA_KEY,
  CHARACTER_SCHEMA_VERSION,
  normalizeCharacterConfig,
  type CharacterConfig,
  type CharacterPose,
} from "./character";

export interface CharacterModel {
  root: THREE.Group;
  animations: THREE.AnimationClip[];
}

interface RigDimensions {
  unit: number;
  hipHeight: number;
  torsoLength: number;
  torsoWidth: number;
  torsoDepth: number;
  headRadius: number;
  armLength: number;
  legLength: number;
}

type EulerTuple = [number, number, number];

function mesh(
  parent: THREE.Object3D,
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: EulerTuple = [0, 0, 0],
  rotation: EulerTuple = [0, 0, 0]
): THREE.Mesh {
  const result = new THREE.Mesh(geometry, material);
  result.name = name;
  result.position.set(...position);
  result.rotation.set(...rotation);
  result.castShadow = true;
  result.receiveShadow = true;
  parent.add(result);
  return result;
}

function group(
  parent: THREE.Object3D,
  name: string,
  position: EulerTuple = [0, 0, 0]
): THREE.Group {
  const result = new THREE.Group();
  result.name = name;
  result.position.set(...position);
  parent.add(result);
  return result;
}

function capsule(
  parent: THREE.Object3D,
  name: string,
  radius: number,
  length: number,
  material: THREE.Material,
  position: EulerTuple
): THREE.Mesh {
  return mesh(
    parent,
    name,
    new THREE.CapsuleGeometry(radius, Math.max(0.01, length - radius * 2), 4, 8),
    material,
    position
  );
}

function dimensions(config: CharacterConfig): RigDimensions {
  const unit = config.height / 1.8;
  const legLength = 0.78 * unit * config.legLength;
  const torsoLength = 0.46 * unit * config.build;
  const torsoWidth = 0.43 * unit * config.build;
  const torsoDepth = 0.25 * unit * config.build;
  const headRadius = 0.18 * unit * config.headSize;
  return {
    unit,
    hipHeight: legLength + 0.07 * unit,
    torsoLength,
    torsoWidth,
    torsoDepth,
    headRadius,
    armLength: 0.62 * unit * config.armLength,
    legLength,
  };
}

function poseEuler(
  pose: CharacterPose,
  side: "left" | "right",
  armAngle: number
): EulerTuple {
  const sign = side === "left" ? -1 : 1;
  const manualX = THREE.MathUtils.degToRad(armAngle);
  if (pose === "wave" && side === "right") return [manualX, 0, 2.15];
  if (pose === "action") {
    return side === "left"
      ? [-0.55 + manualX, 0, -0.35]
      : [0.65 + manualX, 0, 0.35];
  }
  return [manualX, 0, sign * 0.08];
}

function setPose(
  rig: {
    leftArm: THREE.Group;
    rightArm: THREE.Group;
    leftLeg: THREE.Group;
    rightLeg: THREE.Group;
    head: THREE.Group;
  },
  config: CharacterConfig
): void {
  const { pose, armAngle, legAngle } = config;
  const manualLeg = THREE.MathUtils.degToRad(legAngle);
  rig.leftArm.rotation.set(...poseEuler(pose, "left", armAngle));
  rig.rightArm.rotation.set(...poseEuler(pose, "right", armAngle));
  rig.leftLeg.rotation.set(manualLeg + (pose === "action" ? -0.18 : 0), 0, 0);
  rig.rightLeg.rotation.set(-manualLeg + (pose === "action" ? 0.18 : 0), 0, 0);
  rig.head.rotation.set(pose === "action" ? -0.08 : 0, 0, 0);
}

function quaternionTrack(
  nodeName: string,
  times: number[],
  eulers: EulerTuple[],
  xOffset = 0
): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  for (const euler of eulers) {
    const quaternion = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(euler[0] + xOffset, euler[1], euler[2])
    );
    values.push(...quaternion.toArray());
  }
  return new THREE.QuaternionKeyframeTrack(
    `${nodeName}.quaternion`,
    times,
    values
  );
}

function positionTrack(
  nodeName: string,
  times: number[],
  positions: EulerTuple[]
): THREE.VectorKeyframeTrack {
  return new THREE.VectorKeyframeTrack(
    `${nodeName}.position`,
    times,
    positions.flat()
  );
}

/** Build the two gameplay clips as real glTF animation tracks, not CSS tricks. */
function createAnimations(
  dim: RigDimensions,
  config: CharacterConfig
): THREE.AnimationClip[] {
  const armOffset = THREE.MathUtils.degToRad(config.armAngle);
  const legOffset = THREE.MathUtils.degToRad(config.legAngle);
  const times = [0, 0.5, 1, 1.5, 2];
  const idleArmLeft: EulerTuple[] = [
    [0, 0, -0.08],
    [0.04, 0, -0.1],
    [0, 0, -0.08],
    [-0.04, 0, -0.06],
    [0, 0, -0.08],
  ];
  const idleArmRight: EulerTuple[] = idleArmLeft.map(([x, y, z]) => [x, y, -z]);
  const idleHips: EulerTuple[] = times.map((_, index) => [
    0,
    dim.hipHeight + (index === 1 || index === 3 ? 0.012 * dim.unit : 0),
    0,
  ]);
  const idle = new THREE.AnimationClip("Idle", 2, [
    positionTrack("Hips", times, idleHips),
    quaternionTrack("LeftArm", times, idleArmLeft, armOffset),
    quaternionTrack("RightArm", times, idleArmRight, armOffset),
    quaternionTrack("Head", times, [
      [0, -0.04, 0],
      [0.02, 0.04, 0],
      [0, -0.04, 0],
      [-0.02, 0.04, 0],
      [0, -0.04, 0],
    ]),
  ]);

  const walkTimes = [0, 0.25, 0.5, 0.75, 1];
  const walkLeftArm: EulerTuple[] = [
    [0.55, 0, -0.08],
    [0, 0, -0.08],
    [-0.55, 0, -0.08],
    [0, 0, -0.08],
    [0.55, 0, -0.08],
  ];
  const walkRightArm: EulerTuple[] = walkLeftArm.map(
    ([x, y, z]): EulerTuple => [-x, y, -z]
  );
  const walkLeftLeg: EulerTuple[] = [
    [-0.55, 0, 0],
    [0, 0, 0],
    [0.55, 0, 0],
    [0, 0, 0],
    [-0.55, 0, 0],
  ];
  const walkRightLeg: EulerTuple[] = walkLeftLeg.map(
    ([x, y, z]): EulerTuple => [-x, y, z]
  );
  const walkHips = walkTimes.map((_, index) => [
    0,
    dim.hipHeight + (index % 2 === 0 ? 0 : 0.025 * dim.unit),
    0,
  ] as EulerTuple);
  const walk = new THREE.AnimationClip("Walk", 1, [
    positionTrack("Hips", walkTimes, walkHips),
    quaternionTrack("LeftArm", walkTimes, walkLeftArm, armOffset),
    quaternionTrack("RightArm", walkTimes, walkRightArm, armOffset),
    quaternionTrack("LeftLeg", walkTimes, walkLeftLeg, legOffset),
    quaternionTrack("RightLeg", walkTimes, walkRightLeg, -legOffset),
  ]);

  const waveTimes = [0, 0.5, 1, 1.5, 2];
  const wave = new THREE.AnimationClip("Wave", 2, [
    quaternionTrack("RightArm", waveTimes, [
      [0, 0, 0.08],
      [0, 0, 2.15],
      [0.15, 0, 2.35],
      [-0.15, 0, 2.35],
      [0, 0, 2.15],
    ], armOffset),
    quaternionTrack("Head", waveTimes, [
      [0, 0, 0],
      [0, -0.12, -0.08],
      [0, 0.12, 0.08],
      [0, -0.12, -0.08],
      [0, 0, 0],
    ]),
  ]);
  return [idle, walk, wave];
}

/**
 * A self-contained, low-poly character with named transform joints. Keeping the
 * joints as nodes (rather than baking a single mesh) makes the GLB editable in
 * Blender, three.js, and Ufuq's existing animation system.
 */
export function createCharacterModel(value: unknown): CharacterModel {
  const config = normalizeCharacterConfig(value);
  const dim = dimensions(config);
  const root = new THREE.Group();
  root.name = "CharacterRoot";
  // Self-describing metadata survives download → re-import through any glTF tool.
  root.userData[CHARACTER_METADATA_KEY] = {
    schemaVersion: CHARACTER_SCHEMA_VERSION,
    height: config.height,
    category: config.archetype === "guardian" ? "robot" : "character",
  };

  const materials = {
    skin: new THREE.MeshStandardMaterial({
      color: config.skinTone,
      roughness: 0.72,
      metalness: 0,
      flatShading: true,
    }),
    primary: new THREE.MeshStandardMaterial({
      color: config.primaryColor,
      roughness: 0.52,
      metalness: 0.12,
      flatShading: true,
    }),
    secondary: new THREE.MeshStandardMaterial({
      color: config.secondaryColor,
      roughness: 0.62,
      metalness: 0.18,
      flatShading: true,
    }),
    accent: new THREE.MeshStandardMaterial({
      color: config.accentColor,
      roughness: 0.38,
      metalness: 0.35,
      emissive: config.accentColor,
      emissiveIntensity: 0.08,
      flatShading: true,
    }),
    dark: new THREE.MeshStandardMaterial({
      color: "#111827",
      roughness: 0.6,
      metalness: 0.15,
    }),
    eye: new THREE.MeshStandardMaterial({
      color: "#f8fafc",
      roughness: 0.25,
      metalness: 0,
    }),
    visor: new THREE.MeshStandardMaterial({
      color: config.accentColor,
      roughness: 0.18,
      metalness: 0.65,
      transparent: true,
      opacity: 0.82,
    }),
  };

  const hips = group(root, "Hips", [0, dim.hipHeight, 0]);
  const torso = group(hips, "Torso");
  mesh(
    torso,
    "TorsoMesh",
    new THREE.CapsuleGeometry(
      dim.torsoWidth * 0.42,
      Math.max(0.02, dim.torsoLength - dim.torsoWidth * 0.84),
      4,
      10
    ),
    materials.primary,
    [0, dim.torsoLength * 0.5, 0]
  );
  mesh(
    torso,
    "Belt",
    new THREE.BoxGeometry(dim.torsoWidth * 0.88, 0.065 * dim.unit, dim.torsoDepth * 1.02),
    materials.secondary,
    [0, 0.08 * dim.unit, 0]
  );
  mesh(
    torso,
    "ChestAccent",
    new THREE.BoxGeometry(dim.torsoWidth * 0.38, 0.12 * dim.unit, 0.025 * dim.unit),
    materials.accent,
    [0, dim.torsoLength * 0.7, dim.torsoDepth * 0.53]
  );

  const head = group(torso, "Head", [
    0,
    dim.torsoLength + dim.headRadius * 0.9 + 0.045 * dim.unit,
    0,
  ]);
  mesh(
    head,
    "HeadMesh",
    new THREE.SphereGeometry(dim.headRadius, 16, 12),
    materials.skin
  );
  mesh(
    head,
    "Hair",
    new THREE.SphereGeometry(dim.headRadius * 1.02, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
    materials.secondary,
    [0, dim.headRadius * 0.22, 0]
  );
  for (const side of [-1, 1]) {
    mesh(
      head,
      side < 0 ? "LeftEye" : "RightEye",
      new THREE.SphereGeometry(dim.headRadius * 0.105, 8, 6),
      materials.eye,
      [side * dim.headRadius * 0.34, dim.headRadius * 0.12, dim.headRadius * 0.91]
    );
    mesh(
      head,
      side < 0 ? "LeftPupil" : "RightPupil",
      new THREE.SphereGeometry(dim.headRadius * 0.052, 8, 6),
      materials.dark,
      [side * dim.headRadius * 0.34, dim.headRadius * 0.12, dim.headRadius * 0.99]
    );
  }
  mesh(
    head,
    "Mouth",
    new THREE.BoxGeometry(dim.headRadius * 0.32, dim.headRadius * 0.045, 0.012 * dim.unit),
    materials.dark,
    [0, -dim.headRadius * 0.35, dim.headRadius * 0.94]
  );

  if (config.accessories.visor || config.archetype === "guardian") {
    mesh(
      head,
      "Visor",
      new THREE.BoxGeometry(dim.headRadius * 1.55, dim.headRadius * 0.38, dim.headRadius * 0.16),
      materials.visor,
      [0, dim.headRadius * 0.18, dim.headRadius * 0.88]
    );
  }
  if (config.archetype === "explorer") {
    mesh(
      head,
      "HatBrim",
      new THREE.CylinderGeometry(dim.headRadius * 1.35, dim.headRadius * 1.35, 0.035 * dim.unit, 16),
      materials.secondary,
      [0, dim.headRadius * 0.72, 0]
    );
    mesh(
      head,
      "HatTop",
      new THREE.CylinderGeometry(dim.headRadius * 0.72, dim.headRadius * 0.9, dim.headRadius * 0.65, 16),
      materials.primary,
      [0, dim.headRadius * 1.02, 0]
    );
  }
  if (config.accessories.antenna) {
    mesh(
      torso,
      "Antenna",
      new THREE.CylinderGeometry(0.012 * dim.unit, 0.012 * dim.unit, 0.3 * dim.unit, 6),
      materials.accent,
      [dim.torsoWidth * 0.32, dim.torsoLength * 1.04, -dim.torsoDepth * 0.3]
    );
    mesh(
      torso,
      "AntennaTip",
      new THREE.SphereGeometry(0.035 * dim.unit, 8, 6),
      materials.accent,
      [dim.torsoWidth * 0.32, dim.torsoLength * 1.2, -dim.torsoDepth * 0.3]
    );
  }

  const armRadius = 0.075 * dim.unit * Math.min(1.25, config.build);
  const forearmLength = dim.armLength * 0.46;
  const upperArmLength = dim.armLength * 0.54;
  const shoulderX = dim.torsoWidth * 0.55 + armRadius;
  const leftArm = group(torso, "LeftArm", [-shoulderX, dim.torsoLength * 0.82, 0]);
  const rightArm = group(torso, "RightArm", [shoulderX, dim.torsoLength * 0.82, 0]);
  for (const [side, arm] of [["Left", leftArm], ["Right", rightArm]] as const) {
    capsule(arm, `${side}UpperArmMesh`, armRadius, upperArmLength, materials.primary, [0, -upperArmLength * 0.5, 0]);
    const forearm = group(arm, `${side}Forearm`, [0, -upperArmLength, 0]);
    capsule(forearm, `${side}ForearmMesh`, armRadius * 0.88, forearmLength, materials.skin, [0, -forearmLength * 0.5, 0]);
    mesh(
      forearm,
      `${side}Hand`,
      new THREE.SphereGeometry(armRadius * 1.02, 10, 8),
      materials.skin,
      [0, -forearmLength, 0]
    );
  }
  if (config.archetype === "guardian") {
    for (const [side, arm] of [["Left", leftArm], ["Right", rightArm]] as const) {
      mesh(
        arm,
        `${side}ShoulderPad`,
        new THREE.SphereGeometry(armRadius * 1.5, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
        materials.accent,
        [0, 0.02 * dim.unit, 0],
        [0, 0, side === "Left" ? -0.25 : 0.25]
      );
    }
  }

  const legRadius = 0.09 * dim.unit * Math.min(1.25, config.build);
  const hipX = dim.torsoWidth * 0.25;
  const leftLeg = group(hips, "LeftLeg", [-hipX, 0, 0]);
  const rightLeg = group(hips, "RightLeg", [hipX, 0, 0]);
  for (const [side, leg] of [["Left", leftLeg], ["Right", rightLeg]] as const) {
    capsule(leg, `${side}LegMesh`, legRadius, dim.legLength, materials.secondary, [0, -dim.legLength * 0.5, 0]);
    mesh(
      leg,
      `${side}Boot`,
      new THREE.BoxGeometry(legRadius * 2.15, 0.12 * dim.unit, 0.25 * dim.unit),
      materials.dark,
      [0, -dim.legLength + 0.025 * dim.unit, 0.07 * dim.unit]
    );
  }

  if (config.accessories.cape) {
    mesh(
      torso,
      "Cape",
      new THREE.BoxGeometry(dim.torsoWidth * 0.9, dim.torsoLength * 1.35, 0.025 * dim.unit),
      materials.secondary,
      [0, dim.torsoLength * 0.35, -dim.torsoDepth * 0.62],
      [-0.08, 0, 0]
    );
  }
  if (config.accessories.backpack) {
    mesh(
      torso,
      "Backpack",
      new THREE.BoxGeometry(dim.torsoWidth * 0.62, dim.torsoLength * 0.58, dim.torsoDepth * 0.42),
      materials.secondary,
      [0, dim.torsoLength * 0.52, -dim.torsoDepth * 0.72]
    );
    mesh(
      torso,
      "BackpackLight",
      new THREE.BoxGeometry(dim.torsoWidth * 0.2, 0.045 * dim.unit, 0.02 * dim.unit),
      materials.accent,
      [0, dim.torsoLength * 0.62, -dim.torsoDepth * 0.95]
    );
  }

  const rig = { leftArm, rightArm, leftLeg, rightLeg, head };
  setPose(rig, config);
  root.updateMatrixWorld(true);

  // Normalize the authored model to the requested height while keeping feet on y=0.
  const initialBox = new THREE.Box3().setFromObject(root);
  const initialSize = initialBox.getSize(new THREE.Vector3());
  const normalization = config.height / Math.max(initialSize.y, 0.001);
  root.scale.setScalar(normalization);
  root.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(root);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  root.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);
  root.updateMatrixWorld(true);

  return { root, animations: createAnimations(dim, config) };
}

/**
 * FileReader is present in browsers but not in Node 22. GLTFExporter uses it for
 * the final GLB assembly, so provide the tiny blob API only when it is missing.
 */
function ensureFileReader(): void {
  if (typeof globalThis.FileReader !== "undefined") return;
  class BlobFileReader {
    result: string | ArrayBuffer | null = null;
    onloadend: (() => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;

    readAsArrayBuffer(blob: Blob): void {
      void blob.arrayBuffer().then((buffer) => {
        this.result = buffer;
        this.onloadend?.();
      }).catch((error) => this.onerror?.(error));
    }

    readAsDataURL(blob: Blob): void {
      void blob.arrayBuffer().then((buffer) => {
        const bytes = new Uint8Array(buffer);
        let binary = "";
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
        }
        this.result = `data:${blob.type || "application/octet-stream"};base64,${globalThis.btoa(binary)}`;
        this.onloadend?.();
      }).catch((error) => this.onerror?.(error));
    }
  }
  (globalThis as unknown as { FileReader: unknown }).FileReader = BlobFileReader;
}

export async function exportCharacterGlb(value: unknown): Promise<ArrayBuffer> {
  ensureFileReader();
  const model = createCharacterModel(value);
  model.root.updateMatrixWorld(true);
  const result = await new GLTFExporter().parseAsync(model.root, {
    binary: true,
    animations: model.animations,
    onlyVisible: true,
  });
  if (!(result instanceof ArrayBuffer)) {
    throw new Error("تعذّر إنشاء ملف GLB ثنائي");
  }
  return result;
}

export function disposeCharacterModel(model: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  model.traverse((object) => {
    const candidate = object as THREE.Mesh;
    if (!candidate.isMesh) return;
    geometries.add(candidate.geometry);
    const candidateMaterials = Array.isArray(candidate.material)
      ? candidate.material
      : [candidate.material];
    for (const material of candidateMaterials) materials.add(material);
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}
