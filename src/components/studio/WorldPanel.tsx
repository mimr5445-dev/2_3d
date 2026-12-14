"use client";

import { useState } from "react";
import {
  Sun,
  Flame,
  Volume2,
  Globe2,
  Sparkles,
  Wind,
  Atom,
  Trash2,
  Navigation,
  Plus,
  MapPin,
  VolumeX,
  Music,
} from "lucide-react";
import { useStudioStore } from "@/store/studioStore";
import { BIOME_LABELS, WEATHER_LABELS } from "@/lib/format";
import type { UfuqEngine } from "@/engine/UfuqEngine";
import { DEFAULT_ANIME_LOOK } from "@/engine/animeLook";
import { DEFAULT_POST_FX } from "@/engine/postFx";
import type {
  BiomeType,
  EnvironmentConfig,
  GeoRegionRecord,
  SceneRenderConfig,
  WeatherType,
} from "@/engine/types";

type SubTab = "light" | "vfx" | "audio" | "globe" | "anime";

const PETALS_DEFAULT: SceneRenderConfig["petals"] = {
  enabled: true,
  count: 620,
  area: 16,
  height: 9,
  colorA: "#ffc7dd",
  colorB: "#fff3f7",
};

const TIME_PRESETS: Array<{
  id: EnvironmentConfig["timePreset"];
  label: string;
  elev: number;
  az: number;
  sun: number;
  amb: number;
  fog: string;
  exp: number;
}> = [
  { id: "dawn", label: "فجر", elev: 10, az: 78, sun: 2.4, amb: 0.78, fog: "#b9c7d9", exp: 1.04 },
  { id: "noon", label: "ظهر", elev: 62, az: 160, sun: 3.4, amb: 0.9, fog: "#c9dce8", exp: 1.0 },
  { id: "golden", label: "ذهبي", elev: 16, az: 132, sun: 3.1, amb: 0.72, fog: "#d9a26b", exp: 1.08 },
  { id: "twilight", label: "شفق", elev: 6, az: 245, sun: 1.5, amb: 0.85, fog: "#283655", exp: 1.15 },
  { id: "night", label: "ليل", elev: 2, az: 290, sun: 0.45, amb: 0.55, fog: "#0b1324", exp: 1.2 },
];

export function WorldPanel({ engine }: { engine: UfuqEngine | null }) {
  const {
    scene,
    regions,
    selectedRegionId,
    viewMode,
    mutateScene,
    setViewMode,
    setSelectedRegionId,
    addRegion,
    removeRegion,
    showToast,
  } = useStudioStore();
  const [sub, setSub] = useState<SubTab>("light");

  // New custom region form
  const [newNameAr, setNewNameAr] = useState("");
  const [newLat, setNewLat] = useState("24.47");
  const [newLon, setNewLon] = useState("39.61");
  const [newBiome, setNewBiome] = useState<BiomeType>("desert");
  const [adding, setAdding] = useState(false);

  if (!scene) return null;
  const env = scene.environment;
  const audio = scene.audio;

  function updateEnv(fn: (e: EnvironmentConfig) => void) {
    mutateScene((d) => {
      fn(d.environment);
      engine?.applyEnvironment(d.environment);
    });
  }

  function handleLandOnRegion(r: GeoRegionRecord) {
    mutateScene((d) => {
      d.geo = {
        locationName: r.nameAr,
        latitude: r.latitude,
        longitude: r.longitude,
        elevationM: r.elevationM,
      };
      d.environment.biome = r.biome;
      if (r.biome === "alpine") {
        d.environment.weather = "snow";
        d.environment.weatherIntensity = 0.4;
        d.environment.fogColor = "#bfd7ea";
      } else if (r.biome === "coastal") {
        d.environment.weather = "clear";
        d.environment.fogColor = "#9dc4dc";
      } else if (r.biome === "urban") {
        d.environment.weather = "rain";
        d.environment.weatherIntensity = 0.35;
        d.environment.fogColor = "#283655";
      } else {
        d.environment.weather = "dust_storm";
        d.environment.weatherIntensity = 0.28;
        d.environment.fogColor = "#d9a26b";
      }
      engine?.applyEnvironment(d.environment);
    });
    setViewMode("scene");
    engine?.setViewMode("scene");
    showToast(`تم الهبوط في "${r.nameAr}" (${BIOME_LABELS[r.biome]})`, "success");
  }

  async function handleAddRegion(e: React.FormEvent) {
    e.preventDefault();
    if (!newNameAr.trim()) return;
    setAdding(true);
    try {
      const res = await fetch("/api/geo-regions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newNameAr.trim(),
          nameAr: newNameAr.trim(),
          country: "مخصص",
          latitude: Number(newLat) || 24.5,
          longitude: Number(newLon) || 39.6,
          biome: newBiome,
          color: "#22d3ee",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "فشل إضافة الموقع");
      addRegion(data.region);
      engine?.setGlobeRegions([...regions, data.region], data.region.id);
      setNewNameAr("");
      showToast(`تمت إضافة "${data.region.nameAr}" على الكرة الأرضية`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "خطأ", "error");
    } finally {
      setAdding(false);
    }
  }

  async function handleDeleteRegion(id: string) {
    const res = await fetch(`/api/geo-regions/${id}`, { method: "DELETE" });
    if (res.ok) {
      const next = regions.filter((r) => r.id !== id);
      removeRegion(id);
      engine?.setGlobeRegions(next, null);
      showToast("تم حذف الموقع المخصص", "info");
    }
  }

  const tabs: Array<{ id: SubTab; label: string; icon: typeof Sun }> = [
    { id: "light", label: "إضاءة", icon: Sun },
    { id: "anime", label: "أنمي", icon: Sparkles },
    { id: "vfx", label: "مؤثرات", icon: Flame },
    { id: "audio", label: "صوت 3D", icon: Volume2 },
    { id: "globe", label: "الأرض", icon: Globe2 },
  ];

  /** Style edits go to the doc *and* live to the engine, which diffs its own signature. */
  function updateRender(fn: (r: SceneRenderConfig) => void) {
    mutateScene((d) => {
      if (!d.render) {
        d.render = engine?.getRenderConfig() ?? {
          mode: "anime",
          anime: structuredClone(DEFAULT_ANIME_LOOK),
          postFx: structuredClone(DEFAULT_POST_FX),
          petals: { ...PETALS_DEFAULT },
          toneMapping: "neutral",
          exposure: 1.05,
        };
      }
      fn(d.render);
      engine?.setRenderConfig(structuredClone(d.render));
    });
  }

  const rnd = scene.render;
  const anime = rnd?.anime ?? DEFAULT_ANIME_LOOK;
  // Read through these defaults so a scene with no render block yet still shows the values
  // the engine will actually use, rather than sliders pinned at zero.
  const post = rnd?.postFx ?? DEFAULT_POST_FX;
  const petalsCfg = rnd?.petals ?? PETALS_DEFAULT;
  const isAnime = (rnd?.mode ?? "pbr") === "anime";

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-5 gap-1.5">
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

      {/* LIGHTING & BIOME */}
      {sub === "light" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">الوقت الجوي</div>
            <div className="grid grid-cols-5 gap-1">
              {TIME_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    updateEnv((e) => {
                      e.timePreset = p.id;
                      e.sunElevation = p.elev;
                      e.sunAzimuth = p.az;
                      e.sunIntensity = p.sun;
                      e.ambientIntensity = p.amb;
                      e.fogColor = p.fog;
                      e.exposure = p.exp;
                    })
                  }
                  className={`h-8 rounded-lg text-[11px] border ${
                    env.timePreset === p.id
                      ? "bg-amber-500 text-slate-950 border-amber-400 font-bold"
                      : "bg-white/5 text-slate-300 border-white/10"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">التضاريس والبيئة</div>
            <div className="grid grid-cols-4 gap-1.5">
              {(["desert", "coastal", "alpine", "urban"] as BiomeType[]).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => updateEnv((e) => { e.biome = b; })}
                  className={`h-8 rounded-lg text-[11px] border ${
                    env.biome === b
                      ? "bg-cyan-400 text-slate-950 border-cyan-300 font-bold"
                      : "bg-white/5 text-slate-300 border-white/10"
                  }`}
                >
                  {BIOME_LABELS[b]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">ارتفاع الشمس</span>
              <span className="font-mono text-amber-300" dir="ltr">
                {env.sunElevation}°
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={85}
              value={env.sunElevation}
              onChange={(e) =>
                updateEnv((d) => {
                  d.sunElevation = Number(e.target.value);
                })
              }
              className="studio-slider"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">اتجاه الشمس (السمت)</span>
              <span className="font-mono text-amber-300" dir="ltr">
                {env.sunAzimuth}°
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={360}
              value={env.sunAzimuth}
              onChange={(e) =>
                updateEnv((d) => {
                  d.sunAzimuth = Number(e.target.value);
                })
              }
              className="studio-slider"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">كثافة الضباب الجوي</span>
              <span className="font-mono text-cyan-300" dir="ltr">
                {(env.fogDensity * 1000).toFixed(1)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.025}
              step={0.0005}
              value={env.fogDensity}
              onChange={(e) =>
                updateEnv((d) => {
                  d.fogDensity = Number(e.target.value);
                })
              }
              className="studio-slider cyan"
            />
          </div>

          <label className="flex items-center justify-between p-2 rounded-lg bg-white/4 border border-white/8 text-xs">
            <span>إظهار شبكة الإحداثيات</span>
            <input
              type="checkbox"
              checked={env.showGrid}
              onChange={(e) => updateEnv((d) => { d.showGrid = e.target.checked; })}
              className="accent-amber-500"
            />
          </label>
        </div>
      )}

      {/* VFX & WEATHER */}
      {sub === "vfx" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">حالة الطقس</div>
            <div className="grid grid-cols-4 gap-1.5">
              {(["clear", "dust_storm", "rain", "snow"] as WeatherType[]).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() =>
                    updateEnv((d) => {
                      d.weather = w;
                      if (w !== "clear" && d.weatherIntensity < 0.2) {
                        d.weatherIntensity = 0.5;
                      }
                    })
                  }
                  className={`h-8 rounded-lg text-[10px] border ${
                    env.weather === w
                      ? "bg-cyan-400 text-slate-950 border-cyan-300 font-bold"
                      : "bg-white/5 text-slate-300 border-white/10"
                  }`}
                >
                  {WEATHER_LABELS[w]}
                </button>
              ))}
            </div>
            {env.weather !== "clear" && (
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={env.weatherIntensity}
                onChange={(e) =>
                  updateEnv((d) => {
                    d.weatherIntensity = Number(e.target.value);
                  })
                }
                className="studio-slider cyan"
              />
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">
              إطلاق مؤثرات فورية (متزامنة مع الفيزياء والصوت)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  engine?.audio.unlock();
                  engine?.bus.emit({
                    type: "vfx:explosion",
                    time: 0,
                    position: [(Math.random() - 0.5) * 6, 0.4, -3 - Math.random() * 4],
                    intensity: 1.35,
                  });
                }}
                className="h-10 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Flame className="w-4 h-4" />
                انفجار سينمائي
              </button>
              <button
                type="button"
                onClick={() =>
                  engine?.bus.emit({
                    type: "vfx:sparks",
                    time: 0,
                    position: [0, 1.2, 0],
                    intensity: 1.3,
                  })
                }
                className="h-10 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" />
                زخة شرر
              </button>
              <button
                type="button"
                onClick={() =>
                  engine?.bus.emit({
                    type: "vfx:dust",
                    time: 0,
                    position: [0, 0.2, 1],
                    intensity: 1.4,
                  })
                }
                className="h-10 rounded-xl bg-white/8 hover:bg-white/14 border border-white/15 text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Wind className="w-4 h-4" />
                موجة غبار
              </button>
              <button
                type="button"
                onClick={() => {
                  engine?.audio.unlock();
                  engine?.physics.spawnDebrisCluster([0, 6, -1], 7);
                  showToast("تم إسقاط 7 أجسام صلبة ديناميكية", "info");
                }}
                className="h-10 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Atom className="w-4 h-4" />
                إسقاط فيزياء
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                engine?.physics.clearDebris();
                showToast("تم مسح الحطام الفيزيائي", "info");
              }}
              className="w-full h-8 rounded-lg bg-white/4 hover:bg-white/8 border border-white/10 text-[11px] text-slate-300 inline-flex items-center justify-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              مسح الأجسام المتساقطة
            </button>
          </div>
        </div>
      )}

      {/* 3D SPATIAL AUDIO */}
      {sub === "audio" && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                engine?.audio.unlock();
                mutateScene((d) => {
                  d.audio.muted = !d.audio.muted;
                  engine?.audio.applyConfig(d.audio);
                });
              }}
              className={`flex-1 h-9 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                audio.muted
                  ? "bg-rose-500/20 border-rose-500/40 text-rose-200"
                  : "bg-emerald-500/20 border-emerald-500/40 text-emerald-200"
              }`}
            >
              {audio.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              {audio.muted ? "الصوت مكتوم" : "الصوت المكاني مفعّل"}
            </button>
            <button
              type="button"
              onClick={() => {
                engine?.audio.unlock();
                mutateScene((d) => {
                  d.audio.musicEnabled = !d.audio.musicEnabled;
                  engine?.audio.applyConfig(d.audio);
                });
              }}
              className={`flex-1 h-9 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                audio.musicEnabled
                  ? "bg-amber-500/20 border-amber-400/40 text-amber-200"
                  : "bg-white/5 border-white/10 text-slate-300"
              }`}
            >
              <Music className="w-4 h-4" />
              {audio.musicEnabled ? "موسيقى: قيد التشغيل" : "موسيقى سينمائية"}
            </button>
          </div>

          {(
            [
              { key: "masterVolume", label: "المستوى العام" },
              { key: "ambientVolume", label: "البيئة والرياح / المطر" },
              { key: "sfxVolume", label: "المؤثرات والمحركات (HRTF 3D)" },
              { key: "musicVolume", label: "الموسيقى التصويرية" },
            ] as const
          ).map((s) => (
            <div key={s.key} className="space-y-0.5">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-300">{s.label}</span>
                <span className="font-mono text-cyan-300" dir="ltr">
                  {Math.round(audio[s.key] * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={audio[s.key]}
                onChange={(e) => {
                  engine?.audio.unlock();
                  mutateScene((d) => {
                    d.audio[s.key] = Number(e.target.value);
                    engine?.audio.applyConfig(d.audio);
                  });
                }}
                className="studio-slider cyan"
              />
            </div>
          ))}
        </div>
      )}

      {/* 3D GEOGRAPHIC GLOBE */}
      {sub === "globe" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-400/30">
            <div className="min-w-0">
              <div className="text-xs font-bold text-white flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                {scene.geo.locationName}
              </div>
              <div className="text-[10px] font-mono text-cyan-300" dir="ltr">
                {scene.geo.latitude.toFixed(2)}° , {scene.geo.longitude.toFixed(2)}°
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = viewMode === "globe" ? "scene" : "globe";
                setViewMode(next);
                engine?.setViewMode(next, regions, {
                  lat: scene.geo.latitude,
                  lon: scene.geo.longitude,
                });
              }}
              className="h-8 px-3 rounded-lg bg-cyan-400 text-slate-950 text-[11px] font-bold shrink-0"
            >
              {viewMode === "globe" ? "العودة للمشهد" : "عرض الكوكب"}
            </button>
          </div>

          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {regions.map((r) => {
              const sel = r.id === selectedRegionId;
              return (
                <div
                  key={r.id}
                  className={`flex items-center justify-between gap-2 p-2 rounded-xl border ${
                    sel
                      ? "bg-cyan-500/15 border-cyan-400/50"
                      : "bg-white/4 border-white/8"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRegionId(r.id);
                      if (viewMode !== "globe") {
                        setViewMode("globe");
                        engine?.setViewMode("globe", regions, {
                          lat: r.latitude,
                          lon: r.longitude,
                        });
                      } else {
                        engine?.flyToGlobeLatLon(r.latitude, r.longitude);
                      }
                      engine?.setGlobeRegions(regions, r.id);
                    }}
                    className="flex items-center gap-2 min-w-0 text-right flex-1"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: r.color }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {r.nameAr}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {r.country} · {BIOME_LABELS[r.biome]}
                      </div>
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleLandOnRegion(r)}
                      className="inline-flex items-center gap-1 h-7 px-2 rounded-md bg-amber-500/20 text-amber-300 text-[10px] font-bold"
                    >
                      <Navigation className="w-3 h-3" />
                      هبوط
                    </button>
                    {r.isCustom && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRegion(r.id)}
                        className="w-7 h-7 rounded-md hover:bg-rose-500/20 flex items-center justify-center text-slate-400 hover:text-rose-300"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add Custom Geographic Marker */}
          <form
            onSubmit={handleAddRegion}
            className="rounded-xl bg-white/4 border border-white/10 p-2.5 space-y-2"
          >
            <div className="text-[11px] font-bold text-slate-200 flex items-center gap-1">
              <Plus className="w-3.5 h-3.5 text-cyan-400" />
              إضافة موقع جغرافي مخصص
            </div>
            <input
              type="text"
              value={newNameAr}
              onChange={(e) => setNewNameAr(e.target.value)}
              placeholder="اسم الموقع (مثال: المدينة المنورة)"
              className="w-full h-8 px-2.5 rounded-lg bg-black/45 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-400"
            />
            <div className="grid grid-cols-3 gap-1.5">
              <input
                type="number"
                step="0.01"
                value={newLat}
                onChange={(e) => setNewLat(e.target.value)}
                placeholder="Lat"
                dir="ltr"
                className="h-8 px-2 rounded-lg bg-black/45 border border-white/10 text-[11px] font-mono text-white"
              />
              <input
                type="number"
                step="0.01"
                value={newLon}
                onChange={(e) => setNewLon(e.target.value)}
                placeholder="Lon"
                dir="ltr"
                className="h-8 px-2 rounded-lg bg-black/45 border border-white/10 text-[11px] font-mono text-white"
              />
              <select
                value={newBiome}
                onChange={(e) => setNewBiome(e.target.value as BiomeType)}
                className="h-8 px-1.5 rounded-lg bg-black/60 border border-white/10 text-[11px] text-white"
              >
                <option value="desert">صحراوي</option>
                <option value="coastal">ساحلي</option>
                <option value="alpine">جبلي</option>
                <option value="urban">حضري</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={adding || !newNameAr.trim()}
              className="w-full h-8 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-cyan-200 text-xs font-bold disabled:opacity-40"
            >
              {adding ? "جارٍ الحفظ..." : "تثبيت على الكرة الأرضية"}
            </button>
          </form>
        </div>
      )}

      {/* ANIME LOOK */}
      {sub === "anime" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">نمط التظليل</div>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                ["pbr", "واقعي (PBR)"],
                ["anime", "أنمي (Cel)"],
              ] as const).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() =>
                    updateRender((r) => {
                      r.mode = m;
                      r.toneMapping = m === "anime" ? "neutral" : "aces";
                    })
                  }
                  className={`h-8 rounded-lg text-[11px] border transition ${
                    (rnd?.mode ?? "pbr") === m
                      ? "bg-fuchsia-500 text-slate-950 border-fuchsia-300 font-bold"
                      : "bg-white/5 text-slate-300 border-white/10"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-[10px] leading-relaxed text-slate-500">
              نمط الأنمي يستبدل الخامات بمنحدر سلّي، ويضيف حدودًا حبرية، ويُفعّل سلسلة
              التجميل (باقة/تدرّج/أشرطة). الأصول المستوردة بلا خامة تُلوَّن من الهيكل العظمي.
            </p>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">عدد درجات الظل (Cel bands)</span>
              <span className="font-mono text-fuchsia-300" dir="ltr">
                {anime.celBands}
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={4}
              step={1}
              value={anime.celBands}
              onChange={(e) =>
                updateRender((r) => {
                  r.anime.celBands = Number(e.target.value);
                })
              }
              className="studio-slider"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">سماكة الحدّ الحبري</span>
              <span className="font-mono text-fuchsia-300" dir="ltr">
                {(anime.outlineWidth * 1000).toFixed(1)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.014}
              step={0.0005}
              value={anime.outlineWidth}
              onChange={(e) =>
                updateRender((r) => {
                  r.anime.outlineWidth = Number(e.target.value);
                })
              }
              className="studio-slider"
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {([
              ["outline", "الحدود"],
              ["zonePaint", "تلوين الهيكل"],
              ["eyes", "عيون أنمي"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() =>
                  updateRender((r) => {
                    r.anime[key] = !r.anime[key];
                  })
                }
                className={`h-8 rounded-lg text-[11px] border transition ${
                  anime[key]
                    ? "bg-cyan-400 text-slate-950 border-cyan-300 font-bold"
                    : "bg-white/5 text-slate-300 border-white/10"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">لوحة الألوان</div>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                ["hair", "الشعر"],
                ["skin", "البشرة"],
                ["garment", "الثوب"],
                ["gear", "القفازات"],
                ["accent", "لمسة"],
                ["line", "الخط"],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex flex-col items-center gap-1">
                  <input
                    type="color"
                    value={anime.palette[key]}
                    onChange={(e) =>
                      updateRender((r) => {
                        r.anime.palette[key] = e.target.value;
                      })
                    }
                    className="w-full h-8 rounded-lg bg-black/40 border border-white/10"
                  />
                  <span className="text-[10px] text-slate-400">{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-white/8">
            <div className="text-[11px] font-semibold text-slate-300">سلسلة التجميل</div>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                ["enabled", "مفعّلة"],
                ["bloom", "توهّج"],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    updateRender((r) => {
                      r.postFx[key] = !(r.postFx[key] ?? true);
                    })
                  }
                  className={`h-8 rounded-lg text-[11px] border transition ${
                    post[key] ?? true
                      ? "bg-fuchsia-500 text-slate-950 border-fuchsia-300 font-bold"
                      : "bg-white/5 text-slate-300 border-white/10"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {([
              ["letterbox", "الأشرطة السينمائية", 0, 0.3, 0.005, 3, (v: number) => (v * 100).toFixed(0)],
              ["vignette", "تظليل الأطراف", 0, 1, 0.02, 2, (v: number) => v.toFixed(2)],
              ["saturation", "تشبّع اللون", 0.6, 1.8, 0.02, 2, (v: number) => `${v.toFixed(2)}×`],
              ["grain", "حبّ الفيلم", 0, 0.2, 0.005, 3, (v: number) => v.toFixed(3)],
            ] as const).map(([key, label, min, max, step, dp, fmt]) => (
              <div key={key} className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300">{label}</span>
                  <span className="font-mono text-fuchsia-300" dir="ltr">
                    {fmt(post[key])}
                  </span>
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={post[key]}
                  onChange={(e) =>
                    updateRender((r) => {
                      r.postFx[key] = Number(e.target.value);
                    })
                  }
                  className="studio-slider"
                />
              </div>
            ))}
          </div>

          <div className="space-y-1.5 pt-2 border-t border-white/8">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-300">بتلات متطايرة</span>
              <input
                type="checkbox"
                checked={petalsCfg.enabled}
                onChange={(e) =>
                  updateRender((r) => {
                    r.petals.enabled = e.target.checked;
                  })
                }
                className="accent-fuchsia-500"
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-300">عدد البتلات</span>
                <span className="font-mono text-fuchsia-300" dir="ltr">
                  {petalsCfg.count}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2000}
                step={20}
                value={petalsCfg.count}
                onChange={(e) =>
                  updateRender((r) => {
                    r.petals.count = Number(e.target.value);
                  })
                }
                className="studio-slider"
              />
            </div>
          </div>

          {isAnime && (
            <button
              type="button"
              onClick={() => {
                updateRender((r) => {
                  r.anime = structuredClone(DEFAULT_ANIME_LOOK);
                  r.postFx = structuredClone(DEFAULT_POST_FX);
                });
                showToast("أُعيدت إعدادات الأنمي إلى الأصل", "info");
              }}
              className="w-full h-8 rounded-lg bg-white/5 border border-white/10 text-slate-300 text-[11px]"
            >
              استعادة الافتراضي
            </button>
          )}
        </div>
      )}
    </div>
  );
}
