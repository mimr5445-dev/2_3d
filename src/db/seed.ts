import "dotenv/config";
import { db } from "./index";
import { ensureStudioSchema } from "./bootstrap";
import { assets, geoRegions, projects, renderJobs } from "./schema";
import {
  BUILTIN_ASSETS,
  BUILTIN_GEO_REGIONS,
  createDesertOpsScene,
} from "../engine/presets";
import { createDemoProjects } from "../engine/demoData";
import { storeRenderFile } from "../lib/storage";
import { eq } from "drizzle-orm";

async function seed() {
  console.log("🌱 Seeding UFUQ Engine database...");

  // Safe to run against a virgin database: the tables are created if missing.
  await ensureStudioSchema();

  for (const asset of BUILTIN_ASSETS) {
    await db
      .insert(assets)
      .values({
        id: asset.id,
        name: asset.name,
        nameAr: asset.nameAr,
        category: asset.category,
        modelUrl: asset.modelUrl,
        thumbnailUrl: asset.thumbnailUrl,
        fileSizeKb: asset.fileSizeKb,
        isBuiltin: true,
        metadata: asset.metadata,
      })
      .onConflictDoUpdate({
        target: assets.id,
        set: {
          name: asset.name,
          nameAr: asset.nameAr,
          category: asset.category,
          modelUrl: asset.modelUrl,
          fileSizeKb: asset.fileSizeKb,
          metadata: asset.metadata,
        },
      });
  }
  console.log(`  ✓ ${BUILTIN_ASSETS.length} built-in 3D GLB assets ready`);

  for (const region of BUILTIN_GEO_REGIONS) {
    await db
      .insert(geoRegions)
      .values({
        id: region.id,
        name: region.name,
        nameAr: region.nameAr,
        country: region.country,
        latitude: region.latitude,
        longitude: region.longitude,
        elevationM: region.elevationM,
        biome: region.biome,
        color: region.color,
        description: region.description,
        radiusKm: region.radiusKm,
        isCustom: false,
      })
      .onConflictDoNothing({ target: geoRegions.id });
  }
  console.log(`  ✓ ${BUILTIN_GEO_REGIONS.length} geographic regions ready`);

  const seededProjects = createDemoProjects();

  for (const p of seededProjects) {
    await db
      .insert(projects)
      .values(p)
      .onConflictDoNothing({ target: projects.id });
  }
  console.log(`  ✓ ${seededProjects.length} flagship cinematic projects ready`);

  const demoBundle = createDesertOpsScene();
  const demoBytes = new TextEncoder().encode(JSON.stringify(demoBundle, null, 2));

  await db
    .insert(renderJobs)
    .values({
      id: "render-demo-1",
      projectId: "proj-neom-ops",
      title: "لقطة تجريبية — وادي نيوم (حزمة .ufuq.json)",
      format: "json",
      resolution: "1280x720",
      durationSec: 24,
      status: "completed",
      fileSizeKb: Math.max(1, Math.round(demoBytes.byteLength / 1024)),
    })
    .onConflictDoNothing({ target: renderJobs.id });

  // Give the demo row a real artifact: the export log opens with something playable instead
  // of a job whose file never existed. Storage may be unwritable (read-only FS, no UPLOADS_DIR)
  // — that must not fail the seed, since a metadata-only row is still a valid legacy state.
  try {
    const stored = await storeRenderFile("render-demo-1", ".json", demoBytes);
    await db
      .update(renderJobs)
      .set({ objectKey: stored.fileName, mime: "application/json" })
      .where(eq(renderJobs.id, "render-demo-1"));
    console.log(`  ✓ demo export artifact stored (${stored.fileName})`);
  } catch (err) {
    console.warn("  · demo export artifact skipped:", (err as Error).message);
  }

  console.log("✅ UFUQ Engine seed complete.");
  process.exit(0);
}

seed().catch((err) => {
  console.error("❌ Seed failed:", err);
  process.exit(1);
});
