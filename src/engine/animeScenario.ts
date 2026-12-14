import type { UfuqSceneDocument } from "./types";

/**
 * "طيف البطل" — a directed anime-film scenario for the imported Prisma3D hero.
 *
 * Every choice here is driven by what the file actually contains (measured in
 * tools/verify-hero.mts, not assumed):
 *   · one 19.87 s clip, 40 channels, 23,880 keys, 31 named bones
 *   · ≈17 m of authored forward root motion → run inPlace and let the *camera* travel instead
 *   · zero textures + doubleSided material → cel shading, skeletal zone paint, no backface cull
 *   · bind height 1.75 m → targetSizeM so the eye-line lands at 1.55 m for close-ups
 *
 * Six shots over exactly one clip length, cut on the performance's own beats:
 * establishing → push-in on the face → low hero angle → profile → over-shoulder → hands insert.
 */
export function createAnimeHeroScene(): UfuqSceneDocument {
  const CLIP = 19.8667;
  const HERO = "ent-anime-hero";

  return {
    schemaVersion: "1.0.0",
    engine: "UFUQ",
    geo: {
      locationName: "سطح طوكيو — الغسق",
      latitude: 35.69,
      longitude: 139.7,
      elevationM: 38,
    },
    environment: {
      biome: "urban",
      // Low sun behind the character: that is what paints the rim light anime is known for.
      sunElevation: 4.5,
      sunAzimuth: 232,
      sunIntensity: 1.9,
      ambientIntensity: 0.62,
      fogDensity: 0.014,
      fogColor: "#4b3a63",
      exposure: 1.05,
      weather: "clear",
      weatherIntensity: 0,
      windSpeed: 4.6,
      timePreset: "twilight",
      showGrid: false,
    },
    physics: { enabled: false, gravityY: -9.81, timeScale: 1 },
    audio: {
      masterVolume: 0.8,
      ambientVolume: 0.5,
      sfxVolume: 0.7,
      musicVolume: 0.45,
      musicEnabled: false,
      muted: false,
    },
    render: {
      mode: "anime",
      toneMapping: "neutral",
      exposure: 1.05,
      anime: {
        enabled: true,
        celBands: 3,
        outline: true,
        outlineWidth: 0.006,
        zonePaint: true,
        eyes: true,
        palette: {
          hair: "#2b2f45",
          skin: "#f3c9a4",
          garment: "#eef3fb",
          garmentShade: "#8ea3c4",
          gear: "#272f44",
          accent: "#5fd8f0",
          line: "#10141f",
        },
      },
      postFx: {
        enabled: true,
        bloom: true,
        bloomStrength: 0.58,
        bloomRadius: 0.72,
        bloomThreshold: 0.74,
        letterbox: 0.115,
        vignette: 0.4,
        grain: 0.05,
        saturation: 1.2,
        splitTone: 0.22,
      },
      petals: {
        enabled: true,
        count: 700,
        area: 15,
        height: 8,
        colorA: "#ffc7dd",
        colorB: "#fff3f7",
      },
    },
    entities: [
      {
        id: HERO,
        name: "البطل (طيف)",
        assetId: "asset-prisma-hero",
        modelUrl: "/models/prisma-hero.glb",
        category: "character",
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        targetSizeM: 1.75,
        visible: true,
        groundSnap: true,
        animation: {
          activeClip: "Animation",
          speed: 1,
          loop: true,
          playing: true,
          crossfadeSec: 0.3,
          morphTargets: {},
          showSkeleton: false,
          // The pose must land on the exact frame each cut expects — scrub-safe direction.
          syncToTimeline: true,
          // Strip the clip's 17 m of authored travel; the camera does the moving here.
          rootMotion: "inPlace",
        },
        joints: [],
        physics: { type: "none", mass: 62, friction: 0.7, restitution: 0.05, shape: "capsule" },
        materialOverride: { style: "anime" },
        audio: { profile: "footsteps", volume: 0.35, pitch: 1, enabled: false },
        attachedVfx: "none",
      },
    ],
    cameras: [
      {
        id: "cam-wide",
        name: "لقطة واسعة — 3/4",
        position: [1.85, 1.38, 3.15],
        target: [0, 0.92, 0],
        fov: 36,
        lensMm: 28,
        shakeIntensity: 0,
        followEntityId: HERO,
      },
      {
        id: "cam-face",
        name: "دفع نحو الوجه (85mm)",
        position: [0.62, 1.6, 1.72],
        target: [0.04, 1.5, 0],
        fov: 21,
        lensMm: 85,
        shakeIntensity: 0,
        followEntityId: HERO,
      },
      {
        id: "cam-low",
        name: "زاوية منخفضة بطولية",
        position: [1.15, 0.42, 2.35],
        target: [0, 1.18, 0],
        fov: 31,
        lensMm: 35,
        shakeIntensity: 0.35,
        followEntityId: HERO,
      },
      {
        id: "cam-profile",
        name: "جانبي متوسط (50mm)",
        position: [3.5, 1.32, 0.5],
        target: [0, 1.02, 0],
        fov: 32,
        lensMm: 50,
        shakeIntensity: 0,
        followEntityId: HERO,
      },
      {
        id: "cam-over",
        name: "من خلف الكتف",
        position: [-0.52, 1.66, -1.28],
        target: [0.02, 1.42, 0.06],
        fov: 26,
        lensMm: 60,
        shakeIntensity: 0,
        followEntityId: HERO,
      },
      {
        id: "cam-hands",
        name: "تفاصيل اليدين",
        position: [0.78, 0.72, 1.32],
        target: [0.08, 0.92, 0],
        fov: 26,
        lensMm: 70,
        shakeIntensity: 0,
        followEntityId: HERO,
      },
    ],
    activeCameraId: "cam-wide",
    vfxEmitters: [
      {
        id: "vfx-floor-dust",
        name: "غبار الأرضية",
        type: "dust",
        position: [0, 0.05, -0.35],
        intensity: 0.35,
        active: true,
      },
    ],
    timeline: {
      durationSec: CLIP,
      fps: 24,
      loop: true,
      cameraCuts: [
        { id: "cut-1", time: 0, cameraId: "cam-wide", label: "افتتاحية", transitionSec: 0.9 },
        { id: "cut-2", time: 3.4, cameraId: "cam-face", label: "اقتراب الوجه", transitionSec: 0.75 },
        { id: "cut-3", time: 6.6, cameraId: "cam-low", label: "زاوية منخفضة", transitionSec: 0.05 },
        { id: "cut-4", time: 9.8, cameraId: "cam-profile", label: "جانبي", transitionSec: 0.7 },
        { id: "cut-5", time: 13.2, cameraId: "cam-over", label: "خلف الكتف", transitionSec: 0.8 },
        { id: "cut-6", time: 16.4, cameraId: "cam-hands", label: "اليدان", transitionSec: 0.6 },
      ],
      keyframes: [
        // Shot 1 — slow dolly in while the arm rises.
        { id: "k1", time: 0, targetType: "camera", targetId: "cam-wide", property: "position", value: [2.45, 1.5, 4.05], easing: "smooth" },
        { id: "k2", time: 3.4, targetType: "camera", targetId: "cam-wide", property: "position", value: [1.62, 1.34, 2.62], easing: "smooth" },
        { id: "k3", time: 0, targetType: "camera", targetId: "cam-wide", property: "fov", value: 40, easing: "smooth" },
        { id: "k4", time: 3.4, targetType: "camera", targetId: "cam-wide", property: "fov", value: 34, easing: "smooth" },
        { id: "k5", time: 0, targetType: "camera", targetId: "cam-wide", property: "target", value: [0, 0.9, 0], easing: "linear" },
        { id: "k6", time: 3.4, targetType: "camera", targetId: "cam-wide", property: "target", value: [0, 1.05, 0], easing: "linear" },
        // Shot 2 — push in on the face, breathing aim.
        { id: "k7", time: 3.4, targetType: "camera", targetId: "cam-face", property: "position", value: [0.78, 1.66, 2.05], easing: "smooth" },
        { id: "k8", time: 6.6, targetType: "camera", targetId: "cam-face", property: "position", value: [0.5, 1.57, 1.48], easing: "smooth" },
        { id: "k9", time: 3.4, targetType: "camera", targetId: "cam-face", property: "target", value: [0.06, 1.46, 0], easing: "smooth" },
        { id: "k10", time: 6.6, targetType: "camera", targetId: "cam-face", property: "target", value: [0.0, 1.54, 0], easing: "smooth" },
        // Shot 3 — low angle rises with the step; slight shake is authored on the camera.
        { id: "k11", time: 6.6, targetType: "camera", targetId: "cam-low", property: "position", value: [1.45, 0.36, 2.75], easing: "smooth" },
        { id: "k12", time: 9.8, targetType: "camera", targetId: "cam-low", property: "position", value: [0.9, 0.58, 2.0], easing: "smooth" },
        { id: "k13", time: 6.6, targetType: "camera", targetId: "cam-low", property: "target", value: [0, 1.1, 0], easing: "linear" },
        { id: "k14", time: 9.8, targetType: "camera", targetId: "cam-low", property: "target", value: [0, 1.3, 0], easing: "linear" },
        // Shot 4 — profile arc.
        { id: "k15", time: 9.8, targetType: "camera", targetId: "cam-profile", property: "position", value: [3.9, 1.4, 0.2], easing: "smooth" },
        { id: "k16", time: 13.2, targetType: "camera", targetId: "cam-profile", property: "position", value: [2.7, 1.24, 1.9], easing: "smooth" },
        { id: "k17", time: 9.8, targetType: "camera", targetId: "cam-profile", property: "fov", value: 33, easing: "smooth" },
        { id: "k18", time: 13.2, targetType: "camera", targetId: "cam-profile", property: "fov", value: 27, easing: "smooth" },
        // Shot 5 — over-the-shoulder drifts left.
        { id: "k19", time: 13.2, targetType: "camera", targetId: "cam-over", property: "position", value: [-0.72, 1.7, -1.62], easing: "smooth" },
        { id: "k20", time: 16.4, targetType: "camera", targetId: "cam-over", property: "position", value: [-0.36, 1.6, -1.2], easing: "smooth" },
        // Shot 6 — hands insert, slow settle to the final frame.
        { id: "k21", time: 16.4, targetType: "camera", targetId: "cam-hands", property: "position", value: [0.95, 0.8, 1.55], easing: "smooth" },
        { id: "k22", time: 19.8667, targetType: "camera", targetId: "cam-hands", property: "position", value: [0.62, 0.66, 1.1], easing: "smooth" },
        { id: "k23", time: 16.4, targetType: "camera", targetId: "cam-hands", property: "target", value: [0.12, 0.98, 0], easing: "linear" },
        { id: "k24", time: 19.8667, targetType: "camera", targetId: "cam-hands", property: "target", value: [0.02, 0.86, 0], easing: "linear" },
        // Light moves inside the sequence: the sun drops a touch, keeping the rim alive.
        { id: "k25", time: 0, targetType: "environment", targetId: "env", property: "sunElevation", value: 5.5, easing: "linear" },
        { id: "k26", time: 19.8667, targetType: "environment", targetId: "env", property: "sunElevation", value: 2.2, easing: "smooth" },
        // The actor also turns a quarter during the profile shot so the face catches the key.
        { id: "k27", time: 9.8, targetType: "entity", targetId: HERO, property: "rotation", value: [0, 0, 0], easing: "smooth" },
        { id: "k28", time: 13.2, targetType: "entity", targetId: HERO, property: "rotation", value: [0, 38, 0], easing: "smooth" },
      ],
      events: [
        {
          id: "ev-start",
          time: 0,
          type: "anim_switch",
          label: "تشغيل مقطع البطل",
          targetId: HERO,
          payload: { clip: "Animation", speed: 1 },
        },
        {
          id: "ev-impact",
          time: 6.6,
          type: "camera_shake",
          label: "اهتزاز القطع الحاد",
          payload: { intensity: 0.5, duration: 0.45 },
        },
        {
          id: "ev-dust",
          time: 6.9,
          type: "vfx_dust",
          label: "غبار الخطوة",
          position: [0, 0.06, -0.2],
          payload: { intensity: 0.8 },
        },
        {
          id: "ev-sparks",
          time: 13.4,
          type: "vfx_sparks",
          label: "شرارة تعبيرية",
          position: [0.35, 1.15, 0.25],
          payload: { intensity: 0.6 },
        },
        {
          id: "ev-cue",
          time: 16.4,
          type: "audio_cue",
          label: "التقاط النفَس الأخير",
          targetId: HERO,
          payload: { profile: "footsteps", volume: 0.4 },
        },
      ],
    },
  };
}
