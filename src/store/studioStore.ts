import { create } from "zustand";
import type {
  AssetRecord,
  EngineTelemetry,
  GeoRegionRecord,
  GizmoMode,
  ProjectRecord,
  QualityTier,
  RenderJobRecord,
  RuntimeEntityInfo,
  SceneEntity,
  UfuqSceneDocument,
  ViewMode,
} from "@/engine/types";

export type StudioTab =
  | "scene"
  | "assets"
  | "characters"
  | "inspector"
  | "timeline"
  | "world"
  | "director"
  | null;

interface StudioState {
  project: ProjectRecord | null;
  scene: UfuqSceneDocument | null;
  assets: AssetRecord[];
  regions: GeoRegionRecord[];
  renders: RenderJobRecord[];
  runtimeInfo: Record<string, RuntimeEntityInfo>;

  activeTab: StudioTab;
  sheetExpanded: boolean;
  selectedEntityId: string | null;
  selectedRegionId: string | null;
  gizmoMode: GizmoMode;
  viewMode: ViewMode;
  quality: QualityTier;

  isPlaying: boolean;
  currentTime: number;
  isRecording: boolean;
  isSaving: boolean;
  isDirty: boolean;
  lastSavedAt: string | null;
  toast: { message: string; tone: "info" | "success" | "warn" | "error" } | null;

  telemetry: EngineTelemetry;

  initProject: (
    project: ProjectRecord,
    assets: AssetRecord[],
    regions: GeoRegionRecord[],
    renders: RenderJobRecord[]
  ) => void;
  setScene: (scene: UfuqSceneDocument, markDirty?: boolean) => void;
  mutateScene: (fn: (draft: UfuqSceneDocument) => void, markDirty?: boolean) => void;
  updateEntity: (id: string, fn: (ent: SceneEntity) => void) => void;
  setProjectTitle: (title: string) => void;
  setActiveTab: (tab: StudioTab) => void;
  toggleTab: (tab: Exclude<StudioTab, null>) => void;
  setSheetExpanded: (v: boolean) => void;
  setSelectedEntityId: (id: string | null) => void;
  setSelectedRegionId: (id: string | null) => void;
  setGizmoMode: (mode: GizmoMode) => void;
  setViewMode: (mode: ViewMode) => void;
  setQuality: (q: QualityTier) => void;
  setPlayback: (playing: boolean) => void;
  setCurrentTime: (t: number) => void;
  setRecording: (v: boolean) => void;
  setSaving: (v: boolean) => void;
  markSaved: () => void;
  setTelemetry: (t: EngineTelemetry) => void;
  setRuntimeInfo: (id: string, info: RuntimeEntityInfo) => void;
  addAsset: (asset: AssetRecord) => void;
  removeAsset: (id: string) => void;
  addRegion: (r: GeoRegionRecord) => void;
  removeRegion: (id: string) => void;
  addRender: (r: RenderJobRecord) => void;
  showToast: (
    message: string,
    tone?: "info" | "success" | "warn" | "error"
  ) => void;
  clearToast: () => void;
}

const DEFAULT_TELEMETRY: EngineTelemetry = {
  fps: 60,
  frameMs: 16.6,
  drawCalls: 0,
  triangles: 0,
  geometries: 0,
  textures: 0,
  physicsBodies: 1,
  activeParticles: 0,
  loadedEntities: 0,
  totalEntities: 0,
  quality: "medium",
  webglSupported: true,
};

export const useStudioStore = create<StudioState>((set) => ({
  project: null,
  scene: null,
  assets: [],
  regions: [],
  renders: [],
  runtimeInfo: {},

  activeTab: null,
  sheetExpanded: false,
  selectedEntityId: null,
  selectedRegionId: null,
  gizmoMode: "select",
  viewMode: "scene",
  quality: "medium",

  isPlaying: false,
  currentTime: 0,
  isRecording: false,
  isSaving: false,
  isDirty: false,
  lastSavedAt: null,
  toast: null,

  telemetry: DEFAULT_TELEMETRY,

  initProject: (project, assets, regions, renders) =>
    set({
      project,
      scene: structuredClone(project.sceneData),
      assets,
      regions,
      renders,
      runtimeInfo: {},
      selectedEntityId: project.sceneData.entities[0]?.id ?? null,
      selectedRegionId:
        regions.find((r) => r.nameAr === project.locationName)?.id ??
        regions[0]?.id ??
        null,
      currentTime: 0,
      isPlaying: false,
      isDirty: false,
      viewMode: "scene",
      activeTab: null,
      sheetExpanded: false,
      lastSavedAt: project.updatedAt,
    }),

  setScene: (scene, markDirty = true) =>
    set((s) => ({ scene, isDirty: markDirty ? true : s.isDirty })),

  mutateScene: (fn, markDirty = true) =>
    set((s) => {
      if (!s.scene) return s;
      const next = structuredClone(s.scene);
      fn(next);
      return { scene: next, isDirty: markDirty ? true : s.isDirty };
    }),

  updateEntity: (id, fn) =>
    set((s) => {
      if (!s.scene) return s;
      const next = structuredClone(s.scene);
      const ent = next.entities.find((e) => e.id === id);
      if (!ent) return s;
      fn(ent);
      return { scene: next, isDirty: true };
    }),

  setProjectTitle: (title) =>
    set((s) => ({
      project: s.project ? { ...s.project, title } : null,
      isDirty: true,
    })),

  setActiveTab: (tab) => set({ activeTab: tab }),
  toggleTab: (tab) =>
    set((s) => ({
      activeTab: s.activeTab === tab ? null : tab,
      sheetExpanded: s.activeTab === tab ? false : s.sheetExpanded,
    })),
  setSheetExpanded: (sheetExpanded) => set({ sheetExpanded }),
  setSelectedEntityId: (selectedEntityId) => set({ selectedEntityId }),
  setSelectedRegionId: (selectedRegionId) => set({ selectedRegionId }),
  setGizmoMode: (gizmoMode) => set({ gizmoMode }),
  setViewMode: (viewMode) => set({ viewMode }),
  setQuality: (quality) => set({ quality }),
  setPlayback: (isPlaying) => set({ isPlaying }),
  setCurrentTime: (currentTime) => set({ currentTime }),
  setRecording: (isRecording) => set({ isRecording }),
  setSaving: (isSaving) => set({ isSaving }),
  markSaved: () =>
    set({ isDirty: false, isSaving: false, lastSavedAt: new Date().toISOString() }),
  setTelemetry: (telemetry) => set({ telemetry, quality: telemetry.quality }),
  setRuntimeInfo: (id, info) =>
    set((s) => ({ runtimeInfo: { ...s.runtimeInfo, [id]: info } })),
  addAsset: (asset) => set((s) => ({ assets: [asset, ...s.assets] })),
  removeAsset: (id) =>
    set((s) => ({ assets: s.assets.filter((a) => a.id !== id) })),
  addRegion: (r) => set((s) => ({ regions: [...s.regions, r] })),
  removeRegion: (id) =>
    set((s) => ({ regions: s.regions.filter((r) => r.id !== id) })),
  addRender: (r) => set((s) => ({ renders: [r, ...s.renders] })),
  showToast: (message, tone = "info") => set({ toast: { message, tone } }),
  clearToast: () => set({ toast: null }),
}));
