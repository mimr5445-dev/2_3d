import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { assets, geoRegions, projects } from "@/db/schema";
import { desc, sql } from "drizzle-orm";
import { ProjectHubClient } from "@/components/ProjectHubClient";
import type { AssetRecord, ProjectSummary } from "@/engine/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  await ensureStudioSchema();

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
