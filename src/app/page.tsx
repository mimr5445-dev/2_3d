import { db, isDatabaseConfigured } from "@/db";
import { classifyDatabaseError } from "@/lib/apiError";
import { ensureStudioSchema } from "@/db/bootstrap";
import { assets, geoRegions, projects } from "@/db/schema";
import { desc, sql } from "drizzle-orm";
import { ProjectHubClient } from "@/components/ProjectHubClient";
import { DatabaseSetupNotice } from "@/components/DatabaseSetupNotice";
import type { AssetRecord, ProjectSummary } from "@/engine/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Fail with instructions rather than an exception: the error boundary can say nothing useful
  // about a missing environment variable, and a throw here also poisons the Vercel deploy log.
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

  const [projectRows, assetRows, regionCountRows] = await Promise.all([
    db
      .select()
      .from(projects)
      .orderBy(desc(projects.isFeatured), desc(projects.updatedAt)),
    db
      .select()
      .from(assets)
      .orderBy(desc(assets.isBuiltin), desc(assets.createdAt)),
    db.select({ count: sql<number>`count(*)::int` }).from(geoRegions),
  ]);

  const initialProjects: ProjectSummary[] = projectRows.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    description: r.description,
    thumbnailUrl: r.thumbnailUrl,
    biome: r.biome,
    locationName: r.locationName,
    latitude: r.latitude,
    longitude: r.longitude,
    durationSec: r.durationSec,
    fps: r.fps,
    isFeatured: r.isFeatured,
    entityCount: r.sceneData?.entities?.length ?? 0,
    cameraCount: r.sceneData?.cameras?.length ?? 0,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));

  const initialAssets: AssetRecord[] = assetRows.map((a) => ({
    ...a,
    createdAt: a.createdAt.toISOString(),
  }));

  return (
    <ProjectHubClient
      initialProjects={initialProjects}
      initialAssets={initialAssets}
      regionCount={regionCountRows[0]?.count ?? 0}
    />
  );
}
