import { useEffect, useMemo, useState } from "react";
import { ProjectHubClient } from "@/components/ProjectHubClient";
import { UfuqLogo } from "@/components/UfuqLogo";
import { StudioWorkspace } from "@/components/studio/StudioWorkspace";
import UpdateCenter from "./UpdateCenter";
import { projectSummary } from "./localStore";
import { getMobileSnapshotWithArtifacts } from "./localApi";
import type { MobileState } from "./localStore";
import { mobileRouteKey, parseMobileRoute, type MobileRoute } from "./router";

function BootScreen({ message = "جارٍ تجهيز محرك أُفُق…" }: { message?: string }) {
  return (
    <main className="min-h-dvh bg-[#07090d] studio-grid-bg text-slate-100 flex items-center justify-center p-6">
      <div className="studio-glass-strong rounded-2xl p-6 max-w-sm w-full text-center space-y-4">
        <div className="flex justify-center">
          <UfuqLogo size={42} />
        </div>
        <p className="text-sm text-slate-300">{message}</p>
        <div className="h-1 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full w-1/2 bg-gradient-to-l from-amber-400 to-cyan-400 animate-pulse" />
        </div>
      </div>
    </main>
  );
}

function MobileUpdateLink() {
  return (
    <a
      href="#/updates"
      className="fixed bottom-[calc(0.75rem+var(--safe-bottom))] left-3 z-50 rounded-full border border-white/15 bg-[#11171f]/95 px-3 py-2 text-xs font-bold text-slate-200 shadow-lg backdrop-blur hover:bg-white/15"
    >
      الإصدارات
    </a>
  );
}

export default function App() {
  const [route, setRoute] = useState<MobileRoute>(() => parseMobileRoute());
  const [snapshot, setSnapshot] = useState<MobileState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const routeKey = mobileRouteKey(route);

  useEffect(() => {
    const onHashChange = () => setRoute(parseMobileRoute());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    let active = true;
    getMobileSnapshotWithArtifacts()
      .then((next) => {
        if (active) {
          setSnapshot(next);
          setLoadError(null);
        }
      })
      .catch((cause) => {
        if (active) {
          setLoadError(cause instanceof Error ? cause.message : "تعذّر تحميل البيانات المحلية");
        }
      });
    return () => {
      active = false;
    };
  }, [routeKey]);

  const projects = useMemo(
    () => snapshot?.projects.map(projectSummary) ?? [],
    [snapshot]
  );

  if (route.name === "updates") return <UpdateCenter />;

  if (loadError) {
    return <BootScreen message={loadError} />;
  }
  if (!snapshot) return <BootScreen />;

  if (route.name === "hub") {
    return (
      <>
        <ProjectHubClient
          initialProjects={projects}
          initialAssets={snapshot.assets}
          regionCount={snapshot.regions.length}
        />
        <MobileUpdateLink />
      </>
    );
  }

  const project = snapshot.projects.find(
    (item) => item.id === route.id || (!route.id && item.isFeatured)
  ) ?? snapshot.projects[0];

  if (!project) {
    return (
      <main className="min-h-dvh bg-[#07090d] text-slate-100 flex items-center justify-center p-6">
        <div className="studio-glass-strong rounded-2xl p-6 text-center space-y-4">
          <h1 className="text-lg font-bold">المشروع غير موجود</h1>
          <p className="text-sm text-slate-400">قد يكون حُذف من التخزين المحلي.</p>
          <a href="#/" className="inline-flex h-10 px-4 items-center rounded-lg bg-amber-500 text-slate-950 text-sm font-bold">
            العودة إلى المشاريع
          </a>
        </div>
      </main>
    );
  }

  return (
    <>
      <StudioWorkspace
        key={project.id}
        initialProject={project}
        initialAssets={snapshot.assets}
        initialRegions={snapshot.regions}
        initialRenders={snapshot.renders.filter((render) => render.projectId === project.id)}
        initialView={route.view}
      />
      <MobileUpdateLink />
    </>
  );
}
