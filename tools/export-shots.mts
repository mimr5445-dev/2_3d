import { writeFileSync } from "node:fs";
import { createAnimeHeroScene } from "../src/engine/animeScenario.js";

/**
 * Dump the scenario's camera plan to JSON so the CPU proof-renderer can draw the *same*
 * six shots the engine will, instead of an arbitrary orbit. Verifies the preset is well
 * formed at the same time (it must survive a real structuredClone + JSON round trip).
 *   npx tsx tools/export-shots.mts [out.json]
 */
const doc = createAnimeHeroScene();
const cutTime = new Map(doc.timeline.cameraCuts.map((c) => [c.cameraId, c.time]));
const shots = doc.cameras.map((cam) => ({
  id: cam.id,
  name: cam.name,
  time: cutTime.get(cam.id) ?? 0,
  position: cam.position,
  target: cam.target,
  fov: cam.fov,
  lensMm: cam.lensMm,
}));

const payload = {
  durationSec: doc.timeline.durationSec,
  fps: doc.timeline.fps,
  renderMode: doc.render?.mode ?? "pbr",
  celBands: doc.render?.anime.celBands,
  outlineWidth: doc.render?.anime.outlineWidth,
  letterbox: doc.render?.postFx.letterbox,
  entity: {
    id: doc.entities[0].id,
    modelUrl: doc.entities[0].modelUrl,
    clip: doc.entities[0].animation.activeClip,
    syncToTimeline: doc.entities[0].animation.syncToTimeline,
    rootMotion: doc.entities[0].animation.rootMotion,
    targetSizeM: doc.entities[0].targetSizeM,
  },
  cuts: doc.timeline.cameraCuts.map((c) => ({ id: c.id, time: c.time, cameraId: c.cameraId, label: c.label, transitionSec: c.transitionSec })),
  keyframeCount: doc.timeline.keyframes.length,
  eventCount: doc.timeline.events.length,
  shots,
};

const out = process.argv[2] ?? "output/shots.json";
writeFileSync(out, JSON.stringify(payload, null, 2));
console.log(`wrote ${out}: ${shots.length} shots, ${payload.keyframeCount} keyframes, ${payload.eventCount} events, ${payload.durationSec}s @ ${payload.fps}fps`);
for (const s of shots) {
  console.log(`  ${String(s.time).padStart(6)}s  ${s.name}  pos=[${s.position.map((v) => v.toFixed(2))}] fov=${s.fov} (${s.lensMm}mm)`);
}
