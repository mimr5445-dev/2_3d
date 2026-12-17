import { notFound } from "next/navigation";
import { db, isDatabaseConfigured } from "@/db";
import { classifyDatabaseError } from "@/lib/apiError";
import { ensureStudioSchema } from "@/db/bootstrap";
import { assets, geoRegions, projects, renderJobs } from "@/db/schema";
import { asc, desc, eq } from "drizzle-orm";
import { StudioWorkspace } from "@/components/studio/StudioWorkspace";
import { DatabaseSetupNotice } from "@/components/DatabaseSetupNotice";
import type {
  AssetRecord,
  GeoRegionRecord,
  ProjectRecord,
  RenderJobRecord,
} from "@/engine/types";

export const dynamic = "force-dynamic";

export default async function StudioProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  if (!isDatabaseConfigured()) return <DatabaseSetupNotice />;

  try {
    await ensureStudioSchema();
  } catch (err) {
    // The schema probe is the cheapest place to learn the database is unreachable, wrong host,
    // or demanding TLS. Anything after this point is a real query bug and should still surface.
    const code = classifyDatabaseError(err);
    if (code) return <DatabaseSetupNotice code={code} />;
    throw err;
  }

  const { id } = await params;
  const sp = await searchParams;

  const [projectRow] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, id));

  if (!projectRow) {
    notFound();
  }

  const [assetRows, regionRows, renderRows] = await Promise.all([
    db
      .select()
      .from(assets)
      .orderBy(desc(assets.isBuiltin), desc(assets.createdAt)),
    db
      .select()
      .from(geoRegions)
      .orderBy(asc(geoRegions.isCustom), asc(geoRegions.nameAr)),
    db
      .select()
      .from(renderJobs)
      .where(eq(renderJobs.projectId, id))
      .orderBy(desc(renderJobs.createdAt))
      .limit(20),
  ]);

  const initialProject: ProjectRecord = {
    ...projectRow,
    entityCount: projectRow.sceneData?.entities?.length ?? 0,
    cameraCount: projectRow.sceneData?.cameras?.length ?? 0,
    createdAt: projectRow.createdAt.toISOString(),
    updatedAt: projectRow.updatedAt.toISOString(),
  };

  const initialAssets: AssetRecord[] = assetRows.map((a) => ({
    ...a,
    createdAt: a.createdAt.toISOString(),
  }));

  const initialRegions: GeoRegionRecord[] = regionRows;

  const initialRenders: RenderJobRecord[] = renderRows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
  }));

  return (
    <StudioWorkspace
      initialProject={initialProject}
      initialAssets={initialAssets}
      initialRegions={initialRegions}
      initialRenders={initialRenders}
      initialView={sp.view === "globe" ? "globe" : "scene"}
    />
  );
}
