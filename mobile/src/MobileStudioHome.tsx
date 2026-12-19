"use client";

import { useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Box,
  Bot,
  Building2,
  Camera,
  Car,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileJson,
  Film,
  Globe2,
  Image as ImageIcon,
  Layers,
  Loader2,
  MapPin,
  Plane,
  Play,
  Plus,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  User,
  Video,
  X,
} from "lucide-react";
import { UfuqLogo } from "@/components/UfuqLogo";
import { createEntityFromAsset } from "@/lib/assetScene";
import { BIOME_LABELS, CATEGORY_LABELS, formatSizeKb } from "@/lib/format";
import type {
  AssetCategory,
  AssetRecord,
  BiomeType,
  ProjectRecord,
  ProjectSummary,
  RenderJobRecord,
} from "@/engine/types";
import { projectSummary, type MobileState } from "./localStore";

type HomeSection = "projects" | "assets" | "exports";

interface Props {
  snapshot: MobileState;
}

const BIOME_FILTERS: Array<{ key: "all" | BiomeType; label: string }> = [
  { key: "all", label: "الكل" },
  { key: "desert", label: "صحراوي" },
  { key: "coastal", label: "ساحلي" },
  { key: "alpine", label: "جبلي" },
  { key: "urban", label: "حضري" },
];

const CATEGORIES: Array<"all" | AssetCategory> = [
  "all",
  "character",
  "vehicle",
  "aircraft",
  "robot",
  "prop",
  "environment",
];

const CAT_ICON: Record<AssetCategory, typeof Box> = {
  character: User,
  vehicle: Car,
  aircraft: Plane,
  robot: Bot,
  prop: Box,
  environment: Building2,
};

const SECTIONS: Array<{ id: HomeSection; label: string; icon: typeof Layers }> = [
  { id: "projects", label: "المشاريع", icon: Layers },
  { id: "assets", label: "الأصول", icon: Box },
  { id: "exports", label: "الإخراج", icon: Film },
];

function updatedLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "حديثًا";
  return new Intl.DateTimeFormat("ar", {
    day: "numeric",
    month: "short",
  }).format(date);
}

function responseError(data: { error?: string }, fallback: string): Error {
  return new Error(data.error || fallback);
}

/**
 * Android-only studio home. It deliberately uses the same REST-shaped local
 * adapter as StudioWorkspace, so projects, vault assets and render artifacts
 * have one source of truth instead of a separate mobile demo dataset.
 */
export function MobileStudioHome({ snapshot }: Props) {
  const router = useRouter();
  const [section, setSection] = useState<HomeSection>("projects");
  const [projects, setProjects] = useState<ProjectSummary[]>(() =>
    snapshot.projects.map(projectSummary)
  );
  const [assets, setAssets] = useState<AssetRecord[]>(snapshot.assets);
  const [renders, setRenders] = useState<RenderJobRecord[]>(snapshot.renders);
  const [search, setSearch] = useState("");
  const [biomeFilter, setBiomeFilter] = useState<"all" | BiomeType>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | AssetCategory>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [biome, setBiome] = useState<BiomeType>("desert");
  const [locationName, setLocationName] = useState("وادي نيوم");
  const [durationSec, setDurationSec] = useState(20);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [assetDeleteTarget, setAssetDeleteTarget] = useState<AssetRecord | null>(null);
  const [assetTarget, setAssetTarget] = useState<AssetRecord | null>(null);
  const [targetProjectId, setTargetProjectId] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [importingProject, setImportingProject] = useState(false);
  const [inserting, setInserting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const assetFileRef = useRef<HTMLInputElement | null>(null);
  const projectFileRef = useRef<HTMLInputElement | null>(null);

  const recentProject = useMemo(() => {
    return [...projects].sort((a, b) => {
      const aTime = Date.parse(a.updatedAt) || 0;
      const bTime = Date.parse(b.updatedAt) || 0;
      return bTime - aTime;
    })[0] ?? null;
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const query = search.trim().toLowerCase();
    return projects.filter((project) => {
      if (biomeFilter !== "all" && project.biome !== biomeFilter) return false;
      if (!query) return true;
      return `${project.title} ${project.locationName} ${project.description}`
        .toLowerCase()
        .includes(query);
    });
  }, [projects, biomeFilter, search]);

  const filteredAssets = useMemo(() => {
    const query = search.trim().toLowerCase();
    return assets.filter((asset) => {
      if (categoryFilter !== "all" && asset.category !== categoryFilter) return false;
      if (!query) return true;
      return `${asset.nameAr} ${asset.name} ${asset.category}`
        .toLowerCase()
        .includes(query);
    });
  }, [assets, categoryFilter, search]);

  const sortedRenders = useMemo(
    () =>
      [...renders].sort((a, b) => {
        return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
      }),
    [renders]
  );

  function changeSection(next: HomeSection) {
    setSection(next);
    setSearch("");
    setActionError(null);
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    setCreateError(null);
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
      const data = (await res.json()) as { error?: string; project?: ProjectRecord };
      if (!res.ok || !data.project) throw responseError(data, "فشل إنشاء المشروع");
      setProjects((previous) => [projectSummary(data.project!), ...previous]);
      setShowCreate(false);
      setTitle("");
      setDescription("");
      router.push(`/studio/${data.project.id}`);
    } catch (cause) {
      setCreateError(cause instanceof Error ? cause.message : "حدث خطأ غير متوقع");
    } finally {
      setCreating(false);
    }
  }

  async function handleDuplicate(id: string) {
    setBusyId(id);
    setActionError(null);
    try {
      const res = await fetch(`/api/projects/${id}/duplicate`, { method: "POST" });
      const data = (await res.json()) as { error?: string; project?: ProjectRecord };
      if (!res.ok || !data.project) throw responseError(data, "تعذّر نسخ المشروع");
      setProjects((previous) => [projectSummary(data.project!), ...previous]);
      setNotice("تم إنشاء نسخة مستقلة من المشروع");
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "تعذّر نسخ المشروع");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteProject() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    setActionError(null);
    try {
      const res = await fetch(`/api/projects/${deleteTarget.id}`, { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw responseError(data, "تعذّر حذف المشروع");
      setProjects((previous) => previous.filter((project) => project.id !== deleteTarget.id));
      setRenders((previous) => previous.filter((render) => render.projectId !== deleteTarget.id));
      setDeleteTarget(null);
      setNotice("تم حذف المشروع ومخرجاتها من الجهاز");
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "تعذّر حذف المشروع");
    } finally {
      setBusyId(null);
    }
  }

  async function handleAssetUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setActionError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/assets/upload", { method: "POST", body: form });
      const data = (await res.json()) as { error?: string; asset?: AssetRecord };
      if (!res.ok || !data.asset) throw responseError(data, "فشل استيراد النموذج");
      setAssets((previous) => [data.asset!, ...previous]);
      setSection("assets");
      setNotice(`تم استيراد «${data.asset.nameAr}» وتحليله بنجاح`);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "تعذّر استيراد النموذج");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  async function handleProjectImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportingProject(true);
    setActionError(null);
    try {
      if (file.size > 10 * 1024 * 1024) {
        throw new Error("حجم حزمة المشروع يجب ألا يتجاوز 10 ميجابايت");
      }
      let bundle: unknown;
      try {
        bundle = JSON.parse(await file.text()) as unknown;
      } catch {
        throw new Error("ملف الحزمة ليس JSON صالحًا");
      }
      const res = await fetch("/api/projects/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bundle }),
      });
      const data = (await res.json()) as { error?: string; project?: ProjectRecord };
      if (!res.ok || !data.project) throw responseError(data, "تعذّر استيراد المشروع");
      setProjects((previous) => [projectSummary(data.project!), ...previous]);
      router.push(`/studio/${data.project.id}`);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "تعذّر استيراد المشروع");
    } finally {
      setImportingProject(false);
      event.target.value = "";
    }
  }

  function openAssetTarget(asset: AssetRecord) {
    setAssetTarget(asset);
    setTargetProjectId(recentProject?.id ?? projects[0]?.id ?? "");
    setActionError(null);
  }

  async function handleAddAssetToProject(event: FormEvent) {
    event.preventDefault();
    if (!assetTarget) return;
    if (!targetProjectId) {
      setActionError("أنشئ مشروعًا أولًا قبل إدراج الأصل");
      return;
    }
    setInserting(true);
    setActionError(null);
    try {
      const projectRes = await fetch(`/api/projects/${targetProjectId}`);
      const projectData = (await projectRes.json()) as {
        error?: string;
        project?: ProjectRecord;
      };
      if (!projectRes.ok || !projectData.project?.sceneData) {
        throw responseError(projectData, "تعذّر فتح المشروع المستهدف");
      }
      const sceneData = structuredClone(projectData.project.sceneData);
      const entity = createEntityFromAsset(assetTarget, sceneData.entities.length);
      sceneData.entities.push(entity);
      const saveRes = await fetch(`/api/projects/${targetProjectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sceneData }),
      });
      const saveData = (await saveRes.json()) as {
        error?: string;
        project?: ProjectRecord;
      };
      if (!saveRes.ok || !saveData.project) throw responseError(saveData, "تعذّر حفظ الأصل في المشروع");
      setProjects((previous) =>
        previous.map((project) =>
          project.id === targetProjectId
            ? {
                ...project,
                entityCount: sceneData.entities.length,
                cameraCount: sceneData.cameras.length,
                updatedAt: saveData.project!.updatedAt,
              }
            : project
        )
      );
      setAssetTarget(null);
      setNotice(`أُضيف «${assetTarget.nameAr}» إلى المشروع`);
      router.push(`/studio/${targetProjectId}`);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "تعذّر إدراج الأصل");
    } finally {
      setInserting(false);
    }
  }

  async function handleDeleteAsset() {
    if (!assetDeleteTarget) return;
    setBusyId(assetDeleteTarget.id);
    setActionError(null);
    try {
      const res = await fetch(`/api/assets/${assetDeleteTarget.id}`, { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw responseError(data, "تعذّر حذف الأصل");
      setAssets((previous) => previous.filter((asset) => asset.id !== assetDeleteTarget.id));
      setAssetDeleteTarget(null);
      setNotice("تم حذف الأصل من خزانة الجوال");
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "تعذّر حذف الأصل");
    } finally {
      setBusyId(null);
    }
  }

  const projectName = (id: string) =>
    projects.find((project) => project.id === id)?.title ?? "مشروع محذوف";

  return (
    <div className="min-h-dvh bg-[#07090d] studio-grid-bg text-slate-100 pb-[calc(6.5rem+var(--safe-bottom))]">
      <header className="sticky top-0 z-40 studio-glass-strong border-b border-white/10 pt-[var(--safe-top)]">
        <div className="mx-auto max-w-5xl px-3.5 sm:px-6 h-14 flex items-center justify-between gap-2">
          <UfuqLogo size={32} compact />
          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href="#/updates"
              className="inline-flex h-9 items-center gap-1 px-2.5 rounded-lg border border-white/12 text-xs text-slate-300 hover:bg-white/10"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden min-[380px]:inline">الإصدارات</span>
            </a>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex h-9 items-center gap-1.5 px-3 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400"
            >
              <Plus className="w-4 h-4" />
              مشروع جديد
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-3.5 sm:px-6 pt-4 sm:pt-6 space-y-5">
        {notice && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs text-emerald-200" role="status">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="flex-1">{notice}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="إغلاق الإشعار">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {actionError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200" role="alert">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="flex-1">{actionError}</span>
            <button type="button" onClick={() => setActionError(null)} aria-label="إغلاق الخطأ">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {section === "projects" && recentProject && (
          <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0d1117] shadow-2xl">
            <div className="relative aspect-[4/3] sm:aspect-[21/9] w-full">
              <img
                src={recentProject.thumbnailUrl}
                alt={recentProject.title}
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#07090d] via-[#07090d]/60 to-black/10" />
              <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6">
                <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-black/60 px-2.5 py-1 text-[10px] text-amber-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                  متابعة آخر عمل
                </div>
                <h1 className="text-xl sm:text-3xl font-bold leading-snug">{recentProject.title}</h1>
                <p className="mt-1 text-xs text-slate-300 line-clamp-2">
                  {recentProject.description || "مشروع ثلاثي الأبعاد جاهز للتحرير والإخراج."}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a
                    href={`#/studio/${recentProject.id}`}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 hover:bg-amber-400"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    متابعة التحرير
                  </a>
                  <a
                    href={`#/studio/${recentProject.id}?view=globe`}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-cyan-400/35 bg-black/55 px-4 text-sm text-cyan-200 hover:bg-black/75"
                  >
                    <Globe2 className="w-4 h-4" />
                    الكرة الأرضية
                  </a>
                </div>
              </div>
            </div>
          </section>
        )}

        <section className="grid grid-cols-3 gap-2" aria-label="ملخص الاستوديو">
          {[
            { label: "مشاريع", value: projects.length, icon: Layers, color: "text-amber-300" },
            { label: "أصول", value: assets.length, icon: Box, color: "text-cyan-300" },
            { label: "مخرجات", value: renders.length, icon: Film, color: "text-violet-300" },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="rounded-xl studio-glass p-3">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xl font-bold font-mono tabular-nums">{item.value}</span>
                  <Icon className={`w-4 h-4 ${item.color}`} />
                </div>
                <div className="mt-1 text-[11px] text-slate-400">{item.label}</div>
              </div>
            );
          })}
        </section>

        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/4 p-3 text-[11px] text-slate-400">
          <Smartphone className="w-4 h-4 text-emerald-300 shrink-0" />
          <span className="flex-1">المشاريع والأصول والمخرجات محفوظة على هذا الجهاز.</span>
          <span className="font-mono text-emerald-300">{snapshot.regions.length} مواقع</span>
        </div>

        {section === "projects" && (
          <section className="space-y-3" aria-label="مشاريع الاستوديو">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-400" />
                مشاريع الإنتاج
              </h2>
              <button
                type="button"
                onClick={() => projectFileRef.current?.click()}
                disabled={importingProject}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 text-xs text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-50"
              >
                {importingProject ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                استيراد حزمة
              </button>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="ابحث عن مشروع أو موقع..."
                className="w-full h-10 pr-9 pl-3 rounded-xl bg-[#0d1117] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
              />
            </div>
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {BIOME_FILTERS.map((filter) => (
                <button
                  key={filter.key}
                  type="button"
                  onClick={() => setBiomeFilter(filter.key)}
                  className={`h-8 shrink-0 rounded-full border px-3 text-xs ${
                    biomeFilter === filter.key
                      ? "bg-amber-500 border-amber-400 text-slate-950 font-bold"
                      : "bg-white/5 border-white/10 text-slate-300"
                  }`}
                >
                  {filter.label}
                </button>
              ))}
            </div>

            {filteredProjects.length === 0 ? (
              <div className="rounded-2xl studio-glass p-8 text-center">
                <p className="text-sm text-slate-400">لا توجد مشاريع مطابقة.</p>
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="mt-3 inline-flex h-10 items-center gap-1.5 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950"
                >
                  <Plus className="w-4 h-4" />
                  إنشاء مشروع
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredProjects.map((project) => (
                  <article key={project.id} className="overflow-hidden rounded-2xl border border-white/10 bg-[#0d1117]">
                    <a href={`#/studio/${project.id}`} className="relative block aspect-[16/9] overflow-hidden">
                      <img src={project.thumbnailUrl} alt={project.title} className="h-full w-full object-cover" />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0d1117] via-transparent to-black/10" />
                      <span className="absolute right-2.5 top-2.5 rounded-md border border-white/10 bg-black/65 px-2 py-0.5 text-[10px] text-slate-200">
                        {BIOME_LABELS[project.biome]}
                      </span>
                      <span className="absolute bottom-2.5 left-2.5 rounded-md bg-black/65 px-2 py-0.5 font-mono text-[10px] text-amber-300" dir="ltr">
                        {project.durationSec}s · {project.fps}fps
                      </span>
                    </a>
                    <div className="space-y-2.5 p-3.5">
                      <div>
                        <a href={`#/studio/${project.id}`} className="text-sm font-bold hover:text-amber-300">
                          {project.title}
                        </a>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-400">
                          <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3 text-cyan-400" />{project.locationName}</span>
                          <span className="inline-flex items-center gap-1"><Box className="w-3 h-3" />{project.entityCount ?? 0} عناصر</span>
                          <span className="inline-flex items-center gap-1"><Camera className="w-3 h-3" />{project.cameraCount ?? 0} كاميرات</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 text-[10px] text-slate-500">
                        <Clock className="w-3 h-3" />
                        آخر تعديل {updatedLabel(project.updatedAt)}
                      </div>
                      <div className="flex items-center gap-1.5 border-t border-white/8 pt-2.5">
                        <a href={`#/studio/${project.id}`} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/15 text-xs font-bold text-amber-300 hover:bg-amber-500 hover:text-slate-950">
                          <Play className="w-3.5 h-3.5 fill-current" /> فتح
                        </a>
                        <button type="button" onClick={() => void handleDuplicate(project.id)} disabled={busyId === project.id} title="نسخ المشروع" className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 disabled:opacity-40">
                          {busyId === project.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                        <a href={`/api/projects/${project.id}/export`} title="تصدير حزمة المشروع" className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-cyan-300">
                          <Download className="w-3.5 h-3.5" />
                        </a>
                        <button type="button" onClick={() => setDeleteTarget(project)} title="حذف المشروع" className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-400 hover:text-rose-300">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {section === "assets" && (
          <section className="space-y-3" aria-label="خزانة الأصول">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                خزانة الأصول <span className="text-xs font-normal text-slate-500">({assets.length})</span>
              </h2>
              <button type="button" onClick={() => assetFileRef.current?.click()} disabled={uploading} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-cyan-400 px-3 text-xs font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-50">
                {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                {uploading ? "جارٍ التحليل..." : "استيراد GLB"}
              </button>
            </div>
            <p className="text-[11px] leading-5 text-slate-400">استورد نموذجًا، ثم أضفه مباشرة إلى أحد مشاريعك دون مغادرة الجوال.</p>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث في الأصول..." className="w-full h-10 pr-9 pl-3 rounded-xl bg-[#0d1117] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none" />
            </div>
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {CATEGORIES.map((category) => (
                <button key={category} type="button" onClick={() => setCategoryFilter(category)} className={`h-8 shrink-0 rounded-full border px-3 text-xs ${categoryFilter === category ? "bg-amber-500 border-amber-400 text-slate-950 font-bold" : "bg-white/5 border-white/10 text-slate-300"}`}>
                  {category === "all" ? `الكل (${assets.length})` : CATEGORY_LABELS[category]}
                </button>
              ))}
            </div>
            {filteredAssets.length === 0 ? (
              <div className="rounded-2xl studio-glass p-8 text-center text-sm text-slate-400">لا توجد أصول مطابقة.</div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {filteredAssets.map((asset) => {
                  const Icon = CAT_ICON[asset.category] ?? Box;
                  return (
                    <article key={asset.id} className="rounded-xl border border-white/10 bg-white/4 p-3 space-y-2.5">
                      <div className="flex items-start gap-2.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-gradient-to-br from-amber-500/20 to-cyan-500/20">
                          <Icon className="w-5 h-5 text-amber-300" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-xs font-bold text-white">{asset.nameAr}</h3>
                          <p className="mt-1 text-[10px] text-slate-400">{CATEGORY_LABELS[asset.category]} · <span dir="ltr">{formatSizeKb(asset.fileSizeKb)}</span></p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1 text-[9px]">
                        {asset.metadata.animations.length > 0 && <span className="rounded bg-white/8 px-1.5 py-0.5 text-slate-300">{asset.metadata.animations.length} حركة</span>}
                        {asset.metadata.boneCount > 0 && <span className="rounded bg-white/8 px-1.5 py-0.5 text-slate-300">{asset.metadata.boneCount} عظمة</span>}
                        {asset.metadata.detectedJoints.length > 0 && <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">{asset.metadata.detectedJoints.length} مفصل</span>}
                        {asset.metadata.hasPBR && <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">PBR</span>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button type="button" onClick={() => openAssetTarget(asset)} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/15 text-[11px] font-bold text-amber-300 hover:bg-amber-500 hover:text-slate-950">
                          <Plus className="w-3.5 h-3.5" /> إضافة إلى مشروع
                        </button>
                        {!asset.isBuiltin && (
                          <button type="button" onClick={() => setAssetDeleteTarget(asset)} title="حذف الأصل" className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-400 hover:text-rose-300">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {section === "exports" && (
          <section className="space-y-3" aria-label="مخرجات التصدير">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold flex items-center gap-2"><Film className="w-4 h-4 text-violet-300" /> مخرجات الاستوديو</h2>
              <span className="text-[11px] text-slate-500">{renders.length} ملفات</span>
            </div>
            {sortedRenders.length === 0 ? (
              <div className="rounded-2xl studio-glass p-8 text-center space-y-3">
                <Film className="mx-auto w-7 h-7 text-slate-600" />
                <p className="text-sm text-slate-400">لا توجد مخرجات بعد. افتح مشروعًا وسجّل لقطة أو فيديو من tab «المخرج».</p>
                {recentProject && <a href={`#/studio/${recentProject.id}`} className="inline-flex h-10 items-center gap-2 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950"><Play className="w-4 h-4" /> فتح الاستوديو</a>}
              </div>
            ) : (
              <div className="space-y-2">
                {sortedRenders.map((render) => {
                  const playable = Boolean(render.fileUrl && render.artifactReady);
                  const Icon = render.format === "webm" ? Video : render.format === "png" ? ImageIcon : FileJson;
                  return (
                    <article key={render.id} className="rounded-xl border border-white/10 bg-white/4 p-3">
                      <div className="flex items-start gap-2.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300"><Icon className="w-5 h-5" /></div>
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-xs font-bold text-white">{render.title}</h3>
                          <p className="mt-1 truncate text-[10px] text-slate-400">{projectName(render.projectId)} · {render.format.toUpperCase()} · <span dir="ltr">{formatSizeKb(render.fileSizeKb)}</span></p>
                          <p className="mt-1 text-[10px] text-slate-500">{updatedLabel(render.createdAt)}</p>
                        </div>
                      </div>
                      <div className="mt-2.5 flex items-center gap-2 border-t border-white/8 pt-2.5">
                        {playable ? (
                          <a href={render.fileUrl as string} download={`${render.id}.${render.format}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-cyan-500/15 px-3 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/25"><Download className="w-3.5 h-3.5" /> تنزيل الملف</a>
                        ) : (
                          <span className="text-[10px] text-amber-300">الملف غير متاح على هذا الجهاز</span>
                        )}
                        <a href={`#/studio/${render.projectId}`} className="mr-auto inline-flex h-8 items-center rounded-lg border border-white/10 px-3 text-[11px] text-slate-300 hover:bg-white/10">المشروع</a>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 studio-glass-strong border-t border-white/10 pb-[var(--safe-bottom)]" aria-label="التنقل في الاستوديو">
        <div className="mx-auto grid h-16 max-w-md grid-cols-3 px-2">
          {SECTIONS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button key={item.id} type="button" onClick={() => changeSection(item.id)} aria-pressed={active} className={`relative flex flex-col items-center justify-center gap-1 rounded-xl text-[11px] ${active ? "text-amber-400" : "text-slate-400 hover:text-slate-200"}`}>
                {active && <span className="absolute top-1 h-0.5 w-7 rounded-full bg-amber-400" />}
                <Icon className="w-5 h-5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>

      <input ref={assetFileRef} type="file" accept=".glb,.gltf" className="hidden" onChange={(event) => void handleAssetUpload(event)} />
      <input ref={projectFileRef} type="file" accept=".json,.ufuq.json" className="hidden" onChange={(event) => void handleProjectImport(event)} />

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <form onSubmit={(event) => void handleCreate(event)} className="w-full space-y-4 rounded-t-2xl border border-white/12 bg-[#0d1117] p-5 pb-[calc(1.25rem+var(--safe-bottom))] shadow-2xl sm:max-w-md sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">مشروع سينمائي جديد</h2>
              <button type="button" onClick={() => setShowCreate(false)} aria-label="إغلاق" className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/6 text-slate-300"><X className="w-4 h-4" /></button>
            </div>
            {createError && <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 p-2.5 text-xs text-rose-200">{createError}</div>}
            <label className="block space-y-1.5 text-xs text-slate-300">عنوان المشروع<input required minLength={2} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="مثال: مطاردة جبال طويق" className="h-10 w-full rounded-xl border border-white/12 bg-black/40 px-3 text-sm text-white focus:border-amber-400 focus:outline-none" /></label>
            <div className="space-y-1.5 text-xs text-slate-300">البيئة الجغرافية<div className="grid grid-cols-4 gap-2">{(["desert", "coastal", "alpine", "urban"] as BiomeType[]).map((item) => <button key={item} type="button" onClick={() => setBiome(item)} className={`h-9 rounded-lg border text-xs ${biome === item ? "border-amber-400 bg-amber-500 font-bold text-slate-950" : "border-white/10 bg-white/5 text-slate-300"}`}>{BIOME_LABELS[item]}</button>)}</div></div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5 text-xs text-slate-300">اسم الموقع<input value={locationName} onChange={(event) => setLocationName(event.target.value)} className="h-10 w-full rounded-xl border border-white/12 bg-black/40 px-3 text-sm text-white focus:border-amber-400 focus:outline-none" /></label>
              <label className="space-y-1.5 text-xs text-slate-300">المدة (ثانية)<input type="number" min={4} max={180} value={durationSec} onChange={(event) => setDurationSec(Number(event.target.value) || 20)} dir="ltr" className="h-10 w-full rounded-xl border border-white/12 bg-black/40 px-3 font-mono text-sm text-white focus:border-amber-400 focus:outline-none" /></label>
            </div>
            <label className="block space-y-1.5 text-xs text-slate-300">وصف مختصر<textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="فكرة المشهد والأحداث..." className="w-full resize-none rounded-xl border border-white/12 bg-black/40 p-3 text-sm text-white focus:border-amber-400 focus:outline-none" /></label>
            <div className="flex gap-2 pt-1"><button type="submit" disabled={creating} className="h-11 flex-1 rounded-xl bg-amber-500 text-sm font-bold text-slate-950 disabled:opacity-50">{creating ? "جارٍ الإنشاء..." : "إنشاء وفتح الاستوديو"}</button><button type="button" onClick={() => setShowCreate(false)} className="h-11 rounded-xl bg-white/6 px-4 text-sm text-slate-300">إلغاء</button></div>
          </form>
        </div>
      )}

      {assetTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <form onSubmit={(event) => void handleAddAssetToProject(event)} className="w-full space-y-4 rounded-t-2xl border border-white/12 bg-[#0d1117] p-5 pb-[calc(1.25rem+var(--safe-bottom))] sm:max-w-md sm:rounded-2xl">
            <div className="flex items-center justify-between"><h2 className="text-base font-bold">إضافة أصل إلى مشروع</h2><button type="button" onClick={() => setAssetTarget(null)} aria-label="إغلاق" className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/6 text-slate-300"><X className="w-4 h-4" /></button></div>
            <p className="text-xs leading-5 text-slate-400">سيُضاف <span className="font-bold text-amber-300">{assetTarget.nameAr}</span> إلى مشهد المشروع المختار.</p>
            <label className="block space-y-1.5 text-xs text-slate-300">المشروع المستهدف<select value={targetProjectId} onChange={(event) => setTargetProjectId(event.target.value)} className="h-11 w-full rounded-xl border border-white/12 bg-black/40 px-3 text-sm text-white focus:border-amber-400 focus:outline-none">{projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label>
            {projects.length === 0 && <p className="text-xs text-amber-300">أنشئ مشروعًا أولًا قبل إدراج هذا الأصل.</p>}
            <div className="flex gap-2"><button type="submit" disabled={inserting || projects.length === 0} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 text-sm font-bold text-slate-950 disabled:opacity-50">{inserting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} إضافة وفتح المشروع</button><button type="button" onClick={() => setAssetTarget(null)} className="h-11 rounded-xl bg-white/6 px-4 text-sm text-slate-300">إلغاء</button></div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/12 bg-[#0d1117] p-5">
            <h2 className="text-base font-bold">حذف المشروع؟</h2>
            <p className="text-xs leading-5 text-slate-300">سيُحذف <span className="font-semibold text-amber-300">{deleteTarget.title}</span> ومخرجاته نهائيًا من هذا الجهاز.</p>
            <div className="flex gap-2"><button type="button" onClick={() => void handleDeleteProject()} disabled={busyId === deleteTarget.id} className="h-10 flex-1 rounded-xl bg-rose-600 text-sm font-bold text-white disabled:opacity-50">{busyId === deleteTarget.id ? "جارٍ الحذف..." : "تأكيد الحذف"}</button><button type="button" onClick={() => setDeleteTarget(null)} className="h-10 flex-1 rounded-xl bg-white/8 text-sm text-slate-200">إلغاء</button></div>
          </div>
        </div>
      )}

      {assetDeleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/12 bg-[#0d1117] p-5">
            <h2 className="text-base font-bold">حذف الأصل؟</h2>
            <p className="text-xs leading-5 text-slate-300">سيُحذف <span className="font-semibold text-amber-300">{assetDeleteTarget.nameAr}</span> من الخزانة. قد تظهر نماذج ناقصة في المشاهد التي تستخدمه.</p>
            <div className="flex gap-2"><button type="button" onClick={() => void handleDeleteAsset()} disabled={busyId === assetDeleteTarget.id} className="h-10 flex-1 rounded-xl bg-rose-600 text-sm font-bold text-white disabled:opacity-50">{busyId === assetDeleteTarget.id ? "جارٍ الحذف..." : "تأكيد الحذف"}</button><button type="button" onClick={() => setAssetDeleteTarget(null)} className="h-10 flex-1 rounded-xl bg-white/8 text-sm text-slate-200">إلغاء</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
