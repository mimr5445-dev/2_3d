"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Play,
  Globe2,
  Search,
  Copy,
  Download,
  Trash2,
  Film,
  Box,
  MapPin,
  Cpu,
  Clock,
  Camera,
  Layers,
  X,
  Smartphone,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import { UfuqLogo } from "./UfuqLogo";
import { BIOME_LABELS, CATEGORY_LABELS, formatSizeKb } from "@/lib/format";
import type {
  AssetRecord,
  BiomeType,
  ProjectSummary,
} from "@/engine/types";

interface Props {
  initialProjects: ProjectSummary[];
  initialAssets: AssetRecord[];
  regionCount: number;
}

const BIOME_FILTERS: Array<{ key: "all" | BiomeType; label: string }> = [
  { key: "all", label: "الكل" },
  { key: "desert", label: "صحراوي" },
  { key: "coastal", label: "ساحلي" },
  { key: "alpine", label: "جبلي" },
  { key: "urban", label: "حضري" },
];

export function ProjectHubClient({
  initialProjects,
  initialAssets,
  regionCount,
}: Props) {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectSummary[]>(initialProjects);
  const [search, setSearch] = useState("");
  const [biomeFilter, setBiomeFilter] = useState<"all" | BiomeType>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // New project form
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [biome, setBiome] = useState<BiomeType>("desert");
  const [locationName, setLocationName] = useState("وادي نيوم");
  const [durationSec, setDurationSec] = useState(20);

  const featured = useMemo(
    () => projects.find((p) => p.isFeatured) ?? projects[0] ?? null,
    [projects]
  );

  const filtered = useMemo(() => {
    return projects.filter((p) => {
      if (biomeFilter !== "all" && p.biome !== biomeFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          p.title.toLowerCase().includes(q) ||
          p.locationName.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [projects, biomeFilter, search]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          biome,
          locationName: locationName.trim() || "وادي نيوم",
          durationSec,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "فشل إنشاء المشروع");
      setProjects((prev) => [data.project, ...prev]);
      setShowCreate(false);
      setTitle("");
      setDescription("");
      router.push(`/studio/${data.project.id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setCreating(false);
    }
  }

  async function handleDuplicate(id: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/projects/${id}/duplicate`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.project) {
        setProjects((prev) => [data.project, ...prev]);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await fetch(`/api/projects/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setProjects((prev) => prev.filter((p) => p.id !== deleteTarget.id));
        setDeleteTarget(null);
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="min-h-dvh bg-[#07090d] studio-grid-bg text-slate-100 pb-[calc(2rem+var(--safe-bottom))]">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-40 studio-glass-strong border-b border-white/10 pt-[var(--safe-top)]">
        <div className="mx-auto max-w-6xl px-3.5 sm:px-6 h-14 flex items-center justify-between gap-2">
          <UfuqLogo size={32} compact />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-xs sm:text-sm font-medium text-white transition whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-amber-400" />
              <span>مشروع جديد</span>
            </button>
            {featured && (
              <Link
                href={`/studio/${featured.id}`}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-bold transition shadow-lg shadow-amber-500/20 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>الاستوديو</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3.5 sm:px-6 pt-4 sm:pt-6 space-y-6">
        {/* Featured Live Scene Hero */}
        {featured && (
          <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0d1117] shadow-2xl">
            <div className="relative aspect-[4/3] sm:aspect-[21/9] w-full">
              <img
                src={featured.thumbnailUrl}
                alt={featured.title}
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#07090d] via-[#07090d]/55 to-black/15" />
              <div className="absolute inset-0 bg-gradient-to-l from-[#07090d]/80 via-transparent to-transparent" />

              {/* Top pill */}
              <div className="absolute top-3 right-3 sm:top-5 sm:right-5 flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-amber-400/35 text-[11px] font-semibold text-amber-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                  التجربة التفاعلية الرئيسية
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-[11px] text-cyan-300 font-mono" dir="ltr">
                  {featured.latitude.toFixed(1)}°N, {featured.longitude.toFixed(1)}°E
                </span>
              </div>

              {/* Bottom content */}
              <div className="absolute inset-x-0 bottom-0 p-4 sm:p-7 flex flex-col gap-3">
                <div className="max-w-2xl">
                  <h1 className="text-xl sm:text-3xl font-bold text-white tracking-tight leading-snug">
                    {featured.title}
                  </h1>
                  <p className="mt-1.5 text-xs sm:text-sm text-slate-200/85 line-clamp-2 leading-relaxed">
                    {featured.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <Link
                    href={`/studio/${featured.id}`}
                    className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 text-sm font-bold transition shadow-lg shadow-amber-500/25"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>فتح في الاستوديو ثلاثي الأبعاد</span>
                  </Link>
                  <Link
                    href={`/studio/${featured.id}?view=globe`}
                    className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-black/55 hover:bg-black/75 backdrop-blur-md border border-cyan-400/35 text-cyan-200 text-sm font-medium transition"
                  >
                    <Globe2 className="w-4 h-4 text-cyan-400" />
                    <span>الكرة الأرضية</span>
                  </Link>
                  <div className="hidden md:flex items-center gap-3 mr-auto text-xs text-slate-300 font-mono" dir="ltr">
                    <span className="inline-flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5 text-amber-400" />
                      {featured.entityCount ?? 0} GLB
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Camera className="w-3.5 h-3.5 text-cyan-400" />
                      {featured.cameraCount ?? 0} CAM
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-emerald-400" />
                      {featured.durationSec}s @ {featured.fps}fps
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Compact Engine Metrics Strip */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl studio-glass p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
              <Film className="w-4 h-4 text-amber-400" />
            </div>
            <div className="min-w-0">
              <div className="text-lg font-bold font-mono tabular-nums text-white leading-none">
                {projects.length}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 truncate">
                مشاريع محفوظة
              </div>
            </div>
          </div>
          <div className="rounded-xl studio-glass p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
              <Box className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="min-w-0">
              <div className="text-lg font-bold font-mono tabular-nums text-white leading-none">
                {initialAssets.length}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 truncate">
                أصل GLB حقيقي
              </div>
            </div>
          </div>
          <div className="rounded-xl studio-glass p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Globe2 className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="text-lg font-bold font-mono tabular-nums text-white leading-none">
                {regionCount}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 truncate">
                موقع جغرافي
              </div>
            </div>
          </div>
          <div className="rounded-xl studio-glass p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-violet-500/15 border border-violet-500/30 flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4 text-violet-300" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold font-mono text-emerald-300 leading-none flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                API v1.0
              </div>
              <div className="text-[11px] text-slate-400 mt-1 truncate">
                جاهز لـ Android
              </div>
            </div>
          </div>
        </section>

        {/* Projects Section */}
        <section className="space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400" />
              <span>مشاريع الإنتاج السينمائي</span>
            </h2>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث عن مشروع أو موقع..."
                className="w-full h-10 pr-9 pl-3 rounded-xl bg-[#0d1117] border border-white/10 focus:border-amber-400/60 focus:outline-none text-sm text-white placeholder:text-slate-500"
              />
            </div>
          </div>

          {/* Biome Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {BIOME_FILTERS.map((f) => {
              const active = biomeFilter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setBiomeFilter(f.key)}
                  className={`h-8 px-3.5 rounded-full text-xs font-medium transition whitespace-nowrap shrink-0 border ${
                    active
                      ? "bg-amber-500 text-slate-950 border-amber-400 font-bold"
                      : "bg-white/5 text-slate-300 border-white/10 hover:bg-white/10"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Project Cards */}
          {filtered.length === 0 ? (
            <div className="rounded-2xl studio-glass p-8 text-center">
              <p className="text-sm text-slate-400">لا توجد مشاريع مطابقة للبحث.</p>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="mt-3 inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold"
              >
                <Plus className="w-4 h-4" />
                إنشاء أول مشروع
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filtered.map((p) => (
                <article
                  key={p.id}
                  className="group rounded-2xl overflow-hidden bg-[#0d1117] border border-white/10 hover:border-amber-400/40 transition flex flex-col"
                >
                  <Link
                    href={`/studio/${p.id}`}
                    className="relative aspect-[16/10] w-full overflow-hidden block"
                  >
                    <img
                      src={p.thumbnailUrl}
                      alt={p.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0d1117] via-transparent to-black/20" />
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/65 backdrop-blur text-[10px] font-medium text-slate-200 border border-white/10">
                      {BIOME_LABELS[p.biome]}
                    </span>
                    <span
                      className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/65 backdrop-blur text-[10px] font-mono text-amber-300 border border-white/10"
                      dir="ltr"
                    >
                      {p.durationSec}s · {p.fps}fps
                    </span>
                  </Link>
                  <div className="p-3.5 flex-1 flex flex-col gap-2.5">
                    <div>
                      <Link
                        href={`/studio/${p.id}`}
                        className="text-sm font-bold text-white hover:text-amber-300 transition line-clamp-1"
                      >
                        {p.title}
                      </Link>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 text-cyan-400 shrink-0" />
                          {p.locationName}
                        </span>
                        <span>•</span>
                        <span className="font-mono tabular-nums">
                          {p.entityCount ?? 0} عناصر
                        </span>
                        <span>•</span>
                        <span className="font-mono tabular-nums">
                          {p.cameraCount ?? 0} كاميرات
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                      {p.description || "مشهد ثلاثي الأبعاد جاهز للتحرير والإخراج السينمائي."}
                    </p>
                    <div className="mt-auto pt-2 border-t border-white/8 flex items-center gap-1.5">
                      <Link
                        href={`/studio/${p.id}`}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 rounded-lg bg-amber-500/15 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-500/30 text-xs font-bold transition"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>فتح</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(p.id)}
                        disabled={busyId === p.id}
                        title="نسخ المشروع"
                        className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/12 border border-white/10 flex items-center justify-center text-slate-300 transition disabled:opacity-40"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <a
                        href={`/api/projects/${p.id}/export`}
                        title="تصدير حزمة .ufuq.json"
                        className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/12 border border-white/10 flex items-center justify-center text-cyan-300 transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(p)}
                        title="حذف المشروع"
                        className="w-9 h-9 rounded-lg bg-white/5 hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/40 flex items-center justify-center text-slate-400 hover:text-rose-300 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Real 3D Asset Vault Preview */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              <span>خزينة الأصول ثلاثية الأبعاد الحقيقية (GLB / PBR)</span>
            </h2>
            <span className="text-[11px] font-mono text-slate-400">
              Draco + Rig + Morphs
            </span>
          </div>
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
            {initialAssets.map((a) => (
              <div
                key={a.id}
                className="w-52 shrink-0 rounded-xl studio-glass p-3 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-[10px] font-medium text-cyan-300">
                    {CATEGORY_LABELS[a.category]}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400" dir="ltr">
                    {formatSizeKb(a.fileSizeKb)}
                  </span>
                </div>
                <div className="text-xs font-bold text-white line-clamp-1">
                  {a.nameAr}
                </div>
                <div className="flex flex-wrap gap-1 text-[10px] font-mono text-slate-400">
                  {a.metadata.boneCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-white/5">
                      {a.metadata.boneCount} عظمة
                    </span>
                  )}
                  {a.metadata.animations.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-white/5">
                      {a.metadata.animations.length} حركة
                    </span>
                  )}
                  {a.metadata.detectedJoints.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                      {a.metadata.detectedJoints.length} مفصل
                    </span>
                  )}
                  {a.metadata.morphTargets.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300">
                      {a.metadata.morphTargets.length} تعبير
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Architecture & Android Readiness Footer Card */}
        <section className="rounded-2xl studio-glass p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                معمارية مستقلة قابلة للتوسع وجاهزة لتطبيق Android
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                ناقل أحداث موحّد يربط الفيزياء (cannon-es) والتحريك الهيكلي والمفاصل الميكانيكية والمؤثرات والصوت المكاني ثلاثي الأبعاد، مع صيغة مشاريع محمولة{" "}
                <span className="font-mono text-cyan-300" dir="ltr">.ufuq.json</span> وواجهة REST كاملة.
              </p>
            </div>
          </div>
          <a
            href="/api/engine/manifest"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-white/6 hover:bg-white/12 border border-white/12 text-xs font-mono text-cyan-300 shrink-0 transition"
            dir="ltr"
          >
            GET /api/engine/manifest
          </a>
        </section>
      </main>

      {/* Create Project Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleCreate}
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-[#0d1117] border border-white/12 p-5 pb-[calc(1.25rem+var(--safe-bottom))] space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">إنشاء مشروع سينمائي جديد</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="w-8 h-8 rounded-lg bg-white/6 flex items-center justify-center text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">عنوان المشروع</label>
              <input
                type="text"
                required
                minLength={2}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: مطاردة جبال طويق"
                className="w-full h-10 px-3 rounded-xl bg-black/40 border border-white/12 focus:border-amber-400 focus:outline-none text-sm text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">البيئة الجغرافية</label>
              <div className="grid grid-cols-4 gap-2">
                {(["desert", "coastal", "alpine", "urban"] as BiomeType[]).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBiome(b)}
                    className={`h-9 rounded-lg text-xs font-medium border transition ${
                      biome === b
                        ? "bg-amber-500 text-slate-950 border-amber-400 font-bold"
                        : "bg-white/5 text-slate-300 border-white/10"
                    }`}
                  >
                    {BIOME_LABELS[b]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">اسم الموقع</label>
                <input
                  type="text"
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-black/40 border border-white/12 focus:border-amber-400 focus:outline-none text-sm text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">مدة المشهد (ث)</label>
                <input
                  type="number"
                  min={4}
                  max={180}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value) || 20)}
                  dir="ltr"
                  className="w-full h-10 px-3 rounded-xl bg-black/40 border border-white/12 focus:border-amber-400 focus:outline-none text-sm font-mono text-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">وصف مختصر</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="فكرة المشهد والأحداث الرئيسية..."
                className="w-full p-3 rounded-xl bg-black/40 border border-white/12 focus:border-amber-400 focus:outline-none text-sm text-white resize-none"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={creating}
                className="flex-1 h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold transition disabled:opacity-50"
              >
                {creating ? "جارٍ الإنشاء..." : "إنشاء وفتح الاستوديو"}
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="h-11 px-4 rounded-xl bg-white/6 text-slate-300 text-sm"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0d1117] border border-white/12 p-5 space-y-4">
            <h3 className="text-base font-bold text-white">حذف المشروع؟</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              سيتم حذف <span className="text-amber-300 font-semibold">{deleteTarget.title}</span> نهائيًا من قاعدة البيانات. لا يمكن التراجع عن هذا الإجراء.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDelete}
                disabled={busyId === deleteTarget.id}
                className="flex-1 h-10 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold"
              >
                {busyId === deleteTarget.id ? "جارٍ الحذف..." : "تأكيد الحذف"}
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex-1 h-10 rounded-xl bg-white/8 text-slate-200 text-sm"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
