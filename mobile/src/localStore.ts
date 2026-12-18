import { createDemoProjects, type DemoProjectSeed } from "@/engine/demoData";
import {
  BUILTIN_ASSETS,
  BUILTIN_GEO_REGIONS,
  createBlankScene,
} from "@/engine/presets";
import type {
  AssetRecord,
  BiomeType,
  GeoRegionRecord,
  ProjectRecord,
  ProjectSummary,
  RenderJobRecord,
} from "@/engine/types";

const STORAGE_KEY = "ufuq.android.state.v1";

export interface MobileState {
  projects: ProjectRecord[];
  assets: AssetRecord[];
  regions: GeoRegionRecord[];
  renders: RenderJobRecord[];
}

export interface NewProjectInput {
  title: string;
  description?: string;
  biome?: BiomeType;
  locationName?: string;
  latitude?: number;
  longitude?: number;
  durationSec?: number;
  fps?: number;
  thumbnailUrl?: string;
}

let state: MobileState | null = null;

function clone<T>(value: T): T {
  return structuredClone(value);
}

export function makeId(prefix: string, length = 10): string {
  const alphabet = "0123456789abcdef";
  let random = "";
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    random = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  } else {
    random = Math.random().toString(36).slice(2, 2 + length).padEnd(length, "0");
  }
  return `${prefix}-${random}`;
}

function timestamp(): string {
  return new Date().toISOString();
}

function withProjectMeta(project: DemoProjectSeed, at = timestamp()): ProjectRecord {
  return {
    ...clone(project),
    entityCount: project.sceneData.entities?.length ?? 0,
    cameraCount: project.sceneData.cameras?.length ?? 0,
    createdAt: at,
    updatedAt: at,
  };
}

function initialState(): MobileState {
  return {
    projects: createDemoProjects().map((project) => withProjectMeta(project)),
    assets: clone(BUILTIN_ASSETS),
    regions: clone(BUILTIN_GEO_REGIONS),
    renders: [],
  };
}

function isState(value: unknown): value is MobileState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<MobileState>;
  return (
    Array.isArray(candidate.projects) &&
    Array.isArray(candidate.assets) &&
    Array.isArray(candidate.regions) &&
    Array.isArray(candidate.renders)
  );
}

function normalizeState(value: MobileState): MobileState {
  const normalized = clone(value);

  // Add newly shipped built-ins without overwriting any local edits or custom rows.
  for (const asset of BUILTIN_ASSETS) {
    if (!normalized.assets.some((item) => item.id === asset.id)) {
      normalized.assets.push(clone(asset));
    }
  }
  for (const region of BUILTIN_GEO_REGIONS) {
    if (!normalized.regions.some((item) => item.id === region.id)) {
      normalized.regions.push(clone(region));
    }
  }

  for (const project of normalized.projects) {
    project.entityCount = project.sceneData?.entities?.length ?? 0;
    project.cameraCount = project.sceneData?.cameras?.length ?? 0;
    project.createdAt ||= timestamp();
    project.updatedAt ||= project.createdAt;
  }
  return normalized;
}

export function initializeMobileState(): MobileState {
  if (state) return state;
  let restored: MobileState | null = null;
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      state = initialState();
      return state;
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isState(parsed)) restored = normalizeState(parsed);
    }
  } catch {
    // A malformed/disabled store must not prevent the demo from opening.
    restored = null;
  }
  state = restored ?? initialState();
  if (!restored) {
    try {
      saveMobileState();
    } catch {
      // The in-memory demo still opens when storage is disabled. Explicit saves
      // will report the error instead of pretending to be durable.
    }
  }
  return state;
}

export function saveMobileState(): void {
  if (!state || typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    // Keep the in-memory state usable and surface a real error to API callers
    // that need durability. The UI should never silently claim a failed save.
    throw new Error(
      `تعذّر حفظ البيانات محليًا: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

export function getMobileState(): MobileState {
  return initializeMobileState();
}

export function getMobileSnapshot(): MobileState {
  return clone(getMobileState());
}

export function projectSummary(project: ProjectRecord): ProjectSummary {
  return {
    id: project.id,
    slug: project.slug,
    title: project.title,
    description: project.description,
    thumbnailUrl: project.thumbnailUrl,
    biome: project.biome,
    locationName: project.locationName,
    latitude: project.latitude,
    longitude: project.longitude,
    durationSec: project.durationSec,
    fps: project.fps,
    isFeatured: project.isFeatured,
    entityCount: project.sceneData?.entities?.length ?? 0,
    cameraCount: project.sceneData?.cameras?.length ?? 0,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

const BIOME_THUMBS: Record<BiomeType, string> = {
  desert: "/images/scene-desert-ops.jpg",
  coastal: "/images/scene-airfield.jpg",
  alpine: "/images/scene-orbital-globe.jpg",
  urban: "/images/scene-tokyo-night.jpg",
};

export function createProject(input: NewProjectInput): ProjectRecord {
  const biome = input.biome ?? "desert";
  const locationName = input.locationName ?? "وادي نيوم";
  const latitude = input.latitude ?? 28.2;
  const longitude = input.longitude ?? 35.1;
  const durationSec = input.durationSec ?? 20;
  const fps = input.fps ?? 30;
  const sceneData = createBlankScene(biome, locationName, latitude, longitude);
  sceneData.timeline.durationSec = durationSec;
  sceneData.timeline.fps = fps;
  const id = makeId("proj", 12);
  const at = timestamp();
  const project: ProjectRecord = {
    id,
    slug: `${id}-${Date.now().toString(36)}`,
    title: input.title,
    description: input.description ?? "",
    thumbnailUrl: input.thumbnailUrl || BIOME_THUMBS[biome],
    biome,
    locationName,
    latitude,
    longitude,
    durationSec,
    fps,
    isFeatured: false,
    sceneData,
    entityCount: sceneData.entities.length,
    cameraCount: sceneData.cameras.length,
    createdAt: at,
    updatedAt: at,
  };
  const current = getMobileState();
  current.projects.unshift(project);
  saveMobileState();
  return clone(project);
}

export function duplicateProject(id: string): ProjectRecord | null {
  const current = getMobileState();
  const original = current.projects.find((project) => project.id === id);
  if (!original) return null;
  const copy = clone(original);
  const newId = makeId("proj", 12);
  const at = timestamp();
  copy.id = newId;
  copy.slug = `${newId}-${Date.now().toString(36)}`;
  copy.title = `${original.title} (نسخة)`;
  copy.isFeatured = false;
  copy.createdAt = at;
  copy.updatedAt = at;
  current.projects.unshift(copy);
  saveMobileState();
  return clone(copy);
}

export function deleteProject(id: string): boolean {
  const current = getMobileState();
  const before = current.projects.length;
  current.projects = current.projects.filter((project) => project.id !== id);
  current.renders = current.renders.filter((render) => render.projectId !== id);
  if (current.projects.length === before) return false;
  saveMobileState();
  return true;
}

export function updateProject(
  id: string,
  input: Partial<Pick<ProjectRecord,
    | "title"
    | "description"
    | "biome"
    | "locationName"
    | "latitude"
    | "longitude"
    | "durationSec"
    | "fps"
    | "thumbnailUrl"
    | "sceneData"
  >>
): ProjectRecord | null {
  const current = getMobileState();
  const project = current.projects.find((item) => item.id === id);
  if (!project) return null;
  Object.assign(project, clone(input));
  if (input.sceneData) {
    project.biome = input.sceneData.environment.biome;
    project.locationName = input.sceneData.geo.locationName;
    project.latitude = input.sceneData.geo.latitude;
    project.longitude = input.sceneData.geo.longitude;
    project.durationSec = input.sceneData.timeline.durationSec;
    project.fps = input.sceneData.timeline.fps;
  }
  project.entityCount = project.sceneData.entities?.length ?? 0;
  project.cameraCount = project.sceneData.cameras?.length ?? 0;
  project.updatedAt = timestamp();
  saveMobileState();
  return clone(project);
}

export function addRegion(region: GeoRegionRecord): GeoRegionRecord {
  const current = getMobileState();
  current.regions.push(clone(region));
  saveMobileState();
  return clone(region);
}

export function deleteRegion(id: string): boolean {
  const current = getMobileState();
  const before = current.regions.length;
  current.regions = current.regions.filter((region) => region.id !== id);
  if (current.regions.length === before) return false;
  saveMobileState();
  return true;
}

export function addAsset(asset: AssetRecord): AssetRecord {
  const current = getMobileState();
  current.assets.unshift(clone(asset));
  saveMobileState();
  return clone(asset);
}

export function deleteAsset(id: string): boolean {
  const current = getMobileState();
  const before = current.assets.length;
  current.assets = current.assets.filter((asset) => asset.id !== id);
  if (current.assets.length === before) return false;
  saveMobileState();
  return true;
}

export function addRender(render: RenderJobRecord): RenderJobRecord {
  const current = getMobileState();
  current.renders.unshift(clone(render));
  saveMobileState();
  return clone(render);
}

export function updateRender(
  id: string,
  input: Partial<Pick<RenderJobRecord, "objectKey" | "mime" | "fileSizeKb">>
): RenderJobRecord | null {
  const current = getMobileState();
  const render = current.renders.find((item) => item.id === id);
  if (!render) return null;
  Object.assign(render, clone(input));
  saveMobileState();
  return clone(render);
}

export function getRender(id: string): RenderJobRecord | null {
  return clone(getMobileState().renders.find((render) => render.id === id) ?? null);
}

export function getProject(id: string): ProjectRecord | null {
  return clone(getMobileState().projects.find((project) => project.id === id) ?? null);
}

export function getAssets(): AssetRecord[] {
  return clone(getMobileState().assets);
}

export function getRegions(): GeoRegionRecord[] {
  return clone(getMobileState().regions);
}

export function getRenders(projectId?: string): RenderJobRecord[] {
  const renders = getMobileState().renders.filter(
    (render) => !projectId || render.projectId === projectId
  );
  return clone(renders);
}

export function removeRenderArtifact(id: string): void {
  const current = getMobileState();
  const render = current.renders.find((item) => item.id === id);
  if (!render) return;
  render.objectKey = null;
  render.mime = null;
  render.fileUrl = null;
  render.artifactReady = false;
  saveMobileState();
}
