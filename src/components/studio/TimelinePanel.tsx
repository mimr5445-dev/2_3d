"use client";

import {
  Diamond,
  Camera,
  Flame,
  Sparkles,
  Wind,
  Trash2,
  Repeat,
  Plus,
} from "lucide-react";
import { useStudioStore } from "@/store/studioStore";
import { formatTimecode } from "@/lib/format";
import type { UfuqEngine } from "@/engine/UfuqEngine";
import type { TimelineEventType } from "@/engine/types";

export function TimelinePanel({ engine }: { engine: UfuqEngine | null }) {
  const {
    scene,
    currentTime,
    selectedEntityId,
    mutateScene,
    setCurrentTime,
    showToast,
  } = useStudioStore();

  if (!scene) return null;
  const tl = scene.timeline;
  const dur = Math.max(1, tl.durationSec);
  const pct = (t: number) => `${Math.max(0, Math.min(100, (t / dur) * 100))}%`;

  function seek(t: number) {
    setCurrentTime(t);
    engine?.seek(t);
  }

  function addEntityKeyframe() {
    if (!selectedEntityId) {
      showToast("اختر عنصرًا أولًا لإضافة إطار مفتاحي لحركته", "warn");
      return;
    }
    const ent = scene!.entities.find((e) => e.id === selectedEntityId);
    if (!ent) return;
    const t = Number(currentTime.toFixed(2));
    mutateScene((d) => {
      d.timeline.keyframes = d.timeline.keyframes.filter(
        (k) =>
          !(
            k.targetId === ent.id &&
            k.property === "position" &&
            Math.abs(k.time - t) < 0.1
          )
      );
      d.timeline.keyframes.push({
        id: `kf-${Date.now().toString(36)}`,
        time: t,
        targetType: "entity",
        targetId: ent.id,
        property: "position",
        value: [...ent.position],
        easing: "smooth",
      });
      engine?.syncTimelineDoc(d);
    });
    showToast(`إطار مفتاحي لـ "${ent.name}" عند ${t}s`, "success");
  }

  function addCameraCut() {
    const cam =
      scene!.cameras.find((c) => c.id === scene!.activeCameraId) ??
      scene!.cameras[0];
    if (!cam) return;
    const t = Number(currentTime.toFixed(1));
    mutateScene((d) => {
      d.timeline.cameraCuts.push({
        id: `cut-${Date.now().toString(36)}`,
        time: t,
        cameraId: cam.id,
        label: cam.name,
        transitionSec: 0.6,
      });
      d.timeline.cameraCuts.sort((a, b) => a.time - b.time);
      engine?.syncTimelineDoc(d);
    });
    showToast(`تمت إضافة قطع كاميرا (${cam.name}) عند ${t}s`, "success");
  }

  function addEvent(type: TimelineEventType, label: string) {
    const t = Number(currentTime.toFixed(1));
    const sel = scene!.entities.find((e) => e.id === selectedEntityId);
    const pos: [number, number, number] = sel
      ? [sel.position[0], sel.position[1] + 0.3, sel.position[2]]
      : [0, 0.4, -3.5];
    mutateScene((d) => {
      d.timeline.events.push({
        id: `ev-${Date.now().toString(36)}`,
        time: t,
        type,
        label,
        position: pos,
        payload: { intensity: 1.2 },
      });
      d.timeline.events.sort((a, b) => a.time - b.time);
      engine?.syncTimelineDoc(d);
    });
    showToast(`تم ربط حدث "${label}" عند ${t}s`, "success");
  }

  return (
    <div className="space-y-3">
      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span
            className="text-xs font-mono font-bold text-amber-300 tabular-nums px-2 py-1 rounded bg-black/50 border border-white/10"
            dir="ltr"
          >
            {formatTimecode(currentTime, tl.fps)} / {formatTimecode(dur, tl.fps)}
          </span>
          <button
            type="button"
            onClick={() =>
              mutateScene((d) => {
                d.timeline.loop = !d.timeline.loop;
                engine?.syncTimelineDoc(d);
              })
            }
            className={`w-8 h-8 rounded-lg border flex items-center justify-center ${
              tl.loop
                ? "bg-amber-500/20 border-amber-400/40 text-amber-300"
                : "bg-white/5 border-white/10 text-slate-400"
            }`}
            title="تكرار التشغيل"
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={addEntityKeyframe}
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-amber-500/20 border border-amber-400/35 text-amber-200 text-[11px] font-bold"
          >
            <Diamond className="w-3 h-3 fill-current" />
            مفتاح
          </button>
          <button
            type="button"
            onClick={addCameraCut}
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-cyan-200 text-[11px] font-bold"
          >
            <Camera className="w-3 h-3" />
            قطع
          </button>
        </div>
      </div>

      {/* Multi-Track Sequencer (LTR time axis) */}
      <div
        className="rounded-xl bg-black/55 border border-white/10 p-2.5 space-y-2 relative select-none"
        dir="ltr"
      >
        {/* Scrubber ruler */}
        <div className="relative h-7 flex items-center">
          <input
            type="range"
            min={0}
            max={dur}
            step={0.05}
            value={currentTime}
            onChange={(e) => seek(Number(e.target.value))}
            className="studio-slider relative z-10"
            aria-label="Timeline playhead"
          />
          <div className="absolute inset-x-0 bottom-0 flex justify-between text-[9px] font-mono text-slate-500 pointer-events-none">
            <span>0s</span>
            <span>{(dur * 0.25).toFixed(0)}s</span>
            <span>{(dur * 0.5).toFixed(0)}s</span>
            <span>{(dur * 0.75).toFixed(0)}s</span>
            <span>{dur.toFixed(0)}s</span>
          </div>
        </div>

        {/* Track 1: Camera Cuts */}
        <div className="space-y-1">
          <div className="text-[10px] font-mono text-cyan-300 flex justify-between">
            <span>CAMERAS ({tl.cameraCuts.length})</span>
            <span className="text-slate-500">مسار الكاميرات</span>
          </div>
          <div className="relative h-7 rounded-md bg-white/5 border border-white/8 overflow-hidden">
            {tl.cameraCuts.map((cut, i) => {
              const nextTime = tl.cameraCuts[i + 1]?.time ?? dur;
              const widthPct = Math.max(4, ((nextTime - cut.time) / dur) * 100);
              return (
                <button
                  key={cut.id}
                  type="button"
                  onClick={() => seek(cut.time)}
                  style={{ left: pct(cut.time), width: `${widthPct}%` }}
                  className="absolute top-0.5 bottom-0.5 rounded bg-cyan-500/25 hover:bg-cyan-500/40 border border-cyan-400/40 px-1.5 text-[9px] font-mono text-cyan-100 truncate text-left"
                >
                  {cut.label}
                </button>
              );
            })}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-amber-400 pointer-events-none z-20"
              style={{ left: pct(currentTime) }}
            />
          </div>
        </div>

        {/* Track 2: Motion Keyframes */}
        <div className="space-y-1">
          <div className="text-[10px] font-mono text-amber-300 flex justify-between">
            <span>MOTION ({tl.keyframes.length})</span>
            <span className="text-slate-500">مسار الحركة</span>
          </div>
          <div className="relative h-7 rounded-md bg-white/5 border border-white/8">
            {tl.keyframes.map((kf) => (
              <button
                key={kf.id}
                type="button"
                onClick={() => seek(kf.time)}
                title={`${kf.targetId} · ${kf.property} @ ${kf.time}s`}
                style={{ left: pct(kf.time) }}
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rotate-45 bg-amber-400 border border-slate-950 hover:scale-125 transition"
              />
            ))}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-amber-400 pointer-events-none z-20"
              style={{ left: pct(currentTime) }}
            />
          </div>
        </div>

        {/* Track 3: Unified Events (VFX / Anim / Audio / Shake) */}
        <div className="space-y-1">
          <div className="text-[10px] font-mono text-rose-300 flex justify-between">
            <span>EVENTS & VFX ({tl.events.length})</span>
            <span className="text-slate-500">مسار الأحداث المتزامنة</span>
          </div>
          <div className="relative h-7 rounded-md bg-white/5 border border-white/8">
            {tl.events.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => seek(ev.time)}
                title={`${ev.label} @ ${ev.time}s`}
                style={{ left: pct(ev.time) }}
                className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border border-slate-950 ${
                  ev.type === "vfx_explosion"
                    ? "bg-rose-500"
                    : ev.type === "anim_switch"
                      ? "bg-emerald-400"
                      : "bg-violet-400"
                }`}
              />
            ))}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-amber-400 pointer-events-none z-20"
              style={{ left: pct(currentTime) }}
            />
          </div>
        </div>
      </div>

      {/* Quick Add Synchronized Event */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
          <Plus className="w-3.5 h-3.5 text-rose-400" />
          إدراج حدث متزامن عند المؤشر الحالي
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => addEvent("vfx_explosion", "انفجار سينمائي")}
            className="h-8 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-200 text-[11px] font-bold inline-flex items-center justify-center gap-1"
          >
            <Flame className="w-3 h-3" />
            انفجار
          </button>
          <button
            type="button"
            onClick={() => addEvent("vfx_sparks", "شرر")}
            className="h-8 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[11px] font-bold inline-flex items-center justify-center gap-1"
          >
            <Sparkles className="w-3 h-3" />
            شرر
          </button>
          <button
            type="button"
            onClick={() => addEvent("vfx_dust", "موجة غبار")}
            className="h-8 rounded-lg bg-white/8 border border-white/15 text-slate-200 text-[11px] font-bold inline-flex items-center justify-center gap-1"
          >
            <Wind className="w-3 h-3" />
            غبار
          </button>
        </div>
      </div>

      {/* Compact Event List */}
      {tl.events.length > 0 && (
        <div className="space-y-1 max-h-36 overflow-y-auto">
          {tl.events.map((ev) => (
            <div
              key={ev.id}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/4 text-[11px]"
            >
              <button
                type="button"
                onClick={() => seek(ev.time)}
                className="flex items-center gap-2 min-w-0 text-right"
              >
                <span className="font-mono text-amber-300 tabular-nums" dir="ltr">
                  {ev.time.toFixed(1)}s
                </span>
                <span className="text-slate-200 truncate">{ev.label}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  mutateScene((d) => {
                    d.timeline.events = d.timeline.events.filter(
                      (x) => x.id !== ev.id
                    );
                    engine?.syncTimelineDoc(d);
                  })
                }
                className="text-slate-500 hover:text-rose-400"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
