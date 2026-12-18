import { createAnimeHeroScene } from "./animeScenario";
import {
  createCoastalAirfieldScene,
  createDesertOpsScene,
  createTokyoScene,
} from "./presets";
import type { ProjectRecord } from "./types";

/**
 * The same flagship scenes used by the web seed. Keeping this in a plain module
 * lets the Android bundle use the exact same scenes without importing PostgreSQL.
 */
export type DemoProjectSeed = Omit<ProjectRecord, "createdAt" | "updatedAt">;

export function createDemoProjects(): DemoProjectSeed[] {
  return [
    {
      id: "proj-neom-ops",
      slug: "neom-horizon-ops",
      title: "عملية أُفُق: وادي نيوم",
      description:
        "المشهد الاستعراضي الرئيسي: جندي طليعة بهيكل كامل، سيارة GT بأربع عجلات وتوجيه مستقل، مدرعة 6×6، مُسيّرة استطلاع رباعية المراوح، وروبوت تعبيري R-9 داخل وادٍ صحراوي عند الغروب مع فيزياء وانفجار سينمائي وصوت مكاني.",
      thumbnailUrl: "/images/scene-desert-ops.jpg",
      biome: "desert",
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
      biome: "coastal",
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
      biome: "urban",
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
      biome: "urban",
      locationName: "سطح طوكيو — الغسق",
      latitude: 35.69,
      longitude: 139.7,
      durationSec: 20,
      fps: 24,
      isFeatured: true,
      sceneData: createAnimeHeroScene(),
    },
  ];
}
