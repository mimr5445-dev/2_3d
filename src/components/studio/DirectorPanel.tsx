"use client";

import { useMemo, useState } from "react";
import {
  Sparkles,
  Gauge,
  Download,
  Camera,
  Film,
  Image as ImageIcon,
  FileJson,
  Wand2,
  Plus,
  Smartphone,
  Video,
  Square,
} from "lucide-react";
import { useStudioStore } from "@/store/studioStore";
import {
  generateAutoCinematicSequence,
  suggestDirectorShots,
} from "@/engine/smartDirector";
import { formatNumber, formatSizeKb } from "@/lib/format";
import {
  approxDataUrlKb,
  createRenderWithArtifact,
  dataUrlToBlob,
} from "@/lib/renderExport";
import type { UfuqEngine } from "@/engine/UfuqEngine";
import type { QualityTier } from "@/engine/types";

type SubTab = "ai" | "perf" | "export";

export function DirectorPanel({
  engine,
  onToggleRecord,
}: {
  engine: UfuqEngine | null;
  onToggleRecord: () => void;
}) {
  const {
    project,
    scene,
    selectedEntityId,
    telemetry,
    quality,
    isRecording,
    renders,
    mutateScene,
    setQuality,
    addRender,
    showToast,
  } = useStudioStore();
  const [sub, setSub] = useState<SubTab>("ai");
  /** Inline preview of a stored export artifact — only one open at a time. */
  const [preview, setPreview] = useState<{
    id: string;
    url: string;
    kind: "webm" | "json" | "png";
  } | null>(null);

  const suggestions = useMemo(
    () => (scene ? suggestDirectorShots(scene, selectedEntityId) : []),
    [scene, selectedEntityId]
  );

  if (!scene || !project) return null;

  function handleAutoSequence() {
    const generated = generateAutoCinematicSequence(scene!);
    mutateScene((d) => {
      d.cameras = generated.cameras;
      d.activeCameraId = generated.cameras[0]?.id ?? d.activeCameraId;
      d.timeline = generated.timeline;
      engine?.syncTimelineDoc(d);
    });
    if (generated.cameras[0]) {
      engine?.applyCameraShot(generated.cameras[0], false);
    }
    engine?.seek(0);
    showToast("تم توليد تسلسل إخراجي كامل (4 كاميرات + أحداث + مؤثرات)!", "success");
  }

  async function handleScreenshot() {
    const dataUrl = engine?.captureScreenshot();
    if (!dataUrl) {
      showToast("تعذّر التقاط الصورة من منفذ العرض", "error");
      return;
    }
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${project!.slug}-frame.png`;
    a.click();

    const blob = dataUrlToBlob(dataUrl);
    const { render, uploaded, error } = await createRenderWithArtifact(
      {
        projectId: project!.id,
        title: `لقطة ثابتة — ${project!.title}`,
        format: "png",
        resolution: `${window.innerWidth}x${window.innerHeight}`,
        durationSec: 0,
        fileSizeKb: approxDataUrlKb(dataUrl),
      },
      blob,
      "png"
    );
    if (render) addRender(render);
    if (!uploaded) {
      showToast(`حُفظت اللقطة محليًا — تعذّر رفعها${error ? ` (${error})` : ""}`, "warn");
    }
    showToast("تم حفظ لقطة PNG بنجاح", "success");
  }

  const tabs: Array<{ id: SubTab; label: string; icon: typeof Sparkles }> = [
    { id: "ai", label: "المخرج الذكي", icon: Sparkles },
    { id: "perf", label: "الأداء", icon: Gauge },
    { id: "export", label: "التصدير", icon: Download },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-1.5">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = sub === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSub(t.id)}
              className={`inline-flex items-center justify-center gap-1 h-8 rounded-lg text-[11px] font-medium border transition ${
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

      {/* AI SMART DIRECTOR */}
      {sub === "ai" && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={handleAutoSequence}
            className="w-full h-11 rounded-xl bg-gradient-to-l from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20"
          >
            <Wand2 className="w-4 h-4" />
            توليد تسلسل سينمائي كامل تلقائيًا (20 ثانية)
          </button>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">
              زوايا كاميرا مقترحة حسب تكوين المشهد الحالي
            </div>
            {suggestions.map((s) => (
              <div
                key={s.id}
                className="rounded-xl bg-white/4 border border-white/10 p-2.5 flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span className="truncate">{s.titleAr}</span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5 leading-relaxed">
                    {s.descriptionAr}
                  </p>
                  <span className="inline-block mt-1 text-[10px] font-mono text-amber-300" dir="ltr">
                    {s.lensMm}mm · FOV {s.shot.fov}°
                  </span>
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      engine?.applyCameraShot({ id: s.id, ...s.shot }, false)
                    }
                    className="h-7 px-2.5 rounded-md bg-cyan-500/20 text-cyan-200 text-[10px] font-bold"
                  >
                    معاينة
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const id = `cam-${Date.now().toString(36)}`;
                      const shot = { id, ...s.shot };
                      mutateScene((d) => {
                        d.cameras.push(shot);
                        d.activeCameraId = id;
                      });
                      engine?.applyCameraShot(shot, false);
                      showToast(`تم حفظ "${shot.name}"`, "success");
                    }}
                    className="h-7 px-2.5 rounded-md bg-white/8 text-slate-200 text-[10px] inline-flex items-center justify-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" />
                    حفظ
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PERFORMANCE PROFILER */}
      {sub === "perf" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">
              مستوى الجودة (مُحسَّن للهاتف والحاسوب)
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "low", label: "اقتصادي", desc: "بدون ظلال · 1x" },
                  { id: "medium", label: "متوازن", desc: "ظلال 1K · 1.5x" },
                  { id: "cinematic", label: "سينمائي", desc: "ظلال 2K · 2x" },
                ] as Array<{ id: QualityTier; label: string; desc: string }>
              ).map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setQuality(q.id);
                    engine?.setQuality(q.id);
                    showToast(`تم ضبط الجودة: ${q.label}`, "info");
                  }}
                  className={`p-2 rounded-xl border text-center transition ${
                    quality === q.id
                      ? "bg-amber-500/20 border-amber-400 text-white"
                      : "bg-white/4 border-white/10 text-slate-300"
                  }`}
                >
                  <div className="text-xs font-bold">{q.label}</div>
                  <div className="text-[9px] text-slate-400 mt-0.5">{q.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2" dir="ltr">
            {[
              { k: "FPS", v: String(telemetry.fps), c: telemetry.fps >= 30 ? "text-emerald-300" : "text-amber-300" },
              { k: "FRAME MS", v: `${telemetry.frameMs} ms`, c: "text-cyan-300" },
              { k: "TRIANGLES", v: formatNumber(telemetry.triangles), c: "text-white" },
              { k: "DRAW CALLS", v: String(telemetry.drawCalls), c: "text-white" },
              { k: "PHYSICS", v: `${telemetry.physicsBodies} bodies`, c: "text-violet-300" },
              { k: "PARTICLES", v: String(telemetry.activeParticles), c: "text-amber-300" },
              { k: "GLB LOADED", v: `${telemetry.loadedEntities}/${telemetry.totalEntities}`, c: "text-emerald-300" },
              { k: "TEXTURES", v: String(telemetry.textures), c: "text-slate-300" },
            ].map((m) => (
              <div
                key={m.k}
                className="rounded-xl bg-black/45 border border-white/8 p-2.5 flex items-center justify-between"
              >
                <span className="text-[10px] font-mono text-slate-400">{m.k}</span>
                <span className={`text-xs font-mono font-bold tabular-nums ${m.c}`}>
                  {m.v}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* EXPORT & ANDROID API */}
      {sub === "export" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              onClick={onToggleRecord}
              className={`h-11 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 transition ${
                isRecording
                  ? "bg-rose-600 border-rose-400 text-white"
                  : "bg-rose-500/18 hover:bg-rose-500/28 border-rose-500/40 text-rose-200"
              }`}
            >
              {isRecording ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current animate-rec" />
                  إيقاف التسجيل وحفظ فيديو WebM
                </>
              ) : (
                <>
                  <Video className="w-4 h-4" />
                  تسجيل فيديو سينمائي مع الصوت (WebM)
                </>
              )}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleScreenshot}
                className="h-10 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <ImageIcon className="w-4 h-4 text-amber-400" />
                لقطة PNG
              </button>
              <a
                href={`/api/projects/${project.id}/export`}
                className="h-10 rounded-xl bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-400/35 text-cyan-200 text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <FileJson className="w-4 h-4" />
                حزمة .ufuq.json
              </a>
            </div>
          </div>

          <div className="rounded-xl bg-white/4 border border-white/10 p-3 space-y-1">
            <div className="text-[11px] font-bold text-cyan-300 flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5" />
              ربط تطبيق Android المستقبلي
            </div>
            <p className="text-[10px] text-slate-400 leading-relaxed">
              هذا المشروع متاح عبر واجهة REST مفتوحة وصيغة{" "}
              <span className="font-mono text-slate-200" dir="ltr">schemaVersion: 1.0.0</span>{" "}
              لاستيراده وتشغيله في تطبيق Android المرافق.
            </p>
            <div className="mt-1 px-2 py-1 rounded bg-black/50 text-[10px] font-mono text-emerald-300 truncate" dir="ltr">
              GET /api/projects/{project.id}/export
            </div>
          </div>

          {renders.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
                <Film className="w-3.5 h-3.5 text-amber-400" />
                سجل الإخراج ({renders.length})
              </div>
              <div className="space-y-1 max-h-56 overflow-y-auto">
                {renders.map((r) => {
                  const playable = Boolean(r.fileUrl && r.artifactReady);
                  const lost = Boolean(r.objectKey) && !playable;
                  return (
                    <div key={r.id} className="rounded-lg bg-white/4 text-[10px]">
                      <div className="flex items-center justify-between px-2.5 py-1.5">
                        <span className="text-slate-200 truncate">{r.title}</span>
                        <span className="flex items-center gap-1.5 shrink-0 mr-2">
                          <span className="font-mono text-slate-400" dir="ltr">
                            {r.format.toUpperCase()} · {formatSizeKb(r.fileSizeKb)}
                          </span>
                          {playable && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreview(
                                  preview?.id === r.id
                                    ? null
                                    : {
                                        id: r.id,
                                        url: r.fileUrl as string,
                                        kind: r.format,
                                      }
                                )
                              }
                              className="h-5 px-1.5 rounded bg-cyan-500/20 border border-cyan-400/35 text-cyan-200"
                            >
                              {preview?.id === r.id ? "إخفاء" : "عرض"}
                            </button>
                          )}
                          {playable && (
                            <a
                              href={r.fileUrl as string}
                              download={`${r.id}.${r.format}`}
                              className="h-5 px-1.5 rounded bg-white/5 border border-white/10 text-slate-300 inline-flex items-center"
                            >
                              <Download className="w-3 h-3" />
                            </a>
                          )}
                        </span>
                      </div>
                      {lost && (
                        <div className="px-2.5 pb-1.5 text-[10px] text-amber-300/80">
                          السجل محفوظ لكن الملف لم يعد على هذه النسخة من الخادم
                          {r.fileSizeKb === 0 ? " (لم يُرفع قط)" : ""}.
                        </div>
                      )}
                      {!r.objectKey && !lost && (
                        <div className="px-2.5 pb-1.5 text-[10px] text-slate-500">
                          سجل قديم بلا ملف مرافق.
                        </div>
                      )}
                      {preview?.id === r.id && (
                        <div className="px-2.5 pb-2">
                          {r.format === "webm" ? (
                            <video
                              src={preview.url}
                              controls
                              className="w-full rounded-lg border border-white/10 bg-black"
                            />
                          ) : r.format === "png" ? (
                            <img
                              src={preview.url}
                              alt={r.title}
                              className="w-full rounded-lg border border-white/10"
                            />
                          ) : (
                            <iframe
                              title={r.title}
                              src={preview.url}
                              className="w-full h-28 rounded-lg border border-white/10 bg-black/60"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
