import type { DetectedJointSuggestion } from "./types";

export const CHARACTER_SCHEMA_VERSION = 1 as const;
export const CHARACTER_METADATA_KEY = "ufuqCharacter";

export type CharacterArchetype = "hero" | "guardian" | "explorer";
export type CharacterPose = "idle" | "wave" | "action";

export interface CharacterAccessories {
  visor: boolean;
  cape: boolean;
  backpack: boolean;
  antenna: boolean;
}

export interface CharacterConfig {
  schemaVersion: typeof CHARACTER_SCHEMA_VERSION;
  name: string;
  archetype: CharacterArchetype;
  skinTone: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  /** Overall height in metres. */
  height: number;
  /** Torso and shoulder mass, relative to the default build. */
  build: number;
  headSize: number;
  armLength: number;
  legLength: number;
  /** Manual arm rotation in degrees, applied in addition to the selected pose. */
  armAngle: number;
  /** Manual leg splay/stride in degrees, applied in addition to the selected pose. */
  legAngle: number;
  pose: CharacterPose;
  accessories: CharacterAccessories;
}

export const DEFAULT_CHARACTER: CharacterConfig = {
  schemaVersion: CHARACTER_SCHEMA_VERSION,
  name: "شخصية أُفُق",
  archetype: "hero",
  skinTone: "#c98e68",
  primaryColor: "#2563eb",
  secondaryColor: "#172554",
  accentColor: "#fbbf24",
  height: 1.8,
  build: 1,
  headSize: 1,
  armLength: 1,
  legLength: 1,
  armAngle: 0,
  legAngle: 0,
  pose: "idle",
  accessories: { visor: false, cape: false, backpack: false, antenna: false },
};

export const CHARACTER_PRESETS: CharacterConfig[] = [
  {
    ...DEFAULT_CHARACTER,
    name: "أُفُق البطل",
    archetype: "hero",
    skinTone: "#c98e68",
    primaryColor: "#2563eb",
    secondaryColor: "#172554",
    accentColor: "#fbbf24",
    accessories: { visor: false, cape: true, backpack: false, antenna: false },
  },
  {
    ...DEFAULT_CHARACTER,
    name: "حارس الأفق",
    archetype: "guardian",
    skinTone: "#8d5524",
    primaryColor: "#475569",
    secondaryColor: "#111827",
    accentColor: "#22d3ee",
    height: 1.95,
    build: 1.2,
    pose: "action",
    accessories: { visor: true, cape: false, backpack: true, antenna: false },
  },
  {
    ...DEFAULT_CHARACTER,
    name: "مستكشفة الصحراء",
    archetype: "explorer",
    skinTone: "#d8a47f",
    primaryColor: "#d97706",
    secondaryColor: "#713f12",
    accentColor: "#fde68a",
    height: 1.7,
    build: 0.88,
    accessories: { visor: false, cape: false, backpack: true, antenna: true },
  },
];

const ARCHETYPES: CharacterArchetype[] = ["hero", "guardian", "explorer"];
const POSES: CharacterPose[] = ["idle", "wave", "action"];
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function objectValue(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, fallback: string, maxLength: number): string {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, maxLength)
    : fallback;
}

function color(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX_COLOR.test(value) ? value : fallback;
}

function numberInRange(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

/**
 * Accept only known character values at API boundaries. This keeps old or malformed
 * project payloads renderable without allowing arbitrary Three.js objects or URLs.
 */
export function normalizeCharacterConfig(value: unknown): CharacterConfig {
  const source = objectValue(value);
  const accessories = objectValue(source.accessories);
  const archetype = ARCHETYPES.includes(source.archetype as CharacterArchetype)
    ? (source.archetype as CharacterArchetype)
    : DEFAULT_CHARACTER.archetype;
  const pose = POSES.includes(source.pose as CharacterPose)
    ? (source.pose as CharacterPose)
    : DEFAULT_CHARACTER.pose;

  return {
    schemaVersion: CHARACTER_SCHEMA_VERSION,
    name: text(source.name, DEFAULT_CHARACTER.name, 80),
    archetype,
    skinTone: color(source.skinTone, DEFAULT_CHARACTER.skinTone),
    primaryColor: color(source.primaryColor, DEFAULT_CHARACTER.primaryColor),
    secondaryColor: color(source.secondaryColor, DEFAULT_CHARACTER.secondaryColor),
    accentColor: color(source.accentColor, DEFAULT_CHARACTER.accentColor),
    height: numberInRange(source.height, DEFAULT_CHARACTER.height, 1.2, 2.4),
    build: numberInRange(source.build, DEFAULT_CHARACTER.build, 0.7, 1.5),
    headSize: numberInRange(source.headSize, DEFAULT_CHARACTER.headSize, 0.75, 1.35),
    armLength: numberInRange(source.armLength, DEFAULT_CHARACTER.armLength, 0.75, 1.3),
    legLength: numberInRange(source.legLength, DEFAULT_CHARACTER.legLength, 0.75, 1.3),
    armAngle: numberInRange(source.armAngle, DEFAULT_CHARACTER.armAngle, -60, 60),
    legAngle: numberInRange(source.legAngle, DEFAULT_CHARACTER.legAngle, -45, 45),
    pose,
    accessories: {
      visor: accessories.visor === true,
      cape: accessories.cape === true,
      backpack: accessories.backpack === true,
      antenna: accessories.antenna === true,
    },
  };
}

export const CHARACTER_ANIMATION_NAMES = ["Idle", "Walk", "Wave"] as const;

export const CHARACTER_JOINT_SUGGESTIONS: DetectedJointSuggestion[] = [
  {
    nodeName: "LeftArm",
    kind: "arm",
    axis: "x",
    label: "Left arm",
    labelAr: "الذراع الأيسر",
    confidence: 0.99,
    recommendedRpm: 0,
    minDeg: -120,
    maxDeg: 120,
  },
  {
    nodeName: "RightArm",
    kind: "arm",
    axis: "x",
    label: "Right arm",
    labelAr: "الذراع الأيمن",
    confidence: 0.99,
    recommendedRpm: 0,
    minDeg: -120,
    maxDeg: 120,
  },
  {
    nodeName: "LeftLeg",
    kind: "hinge",
    axis: "x",
    label: "Left leg",
    labelAr: "الساق اليسرى",
    confidence: 0.99,
    recommendedRpm: 0,
    minDeg: -90,
    maxDeg: 90,
  },
  {
    nodeName: "RightLeg",
    kind: "hinge",
    axis: "x",
    label: "Right leg",
    labelAr: "الساق اليمنى",
    confidence: 0.99,
    recommendedRpm: 0,
    minDeg: -90,
    maxDeg: 90,
  },
];

