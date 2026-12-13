"use client";

import { useRef, useState } from "react";
import {
  Upload,
  Plus,
  Sparkles,
  Trash2,
  CheckCircle2,
  Loader2,
  User,
  Car,
  Plane,
  Bot,
  Box,
  Building2,
} from "lucide-react";
import { useStudioStore } from "@/store/studioStore";
import { suggestionsToJoints } from "@/engine/assetAnalyzer";
import { CATEGORY_LABELS, formatSizeKb } from "@/lib/format";
import type { UfuqEngine } from "@/engine/UfuqEngine";
import type { AssetCategory, AssetRecord, SceneEntity } from "@/engine/types";

const CAT_ICON: Record<AssetCategory, typeof Box> = {
  character: User,
  vehicle: Car,
  aircraft: Plane,
  robot: Bot,
  prop: Box,
  environment: Building2,
};

const CATS: Array<"all" | AssetCategory> = [
  "all",
  "character",
  "vehicle",
  "aircraft",
  "robot",
  "prop",
  "environment",
];

export function AssetVaultPanel({ engine }: { engine: UfuqEngine | null }) {
  const {
    assets,
    scene,
    addAsset,
    removeAsset,
    mutateScene,
    setSelectedEntityId,
    setActiveTab,
    showToast,
  } = useStudioStore();

  const [filter, setFilter] = useState<"all" | AssetCategory>("all");
  const [uploading, setUploading] = useState(false);
  const [lastAnalyzed, setLastAnalyzed] = useState<AssetRecord | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const visibleAssets =
    filter === "all" ? assets : assets.filter((a) => a.category === filter);

  function spawnAsset(asset: AssetRecord) {
    if (!scene) return;
    const count = scene.entities.length;
    const angle = (count * 1.15) % (Math.PI * 2);
    const radius = count === 0 ? 0 : 2.8 + (count % 3) * 1.8;
    const isAir = asset.category === "aircraft" && /drone/i.test(asset.modelUrl + asset.name);
    const pos: [number, number, number] = [
      Number((Math.cos(angle) * radius).toFixed(2)),
      isAir ? 3.2 : 0,
      Number((Math.sin(angle) * radius).toFixed(2)),
    ];

    const id = `ent-${Date.now().toString(36)}`;
    const defaultClip = asset.metadata.animations[0] ?? null;
    const morphTargets: Record<string, number> = {};
    for (const m of asset.metadata.morphTargets) morphTargets[m] = 0;

    const entity: SceneEntity = {
      id,
      name: asset.nameAr,
      assetId: asset.id,
      modelUrl: asset.modelUrl,
      category: asset.category,
      position: pos,
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      targetSizeM: asset.metadata.defaultSizeM || 2,
      visible: true,
      groundSnap: !isAir,
      animation: {
        activeClip: defaultClip,
        speed: 1,
        loop: true,
        playing: Boolean(defaultClip),
        crossfadeSec: 0.3,
        morphTargets,
        showSkeleton: false,
      },
      joints: suggestionsToJoints(
        asset.metadata.detectedJoints,
        asset.category === "aircraft"
      ),
      physics: {
        type: asset.category === "environment" ? "static" : "kinematic",
        mass:
          asset.category === "vehicle"
            ? 1400
            : asset.category === "character"
              ? 75
              : 25,
        friction: 0.7,
        restitution: 0.15,
        shape: asset.category === "character" ? "capsule" : "box",
      },
      audio: {
        profile:
          asset.category === "vehicle"
            ? "engine"
            : asset.category === "aircraft"
              ? isAir
                ? "rotor"
                : "propeller"
              : asset.category === "character"
                ? "footsteps"
                : "none",
        volume: 0.4,
        pitch: 1,
        enabled: true,
      },
      attachedVfx: "none",
    };

    mutateScene((d) => {
      d.entities.push(entity);
    });
    void engine?.spawnEntity(entity);
    setSelectedEntityId(id);
    engine?.selectEntity(id);
    showToast(`تمت إضافة "${asset.nameAr}" إلى المشهد`, "success");
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/assets/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "فشل رفع الملف");
      addAsset(data.asset);
      setLastAnalyzed(data.asset);
      showToast(`تم استيراد وتحليل "${data.asset.nameAr}" بنجاح`, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "تعذّر استيراد النموذج",
        "error"
      );
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleDeleteAsset(asset: AssetRecord) {
    const res = await fetch(`/api/assets/${asset.id}`, { method: "DELETE" });
    if (res.ok) {
      removeAsset(asset.id);
      if (lastAnalyzed?.id === asset.id) setLastAnalyzed(null);
      showToast(`تم حذف الأصل "${asset.nameAr}"`, "info");
    }
  }

  return (
    <div className="space-y-3.5">
      {/* Real GLB / GLTF Importer */}
      <div className="rounded-xl bg-gradient-to-l from-cyan-500/12 to-amber-500/10 border border-cyan-400/30 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              استيراد نموذج ثلاثي الأبعاد حقيقي
            </div>
            <p className="text-[10px] text-slate-300 mt-0.5">
              يدعم <span className="font-mono" dir="ltr">.glb / .gltf</span> مع فحص ذكي فوري للعظام والمفاصل والحركات (حتى 25MB).
            </p>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-bold shrink-0 disabled:opacity-50"
          >
            {uploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            <span>{uploading ? "تحليل..." : "رفع ملف"}</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".glb,.gltf"
            className="hidden"
            onChange={handleFileUpload}
          />
        </div>

        {lastAnalyzed && (
          <div className="rounded-lg bg-black/45 border border-emerald-400/30 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-300 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                تقرير المحلل الذكي: {lastAnalyzed.nameAr}
              </span>
              <button
                type="button"
                onClick={() => {
                  spawnAsset(lastAnalyzed);
                  setActiveTab("inspector");
                }}
                className="text-[10px] font-bold text-amber-300 underline"
              >
                إدراج وفحص
              </button>
            </div>
            <ul className="space-y-0.5 text-[10px] text-slate-300 list-disc pr-4">
              {lastAnalyzed.metadata.notesAr.slice(0, 3).map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Category Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {CATS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setFilter(c)}
            className={`h-7 px-2.5 rounded-full text-[11px] font-medium shrink-0 border transition ${
              filter === c
                ? "bg-amber-500 text-slate-950 border-amber-400 font-bold"
                : "bg-white/5 text-slate-300 border-white/10"
            }`}
          >
            {c === "all" ? `الكل (${assets.length})` : CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>

      {/* Asset Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {visibleAssets.map((asset) => {
          const Icon = CAT_ICON[asset.category] ?? Box;
          return (
            <div
              key={asset.id}
              className="rounded-xl bg-white/4 border border-white/10 p-2.5 flex flex-col gap-2"
            >
              <div className="flex items-start gap-2.5">
                <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-amber-500/20 to-cyan-500/20 border border-white/10 flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5 text-amber-300" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white leading-snug line-clamp-1">
                    {asset.nameAr}
                  </div>
                  <div className="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                    <span>{CATEGORY_LABELS[asset.category]}</span>
                    <span>•</span>
                    <span className="font-mono" dir="ltr">
                      {formatSizeKb(asset.fileSizeKb)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1 text-[9px] font-mono">
                {asset.metadata.hasPBR && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                    PBR
                  </span>
                )}
                {asset.metadata.hasDraco && (
                  <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300">
                    DRACO
                  </span>
                )}
                {asset.metadata.boneCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-white/8 text-slate-300">
                    {asset.metadata.boneCount} عظمة
                  </span>
                )}
                {asset.metadata.animations.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-white/8 text-slate-300">
                    {asset.metadata.animations.length} حركة
                  </span>
                )}
                {asset.metadata.detectedJoints.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                    {asset.metadata.detectedJoints.length} مفصل
                  </span>
                )}
                {asset.metadata.morphTargets.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300">
                    Morph×{asset.metadata.morphTargets.length}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 mt-auto">
                <button
                  type="button"
                  onClick={() => spawnAsset(asset)}
                  className="flex-1 inline-flex items-center justify-center gap-1 h-8 rounded-lg bg-amber-500/20 hover:bg-amber-500 text-amber-200 hover:text-slate-950 border border-amber-500/35 text-[11px] font-bold transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  إضافة للمشهد
                </button>
                {!asset.isBuiltin && (
                  <button
                    type="button"
                    onClick={() => handleDeleteAsset(asset)}
                    className="w-8 h-8 rounded-lg bg-white/6 hover:bg-rose-500/25 flex items-center justify-center text-slate-400 hover:text-rose-300"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
