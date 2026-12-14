export type Vec3 = [number, number, number];

import type { AnimeLookConfig, AnimePalette } from "./animeLook";
import type { PostFxConfig } from "./postFx";

/**
 * Scene-level rendering style. `mode: "anime"` swaps the whole shading chain:
 * cel ramp + ink outlines + skeletal zone painting (see engine/animeLook.ts) and
 * enables the bloom/grade/letterbox post chain (see engine/postFx.ts).
 */
export interface PetalFieldSettings {
  enabled: boolean;
  count: number;
  area: number;
  height: number;
  colorA: string;
  colorB: string;
}

export type ToneMappingMode = "aces" | "neutral" | "reinhard" | "linear" | "agx";

export interface SceneRenderConfig {
  mode: "pbr" | "anime";
  anime: AnimeLookConfig;
  postFx: PostFxConfig;
  petals: PetalFieldSettings;
  toneMapping: ToneMappingMode;
  exposure: number;
}

export type BiomeType = "desert" | "coastal" | "alpine" | "urban";
export type WeatherType = "clear" | "dust_storm" | "rain" | "snow";
export type QualityTier = "low" | "medium" | "cinematic";
export type AssetCategory =
  | "character"
  | "vehicle"
  | "aircraft"
  | "robot"
  | "prop"
  | "environment";
export type JointKind =
  | "wheel"
  | "rotor"
  | "propeller"
  | "steering"
  | "axle"
  | "turret"
  | "lens"
  | "hinge"
  | "arm";
export type AxisKey = "x" | "y" | "z";
export type PhysicsBodyType = "none" | "static" | "kinematic" | "dynamic";
export type GizmoMode = "select" | "translate" | "rotate" | "scale";
export type ViewMode = "scene" | "globe";

export interface MechanicalJoint {
  id: string;
  label: string;
  labelAr: string;
  nodeName: string;
  kind: JointKind;
  axis: AxisKey;
  /** Manual angle in degrees */
  angleDeg: number;
  minDeg: number;
  maxDeg: number;
  /** Continuous spin speed in RPM (positive or negative) */
  rpm: number;
  /** Whether continuous spin is currently active */
  autoSpin: boolean;
  /** Optional steering axis override (for front wheels) */
  steerAxis?: AxisKey;
  steerDeg?: number;
}

export interface EntityPhysics {
  type: PhysicsBodyType;
  mass: number;
  friction: number;
  restitution: number;
  shape: "box" | "sphere" | "capsule";
}

export interface EntityMaterialOverride {
  tintColor?: string;
  metalness?: number;
  roughness?: number;
  emissiveIntensity?: number;
  targetNode?: string;
  /** Per-entity cel-look override; falls back to the scene's render.anime settings. */
  style?: "pbr" | "anime";
  /** Override the anime colour zones (hair/skin/garment/gear) for this character. */
  palette?: Partial<AnimePalette>;
  outlineWidth?: number;
}

export interface EntityAnimationState {
  activeClip: string | null;
  speed: number;
  loop: boolean;
  playing: boolean;
  crossfadeSec: number;
  morphTargets: Record<string, number>;
  showSkeleton: boolean;
  /**
   * Scrub the skeletal clip from the master timeline instead of free-running the mixer.
   * A directed scenario needs this: the pose must land on the exact frame the cut expects.
   */
  syncToTimeline?: boolean;
  /**
   * "preserve" keeps the clip's authored root motion, "inPlace" strips the root bone's
   * horizontal delta every frame so the director can move the actor with the timeline.
   * The Prisma3D hero walks ≈17 m forward inside its clip, which no origin-framed camera
   * can follow, so the anime scenario runs it inPlace and authors the approach itself.
   */
  rootMotion?: "preserve" | "inPlace";
  /** Skip forward inside the clip (seconds) — used to start on a strong beat. */
  clipOffsetSec?: number;
}

export interface EntityAudioState {
  profile: "none" | "engine" | "rotor" | "propeller" | "footsteps" | "ambient_hum";
  volume: number;
  pitch: number;
  enabled: boolean;
}

export interface SceneEntity {
  id: string;
  name: string;
  assetId: string;
  modelUrl: string;
  category: AssetCategory;
  position: Vec3;
  /** Euler rotation in degrees (YXZ) */
  rotation: Vec3;
  scale: Vec3;
  /** Real-world normalization target height/length in meters */
  targetSizeM: number;
  visible: boolean;
  locked?: boolean;
  /** Ground-snap on initial placement */
  groundSnap: boolean;
  animation: EntityAnimationState;
  joints: MechanicalJoint[];
  physics: EntityPhysics;
  materialOverride?: EntityMaterialOverride;
  audio: EntityAudioState;
  /** Optional continuous VFX attached to this entity */
  attachedVfx?: "none" | "dust" | "smoke" | "fire" | "sparks";
}

export interface CameraShot {
  id: string;
  name: string;
  position: Vec3;
  target: Vec3;
  fov: number;
  lensMm: number;
  shakeIntensity: number;
  followEntityId?: string | null;
}

export interface EnvironmentConfig {
  biome: BiomeType;
  sunElevation: number; // degrees 2..85
  sunAzimuth: number; // degrees 0..360
  sunIntensity: number;
  ambientIntensity: number;
  fogDensity: number;
  fogColor: string;
  exposure: number;
  weather: WeatherType;
  weatherIntensity: number;
  windSpeed: number;
  timePreset: "dawn" | "noon" | "golden" | "twilight" | "night";
  showGrid: boolean;
}

export interface AudioConfig {
  masterVolume: number;
  ambientVolume: number;
  sfxVolume: number;
  musicVolume: number;
  musicEnabled: boolean;
  muted: boolean;
}

export interface PhysicsWorldConfig {
  enabled: boolean;
  gravityY: number;
  timeScale: number;
}

export type KeyframeProperty =
  | "position"
  | "rotation"
  | "scale"
  | "fov"
  | "target"
  | "sunElevation"
  | "ambientIntensity"
  | "exposure"
  | "jointRpm";

export interface TimelineKeyframe {
  id: string;
  time: number;
  targetType: "entity" | "camera" | "environment";
  targetId: string;
  property: KeyframeProperty;
  value: number | Vec3;
  easing: "linear" | "smooth" | "easeIn" | "easeOut";
}

export interface CameraCut {
  id: string;
  time: number;
  cameraId: string;
  label: string;
  transitionSec: number;
}

export type TimelineEventType =
  | "vfx_explosion"
  | "vfx_sparks"
  | "vfx_dust"
  | "vfx_smoke"
  | "anim_switch"
  | "audio_cue"
  | "camera_shake"
  | "physics_impulse"
  | "weather_change";

export interface TimelineEvent {
  id: string;
  time: number;
  type: TimelineEventType;
  label: string;
  targetId?: string;
  position?: Vec3;
  payload: Record<string, string | number | boolean>;
}

export interface TimelineDocument {
  durationSec: number;
  fps: number;
  loop: boolean;
  keyframes: TimelineKeyframe[];
  cameraCuts: CameraCut[];
  events: TimelineEvent[];
}

export interface VfxEmitterConfig {
  id: string;
  name: string;
  type: "fire" | "smoke" | "dust" | "sparks";
  position: Vec3;
  intensity: number;
  active: boolean;
}

export interface UfuqSceneDocument {
  schemaVersion: "1.0.0";
  engine: "UFUQ";
  environment: EnvironmentConfig;
  physics: PhysicsWorldConfig;
  audio: AudioConfig;
  entities: SceneEntity[];
  cameras: CameraShot[];
  activeCameraId: string;
  vfxEmitters: VfxEmitterConfig[];
  timeline: TimelineDocument;
  /** Optional cinematic style layer — absent means the classic PBR path. */
  render?: SceneRenderConfig;
  geo: {
    locationName: string;
    latitude: number;
    longitude: number;
    elevationM: number;
  };
}

export interface DetectedJointSuggestion {
  nodeName: string;
  kind: JointKind;
  axis: AxisKey;
  label: string;
  labelAr: string;
  confidence: number;
  recommendedRpm: number;
  minDeg: number;
  maxDeg: number;
}

export interface AssetAnalysis {
  meshCount: number;
  nodeCount: number;
  boneCount: number;
  skinCount: number;
  materialCount: number;
  triangleEstimate: number;
  animations: string[];
  morphTargets: string[];
  sampleNodes: string[];
  detectedJoints: DetectedJointSuggestion[];
  hasDraco: boolean;
  hasPBR: boolean;
  /** --- integrity probes added for texture-less / off-origin mobile exports --- */
  hasTextures?: boolean;
  imageCount?: number;
  textureCount?: number;
  untexturedMaterials?: number;
  doubleSidedMaterials?: number;
  vertexCount?: number;
  keyframeCount?: number;
  clipDurations?: number[];
  /** distance of the authored geometry from the world origin, in metres */
  offOriginMeters?: number;
  bindHeightM?: number;
  defaultSizeM: number;
  suggestedCategory: AssetCategory;
  notesAr: string[];
}

export interface AssetRecord {
  id: string;
  name: string;
  nameAr: string;
  category: AssetCategory;
  modelUrl: string;
  thumbnailUrl: string | null;
  fileSizeKb: number;
  isBuiltin: boolean;
  metadata: AssetAnalysis;
  createdAt?: string;
}

export interface ProjectSummary {
  id: string;
  slug: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  biome: BiomeType;
  locationName: string;
  latitude: number;
  longitude: number;
  durationSec: number;
  fps: number;
  isFeatured: boolean;
  entityCount?: number;
  cameraCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectRecord extends ProjectSummary {
  sceneData: UfuqSceneDocument;
}

export interface GeoRegionRecord {
  id: string;
  name: string;
  nameAr: string;
  country: string;
  latitude: number;
  longitude: number;
  elevationM: number;
  biome: BiomeType;
  color: string;
  description: string;
  radiusKm: number;
  isCustom: boolean;
}

export interface RenderJobRecord {
  id: string;
  projectId: string;
  title: string;
  format: "webm" | "json" | "png";
  resolution: string;
  durationSec: number;
  status: "completed" | "queued";
  fileSizeKb: number;
  createdAt: string;
  /** Stored file name once the artifact is uploaded; null on legacy rows. */
  objectKey?: string | null;
  mime?: string | null;
  /** Server-computed: `/api/renders/<id>/file` when an objectKey exists. */
  fileUrl?: string | null;
  /** Server-probed: the bytes are actually retrievable on this instance right now. */
  artifactReady?: boolean;
}

export interface EngineTelemetry {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  physicsBodies: number;
  activeParticles: number;
  loadedEntities: number;
  totalEntities: number;
  quality: QualityTier;
  webglSupported: boolean;
}

export interface EngineEventPayload {
  type:
    | "vfx:explosion"
    | "vfx:sparks"
    | "vfx:dust"
    | "vfx:smoke"
    | "physics:collision"
    | "physics:impulse"
    | "anim:footstep"
    | "anim:switch"
    | "camera:shake"
    | "camera:cut"
    | "audio:cue"
    | "timeline:tick"
    | "timeline:state"
    | "entity:selected"
    | "entity:loaded"
    | "entity:transformed"
    | "globe:select"
    | "globe:land"
    | "scene:style"
    | "telemetry:update"
    | "log:info";
  time: number;
  position?: Vec3;
  intensity?: number;
  targetId?: string;
  data?: Record<string, unknown>;
}

export interface RuntimeEntityInfo {
  id: string;
  loaded: boolean;
  animations: string[];
  morphTargets: string[];
  boneCount: number;
  triangleCount: number;
  nodeNames: string[];
}
