"use client";

import { useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  Loader2,
  Pause,
  Play,
  Plus,
  Save,
  Sparkles,
  User,
} from "lucide-react";
import {
  CHARACTER_PRESETS,
  DEFAULT_CHARACTER,
  normalizeCharacterConfig,
  type CharacterArchetype,
  type CharacterConfig,
  type CharacterPose,
} from "@/engine/character";
import { exportCharacterGlb } from "@/engine/characterModel";
import type { AssetRecord } from "@/engine/types";
import { createEntityFromAsset } from "@/lib/assetScene";
import { useStudioStore } from "@/store/studioStore";
import type { UfuqEngine } from "@/engine/UfuqEngine";
import { CharacterPreview, type CharacterPreviewAnimation } from "./CharacterPreview";

const ARCHETYPE_LABELS: Record<CharacterArchetype, string> = {
  hero: "بطل",
  guardian: "حارس",
  explorer: "مستكشف",
};

const POSE_LABELS: Record<CharacterPose, string> = {
  idle: "وقوف",
  wave: "تلوِيح",
  action: "حركة",
};

function RangeField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-center justify-between text-[11px] text-slate-300">
        <span>{label}</span>
        <span className="font-mono text-amber-300" dir="ltr">
          {value.toFixed(2)}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="studio-slider w-full"
        aria-label={label}
      />
    </label>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 rounded-lg bg-white/4 px-2.5 py-2 text-[11px] text-slate-300">
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <span className="font-mono text-[9px] text-slate-400" dir="ltr">
          {value}
        </span>
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-7 w-8 cursor-pointer rounded border border-white/15 bg-transparent p-0"
          aria-label={label}
        />
      </span>
    </label>
  );
}

export function CharacterEditorPanel({ engine }: { engine: UfuqEngine | null }) {
  const {
    scene,
    addAsset,
    mutateScene,
    setSelectedEntityId,
    showToast,
  } = useStudioStore();
  const [config, setConfig] = useState<CharacterConfig>(() =>
    normalizeCharacterConfig(CHARACTER_PRESETS[0] ?? DEFAULT_CHARACTER)
  );
  const [animation, setAnimation] = useState<CharacterPreviewAnimation>("pose");
  const [playing, setPlaying] = useState(true);
  const [busy, setBusy] = useState<"download" | "save" | "add" | null>(null);
  const [savedAsset, setSavedAsset] = useState<AssetRecord | null>(null);
  const savedKeyRef = useRef("");

  function updateConfig(patch: Partial<CharacterConfig>) {
    setConfig((current) => normalizeCharacterConfig({ ...current, ...patch }));
  }

  function updateAccessory(key: keyof CharacterConfig["accessories"], value: boolean) {
    setConfig((current) =>
      normalizeCharacterConfig({
        ...current,
        accessories: { ...current.accessories, [key]: value },
      })
    );
  }

  function selectPreset(preset: CharacterConfig) {
    setConfig(normalizeCharacterConfig(preset));
    setAnimation("pose");
    setSavedAsset(null);
    savedKeyRef.current = "";
  }

  function fileName(): string {
    return `ufuq-${config.archetype}-character.glb`;
  }

  async function persistCharacter(): Promise<AssetRecord> {
    const key = JSON.stringify(config);
    if (savedAsset && savedKeyRef.current === key) return savedAsset;
    const bytes = await exportCharacterGlb(config);
    const form = new FormData();
    form.append(
      "file",
      new File([bytes], fileName(), { type: "model/gltf-binary" })
    );
    form.append("nameAr", config.name);
    form.append("category", config.archetype === "guardian" ? "robot" : "character");
    const response = await fetch("/api/assets/upload", { method: "POST", body: form });
    const data = (await response.json()) as { asset?: AssetRecord; error?: string };
    if (!response.ok || !data.asset) {
      throw new Error(data.error || "تعذّر حفظ الأصل المصدّر");
    }
    addAsset(data.asset);
    setSavedAsset(data.asset);
    savedKeyRef.current = key;
    showToast(`تم حفظ «${config.name}» في خزينة الأصول`, "success");
    return data.asset;
  }

  async function downloadGlb() {
    setBusy("download");
    try {
      const bytes = await exportCharacterGlb(config);
      const url = URL.createObjectURL(new Blob([bytes], { type: "model/gltf-binary" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName();
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("تم تنزيل ملف GLB مع الحركات والمفاصل", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "تعذّر تصدير النموذج", "error");
    } finally {
      setBusy(null);
    }
  }

  async function saveCharacter() {
    setBusy("save");
    try {
      await persistCharacter();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "تعذّر حفظ الشخصية", "error");
    } finally {
      setBusy(null);
    }
  }

  async function addToScene() {
    if (!scene) return;
    setBusy("add");
    try {
      const asset = await persistCharacter();
      const entity = createEntityFromAsset(asset, scene.entities.length);
      mutateScene((draft) => {
        draft.entities.push(entity);
      });
      void engine?.spawnEntity(entity);
      setSelectedEntityId(entity.id);
      engine?.selectEntity(entity.id);
      showToast(`أُضيفت «${config.name}» إلى المشهد`, "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "تعذّر إدراج الشخصية", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4" dir="rtl">
      <div className="rounded-xl border border-cyan-400/25 bg-gradient-to-l from-cyan-500/10 to-amber-500/5 p-3">
        <div className="flex items-start gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cyan-400/15 text-cyan-300">
            <User className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-xs font-bold text-white">محرر الشخصيات ثلاثية الأبعاد</h3>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-300">
              صمّم المظهر والأحجام والأطراف والإكسسوار، ثم صدّر نموذج GLB حقيقيًا قابلًا لإعادة الاستيراد.
            </p>
          </div>
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-[11px] font-bold text-slate-200">قوالب جاهزة</h4>
          <Sparkles className="h-3.5 w-3.5 text-amber-300" />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {CHARACTER_PRESETS.map((preset, index) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => selectPreset(preset)}
              className={`rounded-lg border p-2 text-right transition ${
                config.name === preset.name
                  ? "border-amber-400/70 bg-amber-400/10"
                  : "border-white/10 bg-white/4 hover:bg-white/8"
              }`}
            >
              <span className="mb-1.5 flex gap-1" dir="ltr">
                {[preset.primaryColor, preset.secondaryColor, preset.accentColor].map((color) => (
                  <span
                    key={color}
                    className="h-2.5 w-2.5 rounded-full border border-white/20"
                    style={{ backgroundColor: color }}
                  />
                ))}
              </span>
              <span className="block truncate text-[10px] font-bold text-slate-200">
                {preset.name}
              </span>
              <span className="mt-0.5 block text-[9px] text-slate-400">
                {ARCHETYPE_LABELS[preset.archetype]} · {index + 1}
              </span>
            </button>
          ))}
        </div>
      </div>

      <CharacterPreview config={config} animation={animation} playing={playing} />
      <div className="flex items-center gap-1.5">
        <div className="flex flex-1 gap-1 rounded-lg bg-black/25 p-1">
          {(["pose", "Idle", "Walk", "Wave"] as CharacterPreviewAnimation[]).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setAnimation(item)}
              className={`h-7 flex-1 rounded-md text-[10px] font-bold transition ${
                animation === item
                  ? "bg-cyan-400 text-slate-950"
                  : "text-slate-300 hover:bg-white/8"
              }`}
            >
              {item === "pose" ? "الوضعية" : item === "Idle" ? "وقوف" : item === "Walk" ? "مشي" : "تلوِيح"}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setPlaying((current) => !current)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-200"
          title={playing ? "إيقاف مؤقت" : "تشغيل الحركة"}
          aria-label={playing ? "إيقاف مؤقت" : "تشغيل الحركة"}
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
      </div>

      <section className="space-y-3 rounded-xl border border-white/10 bg-white/3 p-3">
        <div className="flex items-center justify-between">
          <h4 className="text-[11px] font-bold text-white">الهوية والمظهر</h4>
          <span className="text-[9px] text-slate-400">تُحدّث المعاينة فورًا</span>
        </div>
        <label className="block space-y-1.5">
          <span className="text-[11px] text-slate-300">اسم الشخصية</span>
          <input
            type="text"
            value={config.name}
            maxLength={80}
            onChange={(event) => updateConfig({ name: event.target.value })}
            className="h-9 w-full rounded-lg border border-white/10 bg-black/25 px-3 text-xs text-white outline-none focus:border-cyan-400/60"
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1.5 text-[11px] text-slate-300">
            <span>النمط</span>
            <select
              value={config.archetype}
              onChange={(event) => updateConfig({ archetype: event.target.value as CharacterArchetype })}
              className="h-9 w-full rounded-lg border border-white/10 bg-black/25 px-2 text-xs text-white"
            >
              {Object.entries(ARCHETYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5 text-[11px] text-slate-300">
            <span>الوضعية</span>
            <select
              value={config.pose}
              onChange={(event) => updateConfig({ pose: event.target.value as CharacterPose })}
              className="h-9 w-full rounded-lg border border-white/10 bg-black/25 px-2 text-xs text-white"
            >
              {Object.entries(POSE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <ColorField label="البشرة" value={config.skinTone} onChange={(skinTone) => updateConfig({ skinTone })} />
          <ColorField label="الزي الرئيسي" value={config.primaryColor} onChange={(primaryColor) => updateConfig({ primaryColor })} />
          <ColorField label="التفاصيل" value={config.secondaryColor} onChange={(secondaryColor) => updateConfig({ secondaryColor })} />
          <ColorField label="اللون المميز" value={config.accentColor} onChange={(accentColor) => updateConfig({ accentColor })} />
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-white/10 bg-white/3 p-3">
        <h4 className="text-[11px] font-bold text-white">الأحجام والأطراف</h4>
        <RangeField label="الارتفاع (م)" value={config.height} min={1.2} max={2.4} step={0.05} onChange={(height) => updateConfig({ height })} />
        <RangeField label="كتلة الجسم" value={config.build} min={0.7} max={1.5} step={0.05} onChange={(build) => updateConfig({ build })} />
        <RangeField label="حجم الرأس" value={config.headSize} min={0.75} max={1.35} step={0.05} onChange={(headSize) => updateConfig({ headSize })} />
        <RangeField label="طول الذراعين" value={config.armLength} min={0.75} max={1.3} step={0.05} onChange={(armLength) => updateConfig({ armLength })} />
        <RangeField label="طول الساقين" value={config.legLength} min={0.75} max={1.3} step={0.05} onChange={(legLength) => updateConfig({ legLength })} />
        <RangeField label="زاوية الذراعين (°)" value={config.armAngle} min={-60} max={60} step={5} onChange={(armAngle) => updateConfig({ armAngle })} />
        <RangeField label="تباعد الساقين (°)" value={config.legAngle} min={-45} max={45} step={5} onChange={(legAngle) => updateConfig({ legAngle })} />
      </section>

      <section className="space-y-2 rounded-xl border border-white/10 bg-white/3 p-3">
        <h4 className="text-[11px] font-bold text-white">الإكسسوار</h4>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["visor", "نظارة/درع وجه"],
              ["cape", "عباءة"],
              ["backpack", "حقيبة ظهر"],
              ["antenna", "هوائي"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 rounded-lg bg-black/20 px-2.5 py-2 text-[10px] text-slate-300">
              <input
                type="checkbox"
                checked={config.accessories[key]}
                onChange={(event) => updateAccessory(key, event.target.checked)}
                className="h-3.5 w-3.5 accent-cyan-400"
              />
              {label}
            </label>
          ))}
        </div>
      </section>

      {savedAsset && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-400/25 bg-emerald-400/5 p-2.5 text-[10px] text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate">محفوظ في الخزينة: {savedAsset.nameAr}</span>
          <span dir="ltr">{savedAsset.fileSizeKb} KB</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={downloadGlb}
          disabled={busy !== null}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-400/10 text-[11px] font-bold text-cyan-200 transition hover:bg-cyan-400/20 disabled:opacity-50"
        >
          {busy === "download" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          تنزيل GLB
        </button>
        <button
          type="button"
          onClick={saveCharacter}
          disabled={busy !== null}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 text-[11px] font-bold text-slate-200 transition hover:bg-white/10 disabled:opacity-50"
        >
          {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          حفظ في الخزينة
        </button>
      </div>
      <button
        type="button"
        onClick={addToScene}
        disabled={busy !== null || !scene}
        className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 text-[11px] font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
      >
        {busy === "add" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        حفظ وإضافة إلى المشهد
      </button>
      <p className="text-center text-[9px] leading-relaxed text-slate-500">
        الملف يتضمن عقدًا مسماة وحركات Idle وWalk وWave؛ يمكن استيراده مرة أخرى من تبويب الأصول.
      </p>
    </div>
  );
}
