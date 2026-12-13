import type {
  AssetAnalysis,
  AssetCategory,
  AxisKey,
  DetectedJointSuggestion,
  JointKind,
  MechanicalJoint,
} from "./types";

interface GltfJsonLike {
  nodes?: Array<{ name?: string; children?: number[]; mesh?: number; skin?: number }>;
  meshes?: Array<{
    name?: string;
    primitives?: Array<{ indices?: number; attributes?: Record<string, number> }>;
    extras?: { targetNames?: string[] };
  }>;
  accessors?: Array<{ count?: number }>;
  skins?: Array<{ joints?: number[]; name?: string }>;
  materials?: Array<{ name?: string; pbrMetallicRoughness?: unknown }>;
  animations?: Array<{ name?: string }>;
  extensionsUsed?: string[];
  extensionsRequired?: string[];
}

const JOINT_RULES: Array<{
  pattern: RegExp;
  exclude?: RegExp;
  kind: JointKind;
  axis: AxisKey;
  labelAr: (name: string) => string;
  rpm: number;
  minDeg: number;
  maxDeg: number;
  confidence: number;
}> = [
  {
    pattern: /steering[_\s-]?wheel/i,
    kind: "steering",
    axis: "z",
    labelAr: () => "عجلة القيادة",
    rpm: 0,
    minDeg: -120,
    maxDeg: 120,
    confidence: 0.96,
  },
  {
    pattern: /^wheel_(fl|fr|rl|rr)$/i,
    kind: "wheel",
    axis: "x",
    labelAr: (n) => {
      const lower = n.toLowerCase();
      if (lower.endsWith("fl")) return "العجلة الأمامية اليسرى";
      if (lower.endsWith("fr")) return "العجلة الأمامية اليمنى";
      if (lower.endsWith("rl")) return "العجلة الخلفية اليسرى";
      return "العجلة الخلفية اليمنى";
    },
    rpm: 120,
    minDeg: -360,
    maxDeg: 360,
    confidence: 0.98,
  },
  {
    pattern: /^(wheels|wheels_mid|wheels_rear|wheels\.001)$/i,
    kind: "axle",
    axis: "x",
    labelAr: (n) => {
      const lower = n.toLowerCase();
      if (lower.includes("mid")) return "المحور الأوسط";
      if (lower.includes("rear") || lower.includes("001")) return "المحور الخلفي";
      return "المحور الأمامي";
    },
    rpm: 90,
    minDeg: -360,
    maxDeg: 360,
    confidence: 0.94,
  },
  {
    pattern: /prop(clockwise|counterclockwise)/i,
    kind: "rotor",
    axis: "y",
    labelAr: (n) => {
      const lower = n.toLowerCase();
      const dir = lower.includes("counter") ? "عكسية" : "قياسية";
      const pos = lower.includes("front") ? "أمامية" : "خلفية";
      return `مروحة دوّارة ${pos} (${dir})`;
    },
    rpm: 540,
    minDeg: -360,
    maxDeg: 360,
    confidence: 0.97,
  },
  {
    pattern: /^(prop|prop__\d+_?|propeller.*|rotor.*)$/i,
    exclude: /property|prop_box/i,
    kind: "propeller",
    axis: "z",
    labelAr: (n) => (n.includes("2") ? "المروحة اليمنى" : "المروحة اليسرى"),
    rpm: 480,
    minDeg: -360,
    maxDeg: 360,
    confidence: 0.93,
  },
  {
    pattern: /(turret|cannon_base|gun_mount)/i,
    kind: "turret",
    axis: "y",
    labelAr: () => "برج الدوران",
    rpm: 0,
    minDeg: -180,
    maxDeg: 180,
    confidence: 0.9,
  },
  {
    pattern: /(lens|gimbal|camera_head)/i,
    kind: "lens",
    axis: "x",
    labelAr: () => "عدسة الكاميرا المحورية",
    rpm: 0,
    minDeg: -45,
    maxDeg: 65,
    confidence: 0.86,
  },
  {
    pattern: /(door|hatch|flap|rudder|aileron|wiper)/i,
    kind: "hinge",
    axis: "y",
    labelAr: (n) => `مفصل ${n}`,
    rpm: 0,
    minDeg: -75,
    maxDeg: 75,
    confidence: 0.78,
  },
  {
    pattern: /(wheel|tire)/i,
    exclude: /(steering|rim|brake|nut|centre|mixamo)/i,
    kind: "wheel",
    axis: "x",
    labelAr: (n) => `عجلة (${n})`,
    rpm: 100,
    minDeg: -360,
    maxDeg: 360,
    confidence: 0.72,
  },
];

export function detectJointsFromNodeNames(
  nodeNames: string[],
  maxJoints = 12
): DetectedJointSuggestion[] {
  const seen = new Set<string>();
  const results: DetectedJointSuggestion[] = [];

  for (const rawName of nodeNames) {
    const name = rawName.trim();
    if (!name || seen.has(name)) continue;
    // Skip duplicate child "wheel"/"tire" if we already have wheel_fl/fr/rl/rr
    if (
      (name.toLowerCase() === "wheel" || name.toLowerCase() === "tire") &&
      nodeNames.some((n) => /^wheel_(fl|fr|rl|rr)$/i.test(n))
    ) {
      continue;
    }
    for (const rule of JOINT_RULES) {
      if (rule.exclude && rule.exclude.test(name)) continue;
      if (rule.pattern.test(name)) {
        seen.add(name);
        const isCounter = /counter/i.test(name);
        results.push({
          nodeName: name,
          kind: rule.kind,
          axis: rule.axis,
          label: name,
          labelAr: rule.labelAr(name),
          confidence: rule.confidence,
          recommendedRpm: isCounter ? -rule.rpm : rule.rpm,
          minDeg: rule.minDeg,
          maxDeg: rule.maxDeg,
        });
        break;
      }
    }
    if (results.length >= maxJoints) break;
  }

  return results;
}

export function suggestionsToJoints(
  suggestions: DetectedJointSuggestion[],
  autoSpinDefault = false
): MechanicalJoint[] {
  return suggestions.map((s, idx) => ({
    id: `joint_${idx}_${s.nodeName.replace(/[^a-zA-Z0-9]/g, "_")}`,
    label: s.label,
    labelAr: s.labelAr,
    nodeName: s.nodeName,
    kind: s.kind,
    axis: s.axis,
    angleDeg: 0,
    minDeg: s.minDeg,
    maxDeg: s.maxDeg,
    rpm: s.recommendedRpm,
    autoSpin:
      autoSpinDefault &&
      (s.kind === "rotor" || s.kind === "propeller" || s.kind === "wheel" || s.kind === "axle"),
    ...(s.kind === "wheel" && /_(fl|fr)$/i.test(s.nodeName)
      ? { steerAxis: "y" as AxisKey, steerDeg: 0 }
      : {}),
  }));
}

export function analyzeGltfJson(
  json: GltfJsonLike,
  fileName = "model.glb"
): AssetAnalysis {
  const nodes = json.nodes ?? [];
  const meshes = json.meshes ?? [];
  const skins = json.skins ?? [];
  const materials = json.materials ?? [];
  const accessors = json.accessors ?? [];
  const animations = (json.animations ?? []).map(
    (a, i) => a.name || `Clip_${i + 1}`
  );
  const nodeNames = nodes.map((n) => n.name || "").filter(Boolean);

  const boneSet = new Set<number>();
  for (const skin of skins) {
    for (const j of skin.joints ?? []) boneSet.add(j);
  }

  const morphSet = new Set<string>();
  for (const m of meshes) {
    for (const t of m.extras?.targetNames ?? []) morphSet.add(t);
  }

  let triangleEstimate = 0;
  for (const m of meshes) {
    for (const p of m.primitives ?? []) {
      if (typeof p.indices === "number" && accessors[p.indices]?.count) {
        triangleEstimate += Math.floor((accessors[p.indices].count ?? 0) / 3);
      } else if (
        p.attributes?.POSITION !== undefined &&
        accessors[p.attributes.POSITION]?.count
      ) {
        triangleEstimate += Math.floor(
          (accessors[p.attributes.POSITION].count ?? 0) / 3
        );
      }
    }
  }

  const exts = [
    ...(json.extensionsUsed ?? []),
    ...(json.extensionsRequired ?? []),
  ];
  const hasDraco = exts.includes("KHR_draco_mesh_compression");
  const hasPBR = materials.some((m) => Boolean(m.pbrMetallicRoughness));
  const detectedJoints = detectJointsFromNodeNames(nodeNames);

  const lower = fileName.toLowerCase();
  let suggestedCategory: AssetCategory = "prop";
  let defaultSizeM = 1.6;

  if (boneSet.size >= 20 && /robot|mech|bot/i.test(lower + nodeNames.join(" "))) {
    suggestedCategory = "robot";
    defaultSizeM = 1.9;
  } else if (boneSet.size >= 15) {
    suggestedCategory = "character";
    defaultSizeM = 1.82;
  } else if (
    detectedJoints.some((j) => j.kind === "rotor" || j.kind === "propeller") ||
    /air|plane|drone|heli|jet/i.test(lower)
  ) {
    suggestedCategory = "aircraft";
    defaultSizeM = /drone/i.test(lower) ? 1.4 : 8.5;
  } else if (
    detectedJoints.some((j) => j.kind === "wheel" || j.kind === "axle") ||
    /car|truck|rover|tank|vehicle|ferrari/i.test(lower)
  ) {
    suggestedCategory = "vehicle";
    defaultSizeM = /rover|truck|tank/i.test(lower) ? 5.2 : 4.4;
  } else if (meshes.length > 40 || /city|tokyo|building|env/i.test(lower)) {
    suggestedCategory = "environment";
    defaultSizeM = 14;
  }

  const notesAr: string[] = [];
  if (boneSet.size > 0) {
    notesAr.push(
      `تم رصد هيكل عظمي مفصلي يحتوي على ${boneSet.size} عظمة جاهز للتحريك والمزج السلس.`
    );
  }
  if (animations.length > 0) {
    notesAr.push(
      `يتضمن ${animations.length} مقطع حركة مدمج (${animations.slice(0, 4).join("، ")}${animations.length > 4 ? "..." : ""}).`
    );
  }
  if (morphSet.size > 0) {
    notesAr.push(
      `يدعم تعبيرات وتشوهات هندسية (Morph Targets): ${[...morphSet].join("، ")}.`
    );
  }
  if (detectedJoints.length > 0) {
    notesAr.push(
      `اقترح المحلل الذكي ${detectedJoints.length} مفصلًا ميكانيكيًا مستقلًا قابلًا للتحكم والدوران.`
    );
  }
  if (hasPBR) {
    notesAr.push("خامات فيزيائية واقعية (PBR Metallic-Roughness) مفعّلة.");
  }
  if (hasDraco) {
    notesAr.push("النموذج مضغوط بتقنية Draco — فك ضغط WASM محلي سريع.");
  }

  return {
    meshCount: meshes.length,
    nodeCount: nodes.length,
    boneCount: boneSet.size,
    skinCount: skins.length,
    materialCount: materials.length,
    triangleEstimate,
    animations,
    morphTargets: [...morphSet],
    sampleNodes: nodeNames.slice(0, 30),
    detectedJoints,
    hasDraco,
    hasPBR,
    defaultSizeM,
    suggestedCategory,
    notesAr,
  };
}

/**
 * Parses a binary GLB buffer (Node Buffer or Uint8Array) and extracts its JSON chunk.
 */
export function parseGlbBuffer(
  bytes: Uint8Array,
  fileName = "upload.glb"
): AssetAnalysis {
  if (bytes.byteLength < 20) {
    throw new Error("ملف GLB غير صالح أو فارغ");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  // "glTF" in little-endian ASCII = 0x46546C67
  if (magic !== 0x46546c67) {
    // Maybe raw JSON .gltf
    const text = new TextDecoder("utf-8").decode(bytes);
    const json = JSON.parse(text) as GltfJsonLike;
    return analyzeGltfJson(json, fileName);
  }
  const chunkLength = view.getUint32(12, true);
  const chunkType = view.getUint32(16, true);
  // JSON chunk = 0x4E4F534A
  if (chunkType !== 0x4e4f534a || 20 + chunkLength > bytes.byteLength) {
    throw new Error("بنية رأس ملف GLB تالفة");
  }
  const jsonText = new TextDecoder("utf-8").decode(
    bytes.subarray(20, 20 + chunkLength)
  );
  const json = JSON.parse(jsonText) as GltfJsonLike;
  return analyzeGltfJson(json, fileName);
}
