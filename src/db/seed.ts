import "dotenv/config";
import { db } from "./index";
import { ensureStudioSchema } from "./bootstrap";
import { assets, geoRegions, projects, renderJobs } from "./schema";
import {
  BUILTIN_ASSETS,
  BUILTIN_GEO_REGIONS,
  createCoastalAirfieldScene,
  createDesertOpsScene,
  createTokyoScene,
} from "../engine/presets";
import { createAnimeHeroScene } from "../engine/animeScenario";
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

  const seededProjects = [
    {
      id: "proj-neom-ops",
      slug: "neom-horizon-ops",
      title: "عملية أُفُق: وادي نيوم",
      description:
        "المشهد الاستعراضي الرئيسي: جندي طليعة بهيكل كامل، سيارة GT بأربع عجلات وتوجيه مستقل، مدرعة 6×6، مُسيّرة استطلاع رباعية المراوح، وروبوت تعبيري R-9 داخل وادٍ صحراوي عند الغروب مع فيزياء وانفجار سينمائي وصوت مكاني.",
      thumbnailUrl: "/images/scene-desert-ops.jpg",
      biome: "desert" as const,
      locationName: "وادي نيوم",
      latitude: 28.2,
      longitude: 35.1,
      durationSec: 24,
      fps: 30,
      isFeatured: true,
      sceneData: createDesertOpsScene(),
    },
    {
      id: "proj-coastal-dawn",
      slug: "red-sea-airfield-dawn",
      title: "فجر المطار الساحلي",
      description:
        "مشهد إقلاع سينمائي على ساحل البحر الأحمر يضم طائرة ثنائية المراوح، ضابط مدرج بحركات تعبيرية، وشاحنة إمداد مع خط زمني متعدد الكاميرات ومياه عاكسة.",
      thumbnailUrl: "/images/scene-airfield.jpg",
      biome: "coastal" as const,
      locationName: "ساحل جدة",
      latitude: 21.54,
      longitude: 39.17,
      durationSec: 20,
      fps: 30,
      isFeatured: false,
      sceneData: createCoastalAirfieldScene(),
    },
    {
      id: "proj-tokyo-twilight",
      slug: "tokyo-cinematic-twilight",
      title: "حي طوكيو السينمائي",
      description:
        "بيئة حضرية متحركة متكاملة (71 مجسمًا) في ساعة الشفق تحت المطر مع منصة عرض لخوذة قتالية فائقة الدقة بخامات PBR كاملة.",
      thumbnailUrl: "/images/scene-tokyo-night.jpg",
      biome: "urban" as const,
      locationName: "طوكيو",
      latitude: 35.68,
      longitude: 139.69,
      durationSec: 18,
      fps: 30,
      isFeatured: false,
      sceneData: createTokyoScene(),
    },
    {
      id: "proj-anime-hero",
      slug: "anime-hero-spectrum",
      title: "طيف البطل — مشهد أنمي",
      description:
        "الشخصية المستوردة من Prisma3D (31 عظمة، مقطع 19.87 ثانية، 23,880 مفتاحاً) داخل سيناريو أنمي من ست لقطات: تظليل Cel بثلاث درجات، حدود حبرية، تلوين المناطق عبر العظام، بتلات ساكورا، وشرائط سينمائية. حركة الجذر ملغاة لتتحرك الكاميرا بدل الممثل.",
      thumbnailUrl: "/images/scene-anime-hero.png",
      biome: "urban" as const,
      locationName: "سطح طوكيو — الغسق",
      latitude: 35.69,
      longitude: 139.7,
      durationSec: 20,
      fps: 24,
      isFeatured: true,
      sceneData: createAnimeHeroScene(),
    },
  ];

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
