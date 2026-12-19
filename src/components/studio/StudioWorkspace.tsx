"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Save,
  Globe2,
  Mountain,
  Play,
  Pause,
  RotateCcw,
  Layers,
  Box,
  Sliders,
  Film,
  Sun,
  Sparkles,
  MousePointer2,
  Move,
  RotateCw,
  Maximize2,
  Flame,
  Atom,
  Volume2,
  VolumeX,
  ChevronUp,
  ChevronDown,
  X,
  Circle,
  Square,
  Loader2,
  Check,
  Navigation,
  MapPin,
  AlertTriangle,
  User,
} from "lucide-react";
import { UfuqEngine } from "@/engine/UfuqEngine";
import { createAnimeHeroScene } from "@/engine/animeScenario";
import { useStudioStore, type StudioTab } from "@/store/studioStore";
import { SceneOutlinerPanel } from "./SceneOutlinerPanel";
import { AssetVaultPanel } from "./AssetVaultPanel";
import { CharacterEditorPanel } from "./CharacterEditorPanel";
import { InspectorPanel } from "./InspectorPanel";
import { TimelinePanel } from "./TimelinePanel";
import { WorldPanel } from "./WorldPanel";
import { DirectorPanel } from "./DirectorPanel";
import { BIOME_LABELS, formatTimecode } from "@/lib/format";
import { createRenderWithArtifact } from "@/lib/renderExport";
import type {
  AssetRecord,
  EngineTelemetry,
  GeoRegionRecord,
  GizmoMode,
  ProjectRecord,
  RenderJobRecord,
  RuntimeEntityInfo,
  UfuqSceneDocument,
  Vec3,
} from "@/engine/types";

interface Props {
  initialProject: ProjectRecord;
  initialAssets: AssetRecord[];
  initialRegions: GeoRegionRecord[];
  initialRenders: RenderJobRecord[];
  initialView?: "scene" | "globe";
  /** Android uses a debounced local save so edits survive leaving the viewport. */
  autoSave?: boolean;
}

const DOCK_TABS: Array<{
  id: Exclude<StudioTab, null>;
  label: string;
  icon: typeof Layers;
}> = [
  { id: "scene", label: "المشهد", icon: Layers },
  { id: "assets", label: "الأصول", icon: Box },
  { id: "characters", label: "الشخصيات", icon: User },
  { id: "inspector", label: "المفتش", icon: Sliders },
  { id: "timeline", label: "الزمني", icon: Film },
  { id: "world", label: "العالم", icon: Sun },
  { id: "director", label: "المخرج", icon: Sparkles },
];

const TAB_TITLES: Record<Exclude<StudioTab, null>, string> = {
  scene: "هيكل المشهد والكاميرات",
  assets: "خزينة الأصول والاستيراد (GLB)",
  characters: "محرر الشخصيات وإنشاء GLB",
  inspector: "المفتش والمفاصل والأنيميشن",
  timeline: "الخط الزمني السينمائي",
  world: "العالم والمؤثرات والصوت والأرض",
  director: "المخرج الذكي والأداء والتصدير",
};

export function StudioWorkspace({
  initialProject,
  initialAssets,
  initialRegions,
  initialRenders,
  initialView = "scene",
  autoSave = false,
}: Props) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<UfuqEngine | null>(null);
  const [engine, setEngine] = useState<UfuqEngine | null>(null);

  const {
    project,
    scene,
    regions,
    activeTab,
    sheetExpanded,
    selectedEntityId,
    selectedRegionId,
    gizmoMode,
    viewMode,
    isPlaying,
    currentTime,
    isRecording,
    isSaving,
    isDirty,
    telemetry,
    toast,
    initProject,
    mutateScene,
    setScene,
    updateEntity,
    setActiveTab,
    toggleTab,
    setSheetExpanded,
    setSelectedEntityId,
    setSelectedRegionId,
    setGizmoMode,
    setViewMode,
    setPlayback,
    setCurrentTime,
    setRecording,
    setSaving,
    markSaved,
    setTelemetry,
    setRuntimeInfo,
    addRender,
    showToast,
    clearToast,
  } = useStudioStore();

  const sceneRef = useRef<UfuqSceneDocument | null>(null);
  const autoSaveFailedSceneRef = useRef<UfuqSceneDocument | null>(null);

  useEffect(() => {
    sceneRef.current = scene;
  }, [scene]);

  // Initialize store once per project
  useEffect(() => {
    initProject(initialProject, initialAssets, initialRegions, initialRenders);
  }, [initialProject, initialAssets, initialRegions, initialRenders, initProject]);

  // Mount UfuqEngine once
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new UfuqEngine(el);
    engineRef.current = engine;

    const unsubs = [
      engine.bus.on("telemetry:update", (ev) => {
        if (ev.data?.telemetry) {
          setTelemetry(ev.data.telemetry as EngineTelemetry);
        }
      }),
      engine.bus.on("timeline:tick", (ev) => {
        setCurrentTime(ev.time);
      }),
      engine.bus.on("timeline:state", (ev) => {
        setPlayback(Boolean(ev.data?.playing));
      }),
      engine.bus.on("entity:selected", (ev) => {
        setSelectedEntityId(ev.targetId ?? null);
      }),
      engine.bus.on("entity:loaded", (ev) => {
        if (ev.targetId && ev.data?.info) {
          setRuntimeInfo(ev.targetId, ev.data.info as RuntimeEntityInfo);
        }
      }),
      engine.bus.on("entity:transformed", (ev) => {
        if (!ev.targetId || !ev.data) return;
        const pos = ev.data.position as Vec3;
        const rot = ev.data.rotation as Vec3;
        const scl = ev.data.scale as Vec3;
        updateEntity(ev.targetId, (d) => {
          d.position = pos;
          d.rotation = rot;
          d.scale = scl;
        });
      }),
      engine.bus.on("camera:cut", (ev) => {
        if (ev.targetId) {
          mutateScene((d) => {
            d.activeCameraId = ev.targetId!;
          }, false);
        }
      }),
      engine.bus.on("globe:select", (ev) => {
        if (ev.targetId) {
          setSelectedRegionId(ev.targetId);
          engine.setGlobeRegions(useStudioStore.getState().regions, ev.targetId);
        }
      }),
    ];

    // Load initial project scene
    engine.loadScene(structuredClone(initialProject.sceneData));
    engine.setGlobeRegions(initialRegions, null);

    // Spawn 4 subtle dynamic physics crates in desert flagship scene for instant blast fun
    if (initialProject.id === "proj-neom-ops") {
      engine.physics.spawnDebrisCluster([-6.2, 1.4, -6.2], 5);
    }

    if (initialView === "globe") {
      setViewMode("globe");
      engine.setViewMode("globe", initialRegions, {
        lat: initialProject.latitude,
        lon: initialProject.longitude,
      });
    }

    setEngine(engine);

    return () => {
      for (const u of unsubs) u();
      engine.dispose();
      engineRef.current = null;
      setEngine(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProject.id]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => clearToast(), 2800);
    return () => clearTimeout(t);
  }, [toast, clearToast]);

  const persistProject = useCallback(
    async (silent = false): Promise<boolean> => {
      const st = useStudioStore.getState();
      if (!st.project || !st.scene || st.isSaving) return false;
      const savingScene = st.scene;
      setSaving(true);
      try {
        const res = await fetch(`/api/projects/${st.project.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: st.project.title,
            sceneData: savingScene,
          }),
        });
        if (!res.ok) throw new Error("فشل الحفظ");
        if (sceneRef.current === savingScene) {
          autoSaveFailedSceneRef.current = null;
          markSaved();
        } else {
          // A transform or edit arrived while the request was in flight. Keep
          // the dirty flag set so the next debounce saves that newer scene too.
          useStudioStore.setState({ isSaving: false, isDirty: true });
        }
        if (!silent) showToast("تم حفظ المشروع بنجاح", "success");
        return true;
      } catch {
        setSaving(false);
        if (silent) {
          // Do not retry forever for an unchanged scene after a storage error.
          // A subsequent edit clears this guard because it has a new object ref.
          autoSaveFailedSceneRef.current = savingScene;
          showToast("تعذّر الحفظ التلقائي؛ اضغط حفظ للمحاولة مرة أخرى", "warn");
        } else {
          showToast("تعذّر حفظ المشروع", "error");
        }
        return false;
      }
    },
    [markSaved, setSaving, showToast]
  );

  const handleSave = useCallback(() => {
    void persistProject(false);
  }, [persistProject]);

  useEffect(() => {
    if (!autoSave || !isDirty || isSaving || !project || !scene) return;
    if (autoSaveFailedSceneRef.current === scene) return;
    const timer = window.setTimeout(() => {
      void persistProject(true);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [autoSave, isDirty, isSaving, project, scene, persistProject]);

  const handleToggleRecord = useCallback(async () => {
    const engine = engineRef.current;
    const st = useStudioStore.getState();
    if (!engine || !st.project) return;
    if (!st.isRecording) {
      const ok = engine.startRecording();
      if (ok) {
        setRecording(true);
        if (!st.isPlaying) engine.play();
        showToast("بدأ تسجيل الفيديو السينمائي مع الصوت...", "info");
      } else {
        showToast("المتصفح لا يدعم تسجيل الفيديو المباشر", "warn");
      }
    } else {
      const result = await engine.stopRecording();
      setRecording(false);
      if (result) {
        const url = URL.createObjectURL(result.blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${st.project.slug}-${Date.now()}.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);

        const sizeKb = Math.max(1, Math.round(result.blob.size / 1024));
        // Upload the bytes as well as downloading them: without this the job row is a
        // pointer to a file that only ever existed in this tab.
        const { render, uploaded, error } = await createRenderWithArtifact(
          {
            projectId: st.project.id,
            title: `فيديو سينمائي — ${st.project.title}`,
            format: "webm",
            resolution: `${window.innerWidth}x${window.innerHeight}`,
            durationSec: result.durationSec,
            fileSizeKb: sizeKb,
          },
          result.blob,
          "webm"
        );
        if (render) addRender(render);
        showToast(
          uploaded
            ? `تم تصدير الفيديو (${result.durationSec}s) وحفظه في سجل الإخراج`
            : `تم تصدير الفيديو (${result.durationSec}s) — تعذّر رفع الملف${error ? ` (${error})` : ""}`,
          uploaded ? "success" : "warn"
        );
      }
    }
  }, [addRender, setRecording, showToast]);

  const handleToggleView = () => {
    const engine = engineRef.current;
    if (!engine || !scene) return;
    const next = viewMode === "scene" ? "globe" : "scene";
    setViewMode(next);
    engine.setViewMode(next, regions, {
      lat: scene.geo.latitude,
      lon: scene.geo.longitude,
    });
  };

  const handleGizmo = (mode: GizmoMode) => {
    setGizmoMode(mode);
    engineRef.current?.setGizmoMode(mode);
  };

  /**
   * Load the directed anime scenario onto the live stage without needing a seeded project:
   * one click gives the imported Prisma3D hero its six-shot cinematic pass and starts playback.
   */
  const handleLoadAnimeScenario = () => {
    const doc = createAnimeHeroScene();
    setScene(doc, true);
    if (viewMode === "globe") {
      setViewMode("scene");
      engineRef.current?.setViewMode("scene", regions, {
        lat: doc.geo.latitude,
        lon: doc.geo.longitude,
      });
    }
    engineRef.current?.loadScene(structuredClone(doc));
    engineRef.current?.setQuality("cinematic");
    setGizmoMode("select");
    window.setTimeout(() => {
      engineRef.current?.play();
      setPlayback(true);
    }, 900);
    showToast("تم تحميل سيناريو «طيف البطل» — ٦ لقطات على مقطع ١٩.٨٧ ثانية", "success");
  };

  const selectedRegion = regions.find((r) => r.id === selectedRegionId) ?? null;
  const loadingAssets =
    telemetry.totalEntities > 0 &&
    telemetry.loadedEntities < telemetry.totalEntities;
  const dur = scene?.timeline.durationSec ?? 24;

  return (
    <div className="fixed inset-0 h-dvh w-screen overflow-hidden bg-[#07090d] text-slate-100 select-none">
      {/* Full-Bleed WebGL2 3D Viewport */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full"
        aria-label="منفذ العرض ثلاثي الأبعاد"
      />

      {/* WebGL Unsupported Graceful Fallback Banner */}
      {!telemetry.webglSupported && (
        <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
          <div className="max-w-sm rounded-2xl studio-glass-strong p-5 text-center space-y-2 pointer-events-auto">
            <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
            <h2 className="text-sm font-bold text-white">
              تسريع WebGL غير متاح في هذه البيئة
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              جميع أدوات الاستوديو، إدارة المشهد، الأصول، الخط الزمني، الحفظ، والتصدير تعمل بالكامل. افتح الموقع في متصفح هاتف أو حاسوب يدعم WebGL2 لعرض المشهد ثلاثي الأبعاد.
            </p>
          </div>
        </div>
      )}

      {/* Top Floating HUD */}
      <header className="absolute top-0 inset-x-0 z-30 pt-[var(--safe-top)] px-2 sm:px-3 pointer-events-none">
        <div className="mt-2 h-11 rounded-xl studio-glass px-2 flex items-center justify-between gap-1.5 pointer-events-auto shadow-xl">
          <div className="flex items-center gap-1.5 min-w-0">
            <Link
              href="/"
              className="w-8 h-8 rounded-lg bg-white/6 hover:bg-white/14 flex items-center justify-center text-slate-200 shrink-0"
              title="العودة للمشاريع"
            >
              <ArrowRight className="w-4 h-4" />
            </Link>
            <div className="min-w-0 flex items-center gap-1.5">
              <span className="text-xs sm:text-sm font-bold text-white truncate max-w-[115px] sm:max-w-[240px]">
                {project?.title ?? initialProject.title}
              </span>
              {isDirty && (
                <span
                  className="w-2 h-2 rounded-full bg-amber-400 shrink-0"
                  title="تغييرات غير محفوظة"
                />
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Globe / Scene Toggle */}
            <button
              type="button"
              onClick={handleToggleView}
              className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-[11px] font-bold border transition whitespace-nowrap ${
                viewMode === "globe"
                  ? "bg-cyan-400 text-slate-950 border-cyan-300"
                  : "bg-white/6 hover:bg-white/12 text-cyan-200 border-white/10"
              }`}
            >
              {viewMode === "globe" ? (
                <>
                  <Mountain className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">المشهد</span>
                </>
              ) : (
                <>
                  <Globe2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">الأرض</span>
                </>
              )}
            </button>

            {/* Save */}
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-[11px] font-bold border transition whitespace-nowrap ${
                isDirty
                  ? "bg-amber-500 text-slate-950 border-amber-400"
                  : "bg-white/6 text-slate-200 border-white/10"
              }`}
              title="حفظ المشروع"
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isDirty ? (
                <Save className="w-3.5 h-3.5" />
              ) : (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span className="hidden sm:inline">
                {isSaving ? "حفظ..." : isDirty ? "حفظ" : "محفوظ"}
              </span>
            </button>

            {/* Record Video */}
            <button
              type="button"
              onClick={handleToggleRecord}
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition ${
                isRecording
                  ? "bg-rose-600 border-rose-400 text-white"
                  : "bg-white/6 hover:bg-rose-500/20 border-white/10 text-rose-400"
              }`}
              title={isRecording ? "إيقاف التسجيل" : "تسجيل فيديو WebM"}
            >
              {isRecording ? (
                <Square className="w-3 h-3 fill-current animate-rec" />
              ) : (
                <Circle className="w-3.5 h-3.5 fill-current" />
              )}
            </button>

            {/* FPS Pill */}
            <button
              type="button"
              onClick={() => setActiveTab("director")}
              className="h-8 px-2 rounded-lg bg-black/45 border border-white/10 text-[10px] font-mono tabular-nums text-emerald-300"
              dir="ltr"
              title="مراقب الأداء"
            >
              {telemetry.fps} FPS
            </button>
          </div>
        </div>

        {/* Camera Switcher Pills + Loading Indicator */}
        <div className="mt-1.5 flex items-center justify-between gap-2 pointer-events-none">
          {viewMode === "scene" && scene && (
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pointer-events-auto max-w-[75vw]">
              {scene.cameras.map((cam, idx) => {
                const active = cam.id === scene.activeCameraId;
                return (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => {
                      mutateScene((d) => {
                        d.activeCameraId = cam.id;
                      });
                      engineRef.current?.applyCameraShot(cam, false);
                    }}
                    className={`h-7 px-2.5 rounded-full text-[10px] font-bold border backdrop-blur-md transition whitespace-nowrap shrink-0 ${
                      active
                        ? "bg-amber-500/90 text-slate-950 border-amber-300"
                        : "bg-black/55 text-slate-200 border-white/15 hover:bg-black/75"
                    }`}
                  >
                    C{idx + 1}: {cam.name}
                  </button>
                );
              })}
            </div>
          )}

          {loadingAssets && (
            <div className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-black/70 backdrop-blur border border-amber-400/40 text-[10px] font-mono text-amber-300 shrink-0 mr-auto">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span dir="ltr">
                GLB {telemetry.loadedEntities}/{telemetry.totalEntities}
              </span>
            </div>
          )}
        </div>
      </header>

      {/* Floating Right-Edge Quick Tools (Scene Mode) */}
      {viewMode === "scene" && (
        <aside className="absolute left-2 sm:left-3 top-28 z-20 flex flex-col gap-1.5 pointer-events-auto">
          <div className="rounded-xl studio-glass p-1 flex flex-col gap-1">
            {(
              [
                { m: "select", icon: MousePointer2, t: "تحديد" },
                { m: "translate", icon: Move, t: "تحريك" },
                { m: "rotate", icon: RotateCw, t: "تدوير" },
                { m: "scale", icon: Maximize2, t: "حجم" },
              ] as Array<{ m: GizmoMode; icon: typeof Move; t: string }>
            ).map(({ m, icon: Icon, t }) => (
              <button
                key={m}
                type="button"
                onClick={() => handleGizmo(m)}
                title={t}
                className={`w-9 h-9 rounded-lg flex items-center justify-center transition ${
                  gizmoMode === m
                    ? "bg-amber-500 text-slate-950"
                    : "text-slate-300 hover:bg-white/10"
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            ))}
          </div>

          <div className="rounded-xl studio-glass p-1 flex flex-col gap-1">
            <button
              type="button"
              onClick={handleLoadAnimeScenario}
              title="تحميل سيناريو الأنمي (البطل المستورد)"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-fuchsia-300 hover:bg-fuchsia-500/20"
            >
              <Sparkles className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                engineRef.current?.audio.unlock();
                engineRef.current?.bus.emit({
                  type: "vfx:explosion",
                  time: currentTime,
                  position: [(Math.random() - 0.5) * 5, 0.4, -3.5],
                  intensity: 1.3,
                });
              }}
              title="انفجار سينمائي"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-rose-400 hover:bg-rose-500/20"
            >
              <Flame className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                engineRef.current?.audio.unlock();
                engineRef.current?.physics.spawnDebrisCluster([0, 6, -1], 6);
              }}
              title="إسقاط أجسام فيزيائية"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-cyan-300 hover:bg-cyan-500/20"
            >
              <Atom className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                engineRef.current?.audio.unlock();
                mutateScene((d) => {
                  d.audio.muted = !d.audio.muted;
                  engineRef.current?.audio.applyConfig(d.audio);
                });
              }}
              title="كتم / تفعيل الصوت المكاني"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-200 hover:bg-white/10"
            >
              {scene?.audio.muted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              )}
            </button>
          </div>
        </aside>
      )}

      {/* Globe Floating Region Card */}
      {viewMode === "globe" && selectedRegion && !activeTab && (
        <div className="absolute inset-x-3 bottom-[calc(6.8rem+var(--safe-bottom))] z-20 flex justify-center pointer-events-none">
          <div className="w-full max-w-sm rounded-2xl studio-glass-strong p-3.5 pointer-events-auto shadow-2xl border border-cyan-400/35 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="truncate">{selectedRegion.nameAr}</span>
              </div>
              <div className="text-[10px] text-slate-300 mt-0.5">
                {selectedRegion.country} · {BIOME_LABELS[selectedRegion.biome]}
              </div>
              <div className="text-[10px] font-mono text-cyan-300 mt-0.5" dir="ltr">
                {selectedRegion.latitude.toFixed(2)}° , {selectedRegion.longitude.toFixed(2)}° · {selectedRegion.elevationM}m
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                mutateScene((d) => {
                  d.geo = {
                    locationName: selectedRegion.nameAr,
                    latitude: selectedRegion.latitude,
                    longitude: selectedRegion.longitude,
                    elevationM: selectedRegion.elevationM,
                  };
                  d.environment.biome = selectedRegion.biome;
                  engineRef.current?.applyEnvironment(d.environment);
                });
                setViewMode("scene");
                engineRef.current?.setViewMode("scene");
                showToast(`تم الهبوط في "${selectedRegion.nameAr}"`, "success");
              }}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shrink-0"
            >
              <Navigation className="w-3.5 h-3.5" />
              هبوط
            </button>
          </div>
        </div>
      )}

      {/* Selected Entity Quick Chip (when no drawer open on mobile) */}
      {viewMode === "scene" && selectedEntityId && !activeTab && scene && (
        <div className="absolute right-2 sm:right-3 bottom-[calc(6.9rem+var(--safe-bottom))] z-20 pointer-events-auto">
          <button
            type="button"
            onClick={() => setActiveTab("inspector")}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full studio-glass border-amber-400/40 text-[11px] font-bold text-amber-200 shadow-lg"
          >
            <Sliders className="w-3 h-3 text-amber-400" />
            <span className="max-w-[160px] truncate">
              {scene.entities.find((e) => e.id === selectedEntityId)?.name}
            </span>
          </button>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="absolute top-[calc(5.8rem+var(--safe-top))] inset-x-0 z-50 flex justify-center px-4 pointer-events-none">
          <div
            className={`px-3.5 py-2 rounded-full text-xs font-medium backdrop-blur-xl border shadow-xl ${
              toast.tone === "success"
                ? "bg-emerald-950/85 border-emerald-400/40 text-emerald-200"
                : toast.tone === "error"
                  ? "bg-rose-950/85 border-rose-400/40 text-rose-200"
                  : toast.tone === "warn"
                    ? "bg-amber-950/85 border-amber-400/40 text-amber-200"
                    : "bg-slate-900/90 border-white/15 text-slate-100"
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}

      {/* Collapsible Bottom Sheet (Mobile) / Docked Side Panel (Desktop lg:) */}
      {activeTab && (
        <section
          className={`fixed z-30 studio-glass-strong shadow-2xl flex flex-col transition-all duration-200
            inset-x-0 bottom-[calc(6.2rem+var(--safe-bottom))] rounded-t-2xl border-t border-white/15
            ${sheetExpanded ? "h-[70dvh]" : "h-[43dvh]"}
            lg:inset-x-auto lg:right-3 lg:top-[4.4rem] lg:bottom-[calc(6.6rem+var(--safe-bottom))] lg:w-[370px] lg:h-auto lg:rounded-2xl lg:border`}
        >
          {/* Sheet Header */}
          <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <h2 className="text-xs font-bold text-white truncate">
              {TAB_TITLES[activeTab]}
            </h2>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setSheetExpanded(!sheetExpanded)}
                className="lg:hidden w-7 h-7 rounded-md bg-white/6 flex items-center justify-center text-slate-300"
                title={sheetExpanded ? "تصغير" : "توسيع"}
              >
                {sheetExpanded ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronUp className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab(null)}
                className="w-7 h-7 rounded-md bg-white/6 hover:bg-white/14 flex items-center justify-center text-slate-300"
                title="إغلاق اللوحة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Sheet Scrollable Content */}
          <div className="flex-1 overflow-y-auto p-3.5 select-text">
            {activeTab === "scene" && <SceneOutlinerPanel engine={engine} />}
            {activeTab === "assets" && <AssetVaultPanel engine={engine} />}
            {activeTab === "characters" && <CharacterEditorPanel engine={engine} />}
            {activeTab === "inspector" && <InspectorPanel engine={engine} />}
            {activeTab === "timeline" && <TimelinePanel engine={engine} />}
            {activeTab === "world" && <WorldPanel engine={engine} />}
            {activeTab === "director" && (
              <DirectorPanel
                engine={engine}
                onToggleRecord={handleToggleRecord}
              />
            )}
          </div>
        </section>
      )}

      {/* Bottom Transport Bar + Mobile Navigation Dock */}
      <footer className="absolute bottom-0 inset-x-0 z-40 studio-glass-strong border-t border-white/10 pb-[var(--safe-bottom)]">
        {/* Compact Transport Scrubber */}
        <div className="h-10 px-2.5 sm:px-4 border-b border-white/8 flex items-center gap-2">
          <button
            type="button"
            onClick={() => engineRef.current?.stop()}
            className="w-7 h-7 rounded-md bg-white/6 hover:bg-white/12 flex items-center justify-center text-slate-200 shrink-0"
            title="إعادة للبداية"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (isPlaying) engineRef.current?.pause();
              else engineRef.current?.play();
            }}
            className="w-8 h-8 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 shadow shadow-amber-500/30"
            title={isPlaying ? "إيقاف مؤقت" : "تشغيل المشهد"}
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            )}
          </button>
          <span
            className="text-[10px] font-mono tabular-nums text-amber-300 shrink-0 w-14 text-center"
            dir="ltr"
          >
            {formatTimecode(currentTime, scene?.timeline.fps ?? 30)}
          </span>
          <input
            type="range"
            min={0}
            max={dur}
            step={0.05}
            value={currentTime}
            onChange={(e) => {
              const t = Number(e.target.value);
              setCurrentTime(t);
              engineRef.current?.seek(t);
            }}
            dir="ltr"
            className="studio-slider flex-1"
            aria-label="شريط التشغيل الزمني"
          />
          <span
            className="hidden sm:inline text-[10px] font-mono tabular-nums text-slate-400 shrink-0"
            dir="ltr"
          >
            {dur.toFixed(0)}s
          </span>
        </div>

        {/* Thumb-Friendly Dock */}
        <nav
          className="no-scrollbar mx-auto flex h-14 max-w-3xl overflow-x-auto px-1"
          aria-label="أدوات الاستوديو"
        >
          {DOCK_TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => toggleTab(t.id)}
                aria-label={t.label}
                aria-pressed={active}
                className={`relative flex min-w-[62px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl transition ${
                  active ? "text-amber-400" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {active && (
                  <span className="absolute top-1 w-6 h-0.5 rounded-full bg-amber-400" />
                )}
                <Icon className="w-[18px] h-[18px]" />
                <span className="text-[10px] font-medium leading-none">
                  {t.label}
                </span>
              </button>
            );
          })}
        </nav>
      </footer>
    </div>
  );
}
