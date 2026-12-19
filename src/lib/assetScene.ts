import { suggestionsToJoints } from "@/engine/assetAnalyzer";
import type { AssetRecord, SceneEntity } from "@/engine/types";

/** Create a scene entity from any vault asset, including editor-generated GLBs. */
export function createEntityFromAsset(asset: AssetRecord, count: number): SceneEntity {
  const angle = (count * 1.15) % (Math.PI * 2);
  const radius = count === 0 ? 0 : 2.8 + (count % 3) * 1.8;
  const isAir = asset.category === "aircraft" && /drone/i.test(asset.modelUrl + asset.name);
  const position: SceneEntity["position"] = [
    Number((Math.cos(angle) * radius).toFixed(2)),
    isAir ? 3.2 : 0,
    Number((Math.sin(angle) * radius).toFixed(2)),
  ];
  const defaultClip = asset.metadata.animations[0] ?? null;
  const morphTargets: Record<string, number> = {};
  for (const morph of asset.metadata.morphTargets) morphTargets[morph] = 0;

  return {
    id: `ent-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: asset.nameAr,
    assetId: asset.id,
    modelUrl: asset.modelUrl,
    category: asset.category,
    position,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    targetSizeM: asset.metadata.defaultSizeM || 2,
    visible: true,
    groundSnap: !isAir,
    animation: {
      activeClip: defaultClip,
      speed: 1,
      loop: true,
      playing: Boolean(defaultClip),
      crossfadeSec: 0.3,
      morphTargets,
      showSkeleton: false,
    },
    joints: suggestionsToJoints(
      asset.metadata.detectedJoints,
      asset.category === "aircraft"
    ),
    physics: {
      type: asset.category === "environment" ? "static" : "kinematic",
      mass:
        asset.category === "vehicle"
          ? 1400
          : asset.category === "character"
            ? 75
            : 25,
      friction: 0.7,
      restitution: 0.15,
      shape: asset.category === "character" ? "capsule" : "box",
    },
    audio: {
      profile:
        asset.category === "vehicle"
          ? "engine"
          : asset.category === "aircraft"
            ? isAir
              ? "rotor"
              : "propeller"
            : asset.category === "character"
              ? "footsteps"
              : "none",
      volume: 0.4,
      pitch: 1,
      enabled: true,
    },
    attachedVfx: "none",
  };
}
