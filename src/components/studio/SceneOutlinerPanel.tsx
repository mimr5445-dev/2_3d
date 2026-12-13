"use client";

import {
  Eye,
  EyeOff,
  Trash2,
  Crosshair,
  Camera,
  Plus,
  Copy,
  User,
  Car,
  Plane,
  Bot,
  Box,
  Building2,
} from "lucide-react";
import { useStudioStore } from "@/store/studioStore";
import type { UfuqEngine } from "@/engine/UfuqEngine";
import type { AssetCategory, SceneEntity } from "@/engine/types";

const CAT_ICON: Record<AssetCategory, typeof Box> = {
  character: User,
  vehicle: Car,
  aircraft: Plane,
  robot: Bot,
  prop: Box,
  environment: Building2,
};

export function SceneOutlinerPanel({ engine }: { engine: UfuqEngine | null }) {
  const {
    scene,
    selectedEntityId,
    setSelectedEntityId,
    mutateScene,
    setActiveTab,
    showToast,
  } = useStudioStore();

  if (!scene) return null;

  function handleSelect(id: string) {
    setSelectedEntityId(id);
    engine?.selectEntity(id);
  }

  function handleFocus(id: string) {
    setSelectedEntityId(id);
    engine?.selectEntity(id);
    engine?.focusEntity(id);
  }

  function handleToggleVis(ent: SceneEntity) {
    mutateScene((d) => {
      const target = d.entities.find((e) => e.id === ent.id);
      if (target) {
        target.visible = !target.visible;
        engine?.updateEntity(target);
      }
    });
  }

  function handleDuplicate(ent: SceneEntity) {
    const newId = `ent-${Date.now().toString(36)}`;
    const copy: SceneEntity = {
      ...structuredClone(ent),
      id: newId,
      name: `${ent.name} (نسخة)`,
      position: [ent.position[0] + 2.2, ent.position[1], ent.position[2] + 1.4],
    };
    mutateScene((d) => {
      d.entities.push(copy);
    });
    void engine?.spawnEntity(copy);
    setSelectedEntityId(newId);
    showToast(`تم نسخ "${ent.name}"`, "success");
  }

  function handleDelete(id: string, name: string) {
    mutateScene((d) => {
      d.entities = d.entities.filter((e) => e.id !== id);
      d.timeline.keyframes = d.timeline.keyframes.filter((k) => k.targetId !== id);
      d.timeline.events = d.timeline.events.filter((ev) => ev.targetId !== id);
    });
    engine?.removeEntityRuntime(id);
    if (selectedEntityId === id) setSelectedEntityId(null);
    showToast(`تم حذف "${name}"`, "info");
  }

  function handleAddCamera() {
    if (!engine) return;
    const state = engine.getCurrentCameraState();
    const id = `cam-${Date.now().toString(36)}`;
    const num = scene!.cameras.length + 1;
    const shot = {
      id,
      name: `كاميرا ${num}`,
      position: state.position,
      target: state.target,
      fov: state.fov,
      lensMm: Math.round(1600 / Math.max(20, state.fov)),
      shakeIntensity: 0.03,
    };
    mutateScene((d) => {
      d.cameras.push(shot);
      d.activeCameraId = id;
    });
    showToast(`تم حفظ "${shot.name}" من الزاوية الحالية`, "success");
  }

  function handleDeleteCamera(id: string) {
    if (scene!.cameras.length <= 1) {
      showToast("يجب الإبقاء على كاميرا واحدة على الأقل", "warn");
      return;
    }
    mutateScene((d) => {
      d.cameras = d.cameras.filter((c) => c.id !== id);
      d.timeline.cameraCuts = d.timeline.cameraCuts.filter((c) => c.cameraId !== id);
      if (d.activeCameraId === id && d.cameras[0]) {
        d.activeCameraId = d.cameras[0].id;
      }
    });
  }

  return (
    <div className="space-y-4">
      {/* Entities */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-300">
            عناصر العالم ({scene.entities.length})
          </h3>
          <button
            type="button"
            onClick={() => setActiveTab("assets")}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-400 hover:text-amber-300"
          >
            <Plus className="w-3.5 h-3.5" />
            إضافة أصل
          </button>
        </div>

        {scene.entities.length === 0 ? (
          <div className="rounded-xl bg-white/4 border border-dashed border-white/15 p-4 text-center text-xs text-slate-400">
            المشهد فارغ. افتح تبويب <span className="text-amber-300">الأصول</span> لإضافة شخصيات ومركبات حقيقية.
          </div>
        ) : (
          <div className="space-y-1.5">
            {scene.entities.map((ent) => {
              const Icon = CAT_ICON[ent.category] ?? Box;
              const selected = ent.id === selectedEntityId;
              return (
                <div
                  key={ent.id}
                  onClick={() => handleSelect(ent.id)}
                  className={`flex items-center gap-2 p-2 rounded-xl border cursor-pointer transition ${
                    selected
                      ? "bg-amber-500/15 border-amber-400/50"
                      : "bg-white/4 border-white/8 hover:bg-white/8"
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      selected
                        ? "bg-amber-500 text-slate-950"
                        : "bg-white/8 text-slate-300"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white truncate">
                      {ent.name}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono truncate" dir="ltr">
                      {ent.joints.length > 0
                        ? `${ent.joints.length} joints`
                        : ent.animation.activeClip || ent.category}
                    </div>
                  </div>
                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => handleFocus(ent.id)}
                      title="تركيز الكاميرا"
                      className="w-7 h-7 rounded-md bg-white/6 hover:bg-white/15 flex items-center justify-center text-cyan-300"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleVis(ent)}
                      title={ent.visible ? "إخفاء" : "إظهار"}
                      className="w-7 h-7 rounded-md bg-white/6 hover:bg-white/15 flex items-center justify-center text-slate-300"
                    >
                      {ent.visible ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(ent)}
                      title="نسخ"
                      className="w-7 h-7 rounded-md bg-white/6 hover:bg-white/15 flex items-center justify-center text-slate-300"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(ent.id, ent.name)}
                      title="حذف"
                      className="w-7 h-7 rounded-md bg-white/6 hover:bg-rose-500/25 flex items-center justify-center text-slate-400 hover:text-rose-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Cameras */}
      <div className="space-y-2 pt-2 border-t border-white/8">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-300">
            الكاميرات السينمائية ({scene.cameras.length})
          </h3>
          <button
            type="button"
            onClick={handleAddCamera}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200"
          >
            <Plus className="w-3.5 h-3.5" />
            حفظ زاوية
          </button>
        </div>
        <div className="space-y-1.5">
          {scene.cameras.map((cam, idx) => {
            const active = cam.id === scene.activeCameraId;
            return (
              <div
                key={cam.id}
                onClick={() => {
                  mutateScene((d) => {
                    d.activeCameraId = cam.id;
                  });
                  engine?.applyCameraShot(cam, false);
                }}
                className={`flex items-center gap-2 p-2 rounded-xl border cursor-pointer transition ${
                  active
                    ? "bg-cyan-500/15 border-cyan-400/50"
                    : "bg-white/4 border-white/8 hover:bg-white/8"
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center text-[10px] font-mono font-bold shrink-0 ${
                    active ? "bg-cyan-400 text-slate-950" : "bg-white/8 text-cyan-300"
                  }`}
                >
                  C{idx + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">
                    {cam.name}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400" dir="ltr">
                    {cam.lensMm}mm · FOV {cam.fov}°
                  </div>
                </div>
                <Camera className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                {scene.cameras.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteCamera(cam.id);
                    }}
                    className="w-7 h-7 rounded-md hover:bg-rose-500/20 flex items-center justify-center text-slate-400 hover:text-rose-300"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
