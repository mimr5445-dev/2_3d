"use client";

import { useState } from "react";
import {
  Move,
  Activity,
  Cog,
  Atom,
  Palette,
  Play,
  Pause,
  Bone,
  Sparkles,
  Crosshair,
  RotateCw,
  Zap,
} from "lucide-react";
import { useStudioStore } from "@/store/studioStore";
import { detectJointsFromNodeNames, suggestionsToJoints } from "@/engine/assetAnalyzer";
import type { UfuqEngine } from "@/engine/UfuqEngine";
import type { PhysicsBodyType, SceneEntity, Vec3 } from "@/engine/types";

type SubTab = "transform" | "anim" | "joints" | "physics" | "material";

const COLOR_SWATCHES = [
  "#c81e2b",
  "#f59e0b",
  "#0ea5e9",
  "#10b981",
  "#e2e8f0",
  "#1e293b",
  "#7c3aed",
  "#d97706",
];

export function InspectorPanel({ engine }: { engine: UfuqEngine | null }) {
  const {
    scene,
    selectedEntityId,
    runtimeInfo,
    updateEntity,
    showToast,
  } = useStudioStore();
  const [sub, setSub] = useState<SubTab>("transform");

  const entity = scene?.entities.find((e) => e.id === selectedEntityId) ?? null;
  const info = entity ? runtimeInfo[entity.id] : null;

  if (!entity) {
    return (
      <div className="rounded-xl bg-white/4 border border-dashed border-white/15 p-6 text-center text-xs text-slate-400">
        اضغط على أي شخصية أو مركبة داخل المشهد ثلاثي الأبعاد — أو اخترها من تبويب{" "}
        <span className="text-amber-300">المشهد</span> — لتحرير خصائصها ومفاصلها وحركتها.
      </div>
    );
  }

  function commit(fn: (ent: SceneEntity) => void) {
    if (!entity) return;
    updateEntity(entity.id, (draft) => {
      fn(draft);
      engine?.updateEntity(draft);
    });
  }

  function setVec(
    field: "position" | "rotation" | "scale",
    axis: 0 | 1 | 2,
    val: number
  ) {
    commit((d) => {
      const next: Vec3 = [...d[field]] as Vec3;
      next[axis] = val;
      d[field] = next;
    });
  }

  function handleAutoRig() {
    if (!info) {
      showToast("انتظر اكتمال تحميل النموذج أولًا", "warn");
      return;
    }
    const suggestions = detectJointsFromNodeNames(info.nodeNames);
    if (suggestions.length === 0) {
      showToast("لم تُرصد مفاصل ميكانيكية مستقلة في أسماء عقد هذا النموذج", "info");
      return;
    }
    const joints = suggestionsToJoints(suggestions, false);
    commit((d) => {
      d.joints = joints;
    });
    showToast(`تم تجهيز ${joints.length} مفصلًا ميكانيكيًا تلقائيًا`, "success");
  }

  const tabs: Array<{ id: SubTab; label: string; icon: typeof Move }> = [
    { id: "transform", label: "تحويل", icon: Move },
    { id: "anim", label: "حركة", icon: Activity },
    { id: "joints", label: `مفاصل (${entity.joints.length})`, icon: Cog },
    { id: "physics", label: "فيزياء", icon: Atom },
    { id: "material", label: "خامة", icon: Palette },
  ];

  const availableClips = info?.animations ?? (entity.animation.activeClip ? [entity.animation.activeClip] : []);
  const availableMorphs =
    info?.morphTargets ?? Object.keys(entity.animation.morphTargets);

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/8">
        <div className="min-w-0">
          <input
            type="text"
            value={entity.name}
            onChange={(e) => commit((d) => { d.name = e.target.value; })}
            className="bg-transparent text-sm font-bold text-white focus:outline-none focus:text-amber-300 w-full truncate"
          />
          <div className="text-[10px] font-mono text-slate-400 flex items-center gap-2" dir="ltr">
            {info ? (
              <>
                <span>{info.triangleCount.toLocaleString()} tris</span>
                {info.boneCount > 0 && <span>· {info.boneCount} bones</span>}
                {info.animations.length > 0 && <span>· {info.animations.length} clips</span>}
              </>
            ) : (
              <span className="text-amber-300">جارٍ تحميل GLB...</span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => engine?.focusEntity(entity.id)}
          className="h-8 px-2.5 rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 text-[11px] font-medium inline-flex items-center gap-1 shrink-0"
        >
          <Crosshair className="w-3.5 h-3.5" />
          تركيز
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = sub === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSub(t.id)}
              className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-[11px] font-medium shrink-0 border transition ${
                active
                  ? "bg-amber-500 text-slate-950 border-amber-400 font-bold"
                  : "bg-white/5 text-slate-300 border-white/10"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TRANSFORM */}
      {sub === "transform" && (
        <div className="space-y-3">
          {(
            [
              { key: "position", label: "الموقع (متر)", step: 0.2, min: -40, max: 40 },
              { key: "rotation", label: "الدوران (درجة)", step: 1, min: -180, max: 180 },
              { key: "scale", label: "المقياس", step: 0.05, min: 0.2, max: 4 },
            ] as const
          ).map((row) => (
            <div key={row.key} className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">{row.label}</div>
              <div className="grid grid-cols-3 gap-2" dir="ltr">
                {(["X", "Y", "Z"] as const).map((lbl, idx) => (
                  <label
                    key={lbl}
                    className="flex items-center gap-1.5 h-9 px-2 rounded-lg bg-black/45 border border-white/10 focus-within:border-amber-400/60"
                  >
                    <span
                      className={`text-[10px] font-mono font-bold ${
                        idx === 0
                          ? "text-rose-400"
                          : idx === 1
                            ? "text-emerald-400"
                            : "text-sky-400"
                      }`}
                    >
                      {lbl}
                    </span>
                    <input
                      type="number"
                      step={row.step}
                      min={row.min}
                      max={row.max}
                      value={entity[row.key][idx as 0 | 1 | 2]}
                      onChange={(e) =>
                        setVec(
                          row.key,
                          idx as 0 | 1 | 2,
                          Number(e.target.value) || 0
                        )
                      }
                      className="w-full bg-transparent text-xs font-mono tabular-nums text-white focus:outline-none"
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}

          <label className="flex items-center justify-between p-2.5 rounded-xl bg-white/4 border border-white/8 text-xs">
            <span className="text-slate-200">تثبيت تلقائي على سطح التضاريس</span>
            <input
              type="checkbox"
              checked={entity.groundSnap}
              onChange={(e) => commit((d) => { d.groundSnap = e.target.checked; })}
              className="w-4 h-4 accent-amber-500"
            />
          </label>
        </div>
      )}

      {/* ANIMATION & MORPH TARGETS */}
      {sub === "anim" && (
        <div className="space-y-3">
          {availableClips.length === 0 ? (
            <div className="p-3 rounded-xl bg-white/4 text-xs text-slate-400 text-center">
              لا يحتوي هذا النموذج على مقاطع تحريك هيكلي مدمجة.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300">
                  مقاطع الحركة (مزج سلس Crossfade)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    commit((d) => {
                      d.animation.playing = !d.animation.playing;
                    })
                  }
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-amber-500/20 text-amber-300 text-[11px] font-bold"
                >
                  {entity.animation.playing ? (
                    <Pause className="w-3 h-3" />
                  ) : (
                    <Play className="w-3 h-3" />
                  )}
                  {entity.animation.playing ? "إيقاف" : "تشغيل"}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {availableClips.map((clip) => {
                  const active = entity.animation.activeClip === clip;
                  return (
                    <button
                      key={clip}
                      type="button"
                      onClick={() =>
                        commit((d) => {
                          d.animation.activeClip = clip;
                          d.animation.playing = true;
                        })
                      }
                      className={`h-8 px-3 rounded-lg text-[11px] font-mono border transition ${
                        active
                          ? "bg-amber-500 text-slate-950 border-amber-400 font-bold"
                          : "bg-white/5 text-slate-200 border-white/10 hover:bg-white/10"
                      }`}
                      dir="ltr"
                    >
                      {clip}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300">سرعة الحركة</span>
                  <span className="font-mono text-amber-300" dir="ltr">
                    {entity.animation.speed.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={2.5}
                  step={0.05}
                  value={entity.animation.speed}
                  onChange={(e) =>
                    commit((d) => {
                      d.animation.speed = Number(e.target.value);
                    })
                  }
                  className="studio-slider"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center justify-between p-2 rounded-lg bg-white/4 border border-white/8 text-[11px]">
                  <span>تكرار الحركة</span>
                  <input
                    type="checkbox"
                    checked={entity.animation.loop}
                    onChange={(e) =>
                      commit((d) => {
                        d.animation.loop = e.target.checked;
                      })
                    }
                    className="accent-amber-500"
                  />
                </label>
                {info && info.boneCount > 0 && (
                  <label className="flex items-center justify-between p-2 rounded-lg bg-white/4 border border-white/8 text-[11px]">
                    <span className="inline-flex items-center gap-1">
                      <Bone className="w-3 h-3 text-cyan-300" />
                      الهيكل العظمي
                    </span>
                    <input
                      type="checkbox"
                      checked={entity.animation.showSkeleton}
                      onChange={(e) =>
                        commit((d) => {
                          d.animation.showSkeleton = e.target.checked;
                        })
                      }
                      className="accent-cyan-400"
                    />
                  </label>
                )}
              </div>
            </>
          )}

          {/* Facial Morph Targets */}
          {availableMorphs.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-white/8">
              <div className="text-[11px] font-bold text-violet-300">
                تعبيرات الوجه والتشوه الهندسي (Morph Targets)
              </div>
              {availableMorphs.map((m) => {
                const val = entity.animation.morphTargets[m] ?? 0;
                return (
                  <div key={m} className="space-y-0.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-mono text-slate-200" dir="ltr">
                        {m}
                      </span>
                      <span className="font-mono text-violet-300" dir="ltr">
                        {Math.round(val * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={val}
                      onChange={(e) =>
                        commit((d) => {
                          d.animation.morphTargets[m] = Number(e.target.value);
                        })
                      }
                      className="studio-slider cyan"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MECHANICAL JOINTS */}
      {sub === "joints" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleAutoRig}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 text-[11px] font-bold"
            >
              <Sparkles className="w-3.5 h-3.5" />
              فحص وتجهيز ذكي
            </button>
            {entity.joints.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    commit((d) => {
                      for (const j of d.joints) {
                        if (j.kind !== "steering" && j.kind !== "lens" && j.kind !== "hinge") {
                          j.autoSpin = true;
                        }
                      }
                    })
                  }
                  className="h-7 px-2 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold"
                >
                  تشغيل الكل
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commit((d) => {
                      for (const j of d.joints) j.autoSpin = false;
                    })
                  }
                  className="h-7 px-2 rounded-md bg-white/8 text-slate-300 text-[10px]"
                >
                  إيقاف
                </button>
              </div>
            )}
          </div>

          {entity.joints.length === 0 ? (
            <div className="p-3 rounded-xl bg-white/4 text-xs text-slate-400 text-center">
              لا توجد مفاصل ميكانيكية معرّفة لهذا العنصر. جرّب تحديد سيارة GT أو المدرعة أو المُسيّرة أو الطائرة.
            </div>
          ) : (
            <div className="space-y-2.5">
              {entity.joints.map((j) => (
                <div
                  key={j.id}
                  className="rounded-xl bg-white/4 border border-white/10 p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-white">{j.labelAr}</div>
                      <div className="text-[10px] font-mono text-slate-400" dir="ltr">
                        {j.nodeName} · axis {j.axis.toUpperCase()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        commit((d) => {
                          const target = d.joints.find((x) => x.id === j.id);
                          if (target) target.autoSpin = !target.autoSpin;
                        })
                      }
                      className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-[10px] font-bold border transition ${
                        j.autoSpin
                          ? "bg-emerald-500/25 border-emerald-400/50 text-emerald-200"
                          : "bg-white/6 border-white/10 text-slate-300"
                      }`}
                    >
                      <RotateCw className={`w-3 h-3 ${j.autoSpin ? "animate-spin" : ""}`} />
                      {j.autoSpin ? "يدور" : "دوران"}
                    </button>
                  </div>

                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>الزاوية اليدوية</span>
                      <span className="font-mono text-amber-300" dir="ltr">
                        {j.angleDeg.toFixed(0)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={j.minDeg}
                      max={j.maxDeg}
                      step={1}
                      value={j.angleDeg}
                      onChange={(e) =>
                        commit((d) => {
                          const target = d.joints.find((x) => x.id === j.id);
                          if (target) target.angleDeg = Number(e.target.value);
                        })
                      }
                      className="studio-slider"
                    />
                  </div>

                  {j.steerAxis && (
                    <div className="space-y-0.5">
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>زاوية التوجيه (Steering)</span>
                        <span className="font-mono text-cyan-300" dir="ltr">
                          {(j.steerDeg ?? 0).toFixed(0)}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-35}
                        max={35}
                        step={1}
                        value={j.steerDeg ?? 0}
                        onChange={(e) =>
                          commit((d) => {
                            const target = d.joints.find((x) => x.id === j.id);
                            if (target) target.steerDeg = Number(e.target.value);
                          })
                        }
                        className="studio-slider cyan"
                      />
                    </div>
                  )}

                  {(j.kind === "wheel" || j.kind === "axle" || j.kind === "rotor" || j.kind === "propeller") && (
                    <div className="space-y-0.5">
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>سرعة الدوران (RPM)</span>
                        <span className="font-mono text-emerald-300" dir="ltr">
                          {j.rpm} RPM
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-900}
                        max={900}
                        step={10}
                        value={j.rpm}
                        onChange={(e) =>
                          commit((d) => {
                            const target = d.joints.find((x) => x.id === j.id);
                            if (target) target.rpm = Number(e.target.value);
                          })
                        }
                        className="studio-slider cyan"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PHYSICS */}
      {sub === "physics" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">نوع الجسم الفيزيائي</div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { k: "none", l: "معطّل" },
                  { k: "static", l: "ثابت" },
                  { k: "kinematic", l: "حركي" },
                  { k: "dynamic", l: "ديناميكي" },
                ] as Array<{ k: PhysicsBodyType; l: string }>
              ).map((opt) => (
                <button
                  key={opt.k}
                  type="button"
                  onClick={() =>
                    commit((d) => {
                      d.physics.type = opt.k;
                    })
                  }
                  className={`h-8 rounded-lg text-[11px] border transition ${
                    entity.physics.type === opt.k
                      ? "bg-cyan-400 text-slate-950 border-cyan-300 font-bold"
                      : "bg-white/5 text-slate-300 border-white/10"
                  }`}
                >
                  {opt.l}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">الكتلة (كجم)</span>
              <span className="font-mono text-cyan-300" dir="ltr">
                {entity.physics.mass} kg
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={5000}
              step={5}
              value={entity.physics.mass}
              onChange={(e) =>
                commit((d) => {
                  d.physics.mass = Number(e.target.value);
                })
              }
              className="studio-slider cyan"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                if (entity.physics.type !== "dynamic") {
                  commit((d) => {
                    d.physics.type = "dynamic";
                  });
                }
                setTimeout(() => {
                  engine?.physics.applyImpulse(entity.id, [
                    (Math.random() - 0.5) * entity.physics.mass * 3,
                    entity.physics.mass * 6.5,
                    (Math.random() - 0.5) * entity.physics.mass * 3,
                  ]);
                }, 40);
                showToast("تم تطبيق قوة دفع فيزيائية!", "info");
              }}
              className="h-9 rounded-lg bg-amber-500/20 border border-amber-500/35 text-amber-200 text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Zap className="w-3.5 h-3.5" />
              دفع للأعلى
            </button>
            <button
              type="button"
              onClick={() => {
                engine?.physics.spawnDebrisCluster(
                  [entity.position[0], entity.position[1] + 5.5, entity.position[2]],
                  6
                );
                showToast("تم إسقاط أجسام صلبة ديناميكية", "info");
              }}
              className="h-9 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-cyan-200 text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Atom className="w-3.5 h-3.5" />
              إسقاط حطام
            </button>
          </div>
        </div>
      )}

      {/* MATERIAL, VFX & AUDIO */}
      {sub === "material" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">لون طلاء PBR</div>
            <div className="flex items-center gap-2 flex-wrap">
              {COLOR_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() =>
                    commit((d) => {
                      d.materialOverride = {
                        ...d.materialOverride,
                        tintColor: hex,
                      };
                    })
                  }
                  className="w-7 h-7 rounded-full border-2 border-white/25 hover:scale-110 transition"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">المعدنية (Metalness)</span>
              <span className="font-mono text-amber-300" dir="ltr">
                {(entity.materialOverride?.metalness ?? 0.5).toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={entity.materialOverride?.metalness ?? 0.5}
              onChange={(e) =>
                commit((d) => {
                  d.materialOverride = {
                    ...d.materialOverride,
                    metalness: Number(e.target.value),
                  };
                })
              }
              className="studio-slider"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">الخشونة (Roughness)</span>
              <span className="font-mono text-amber-300" dir="ltr">
                {(entity.materialOverride?.roughness ?? 0.4).toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.02}
              max={1}
              step={0.02}
              value={entity.materialOverride?.roughness ?? 0.4}
              onChange={(e) =>
                commit((d) => {
                  d.materialOverride = {
                    ...d.materialOverride,
                    roughness: Number(e.target.value),
                  };
                })
              }
              className="studio-slider"
            />
          </div>

          <div className="space-y-1.5 pt-2 border-t border-white/8">
            <div className="text-[11px] font-semibold text-slate-300">مؤثر بصري مرتبط بالعنصر</div>
            <div className="grid grid-cols-5 gap-1">
              {(["none", "dust", "smoke", "fire", "sparks"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => commit((d) => { d.attachedVfx = v; })}
                  className={`h-8 rounded-lg text-[10px] border ${
                    (entity.attachedVfx ?? "none") === v
                      ? "bg-amber-500 text-slate-950 border-amber-400 font-bold"
                      : "bg-white/5 text-slate-300 border-white/10"
                  }`}
                >
                  {v === "none"
                    ? "بدون"
                    : v === "dust"
                      ? "غبار"
                      : v === "smoke"
                        ? "دخان"
                        : v === "fire"
                          ? "نار"
                          : "شرر"}
                </button>
              ))}
            </div>
          </div>

          {/* PER-ENTITY CEL LOOK */}
          <div className="space-y-1.5 pt-2 border-t border-white/8">
            <div className="text-[11px] font-semibold text-slate-300">مظهر الأنمي لهذا العنصر</div>
            <div className="grid grid-cols-3 gap-1">
              {([
                [undefined, "تلقائي"],
                ["pbr", "واقعي"],
                ["anime", "أنمي"],
              ] as const).map(([v, label]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() =>
                    commit((d) => {
                      d.materialOverride = { ...d.materialOverride, style: v };
                    })
                  }
                  className={`h-8 rounded-lg text-[10px] border ${
                    (entity.materialOverride?.style ?? null) === (v ?? null)
                      ? "bg-fuchsia-500 text-slate-950 border-fuchsia-300 font-bold"
                      : "bg-white/5 text-slate-300 border-white/10"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-[10px] leading-relaxed text-slate-500">
              «تلقائي» يتبع نمط المشهد. الباقي يفرض التظليل السلّي على هذا النموذج وحده —
              مفيد لمقارنة وجهين على نفس الأصل.
            </p>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">حدّ هذا العنصر</span>
              <span className="font-mono text-fuchsia-300" dir="ltr">
                {entity.materialOverride?.outlineWidth !== undefined
                  ? (entity.materialOverride.outlineWidth * 1000).toFixed(1)
                  : "مشهد"}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.02}
              step={0.0005}
              value={entity.materialOverride?.outlineWidth ?? 0.0055}
              onChange={(e) =>
                commit((d) => {
                  d.materialOverride = {
                    ...d.materialOverride,
                    outlineWidth: Number(e.target.value),
                  };
                })
              }
              className="studio-slider"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">
              لوحة مناطق هذا النموذج
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {([
                ["hair", "الشعر"],
                ["skin", "البشرة"],
                ["garment", "الثوب"],
                ["gear", "القفازات"],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex flex-col items-center gap-1">
                  <input
                    type="color"
                    /* show the colour actually in force: override, else the scene palette */
                    value={
                      entity.materialOverride?.palette?.[key] ??
                      scene?.render?.anime?.palette[key] ??
                      "#888888"
                    }
                    onChange={(e) =>
                      commit((d) => {
                        d.materialOverride = {
                          ...d.materialOverride,
                          palette: { ...d.materialOverride?.palette, [key]: e.target.value },
                        };
                      })
                    }
                    className="w-full h-7 rounded-lg bg-black/40 border border-white/10"
                  />
                  <span className="text-[10px] text-slate-400">{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-white/8">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-300">الصوت المكاني 3D</span>
              <input
                type="checkbox"
                checked={entity.audio.enabled}
                onChange={(e) => commit((d) => { d.audio.enabled = e.target.checked; })}
                className="accent-cyan-400"
              />
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={entity.audio.volume}
              onChange={(e) =>
                commit((d) => {
                  d.audio.volume = Number(e.target.value);
                })
              }
              className="studio-slider cyan"
            />
          </div>
        </div>
      )}
    </div>
  );
}
