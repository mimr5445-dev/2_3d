import type {
  CameraCut,
  CameraShot,
  SceneEntity,
  TimelineDocument,
  TimelineEvent,
  TimelineKeyframe,
  UfuqSceneDocument,
  Vec3,
} from "./types";

export interface DirectorShotSuggestion {
  id: string;
  titleAr: string;
  descriptionAr: string;
  lensMm: number;
  shot: Omit<CameraShot, "id">;
}

function getSceneCenter(entities: SceneEntity[]): Vec3 {
  if (entities.length === 0) return [0, 1, 0];
  let x = 0;
  let y = 0;
  let z = 0;
  for (const e of entities) {
    x += e.position[0];
    y += e.position[1] + e.targetSizeM * 0.35;
    z += e.position[2];
  }
  return [x / entities.length, Math.min(3, y / entities.length), z / entities.length];
}

function getSceneRadius(entities: SceneEntity[], center: Vec3): number {
  if (entities.length === 0) return 8;
  let maxR = 6;
  for (const e of entities) {
    const d =
      Math.hypot(e.position[0] - center[0], e.position[2] - center[2]) +
      e.targetSizeM * 0.6;
    if (d > maxR) maxR = d;
  }
  return Math.min(28, maxR);
}

/**
 * AI Smart Cinematic Director: analyzes real entity composition, categories,
 * and scale in the scene to propose authentic cinema-grade camera framings.
 */
export function suggestDirectorShots(
  scene: UfuqSceneDocument,
  selectedEntityId?: string | null
): DirectorShotSuggestion[] {
  const entities = scene.entities.filter((e) => e.visible);
  const center = getSceneCenter(entities);
  const radius = getSceneRadius(entities, center);
  const selected = entities.find((e) => e.id === selectedEntityId);
  const hero =
    selected ??
    entities.find((e) => e.category === "character") ??
    entities.find((e) => e.category === "robot") ??
    entities[0];
  const vehicle =
    entities.find((e) => e.category === "vehicle" || e.category === "aircraft") ??
    hero;

  const suggestions: DirectorShotSuggestion[] = [
    {
      id: "dir-establishing",
      titleAr: "لقطة تأسيسية بانورامية",
      descriptionAr: "تُظهر كامل جغرافية العالم وعلاقة جميع الشخصيات والآليات ببعضها.",
      lensMm: 28,
      shot: {
        name: "تأسيسية ذكية",
        position: [
          center[0] + radius * 0.55,
          Math.max(3.2, radius * 0.36),
          center[2] + radius * 1.15,
        ],
        target: [center[0], center[1] * 0.85, center[2]],
        fov: 48,
        lensMm: 28,
        shakeIntensity: 0.02,
      },
    },
    {
      id: "dir-aerial",
      titleAr: "لقطة درون جوية مائلة",
      descriptionAr: "زاوية علوية درامية تبرز عمق التضاريس والظلال الطويلة.",
      lensMm: 24,
      shot: {
        name: "جوية درون",
        position: [
          center[0] - radius * 0.9,
          Math.max(7.5, radius * 0.85),
          center[2] + radius * 0.95,
        ],
        target: [center[0], 0.8, center[2]],
        fov: 52,
        lensMm: 24,
        shakeIntensity: 0.015,
      },
    },
  ];

  if (hero) {
    const h = Math.max(1.2, hero.targetSizeM);
    suggestions.push({
      id: "dir-hero-low",
      titleAr: `بطولية منخفضة — ${hero.name}`,
      descriptionAr: "كاميرا منخفضة تمنح العنصر حضورًا سينمائيًا قويًا مع خلفية السماء.",
      lensMm: 50,
      shot: {
        name: `بطولية: ${hero.name.slice(0, 12)}`,
        position: [
          hero.position[0] - h * 0.9,
          hero.position[1] + h * 0.42,
          hero.position[2] + h * 1.85,
        ],
        target: [
          hero.position[0],
          hero.position[1] + h * 0.62,
          hero.position[2],
        ],
        fov: 38,
        lensMm: 50,
        shakeIntensity: 0.05,
      },
    });
    suggestions.push({
      id: "dir-closeup",
      titleAr: `مقربة تعبيرية — ${hero.name}`,
      descriptionAr: "تركيز دقيق على تفاصيل الوجه والخامات والإضاءة الجانبية.",
      lensMm: 85,
      shot: {
        name: `مقربة: ${hero.name.slice(0, 12)}`,
        position: [
          hero.position[0] + h * 0.45,
          hero.position[1] + h * 0.82,
          hero.position[2] + h * 1.15,
        ],
        target: [
          hero.position[0],
          hero.position[1] + h * 0.78,
          hero.position[2],
        ],
        fov: 28,
        lensMm: 85,
        shakeIntensity: 0.03,
      },
    });
  }

  if (vehicle) {
    const s = Math.max(2.5, vehicle.targetSizeM);
    suggestions.push({
      id: "dir-vehicle-34",
      titleAr: `ثلاثة أرباع ديناميكية — ${vehicle.name}`,
      descriptionAr: "زاوية إعلانية سينمائية تُبرز العجلات والمفاصل الميكانيكية والانعكاسات.",
      lensMm: 40,
      shot: {
        name: `آلية: ${vehicle.name.slice(0, 12)}`,
        position: [
          vehicle.position[0] + s * 0.95,
          vehicle.position[1] + s * 0.3,
          vehicle.position[2] + s * 0.95,
        ],
        target: [
          vehicle.position[0],
          vehicle.position[1] + s * 0.2,
          vehicle.position[2],
        ],
        fov: 42,
        lensMm: 40,
        shakeIntensity: 0.07,
      },
    });
  }

  return suggestions;
}

/**
 * Auto-generates a full synchronized multi-camera cinematic timeline
 * (camera cuts, gentle dolly keyframes, animation cues, VFX & camera shake).
 */
export function generateAutoCinematicSequence(
  scene: UfuqSceneDocument
): { cameras: CameraShot[]; timeline: TimelineDocument } {
  const suggestions = suggestDirectorShots(scene);
  const cameras: CameraShot[] = suggestions.slice(0, 4).map((s, i) => ({
    id: `cam-ai-${i + 1}`,
    ...s.shot,
  }));

  const duration = 20;
  const slice = duration / Math.max(1, cameras.length);
  const cameraCuts: CameraCut[] = cameras.map((c, i) => ({
    id: `cut-ai-${i + 1}`,
    time: Number((i * slice).toFixed(1)),
    cameraId: c.id,
    label: `لقطة ${i + 1}: ${c.name}`,
    transitionSec: i === 0 ? 0 : 0.75,
  }));

  const keyframes: TimelineKeyframe[] = [];
  if (cameras[0]) {
    keyframes.push(
      {
        id: "kf-ai-c0a",
        time: 0,
        targetType: "camera",
        targetId: cameras[0].id,
        property: "position",
        value: [...cameras[0].position] as Vec3,
        easing: "smooth",
      },
      {
        id: "kf-ai-c0b",
        time: slice,
        targetType: "camera",
        targetId: cameras[0].id,
        property: "position",
        value: [
          cameras[0].position[0] - 2.4,
          cameras[0].position[1] - 0.35,
          cameras[0].position[2] - 1.8,
        ],
        easing: "smooth",
      }
    );
  }

  const events: TimelineEvent[] = [];
  const drone = scene.entities.find((e) => e.category === "aircraft");
  if (drone) {
    keyframes.push(
      {
        id: "kf-ai-d0",
        time: 0,
        targetType: "entity",
        targetId: drone.id,
        property: "position",
        value: [...drone.position] as Vec3,
        easing: "smooth",
      },
      {
        id: "kf-ai-d1",
        time: duration * 0.5,
        targetType: "entity",
        targetId: drone.id,
        property: "position",
        value: [drone.position[0] + 3.5, drone.position[1] + 1.2, drone.position[2] + 2.2],
        easing: "smooth",
      },
      {
        id: "kf-ai-d2",
        time: duration,
        targetType: "entity",
        targetId: drone.id,
        property: "position",
        value: [...drone.position] as Vec3,
        easing: "smooth",
      }
    );
  }

  events.push(
    {
      id: "ev-ai-dust",
      time: 4.5,
      type: "vfx_dust",
      label: "موجة غبار سينمائية",
      position: [1.5, 0.2, -1.5],
      payload: { intensity: 1.1 },
    },
    {
      id: "ev-ai-boom",
      time: 11.0,
      type: "vfx_explosion",
      label: "ذروة: انفجار متزامن",
      position: [-5.5, 0.4, -6.5],
      payload: { intensity: 1.3, radius: 14 },
    },
    {
      id: "ev-ai-shake",
      time: 11.0,
      type: "camera_shake",
      label: "اهتزاز درامي",
      payload: { intensity: 0.85, duration: 0.85 },
    },
    {
      id: "ev-ai-sparks",
      time: 15.5,
      type: "vfx_sparks",
      label: "شرر ختامي",
      position: [0, 1.2, 0],
      payload: { intensity: 1.0 },
    }
  );

  return {
    cameras,
    timeline: {
      durationSec: duration,
      fps: 30,
      loop: true,
      cameraCuts,
      keyframes,
      events,
    },
  };
}
