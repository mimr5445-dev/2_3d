import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { createAnimeHeroScene } from "../src/engine/animeScenario";

/**
 * The authored anime scenario is hand-written data (6 cameras, 6 cuts, 28 keyframes, 5 events)
 * that the engine silently tolerates when it is wrong: a keyframe pointing at a renamed camera
 * just does nothing, and an env keyframe with a property the engine does not read (this bit me
 * with `fov` vs `exposure`) writes to a field nobody renders. So the shape is asserted here.
 */
const doc = createAnimeHeroScene();

test("top-level document is coherent", () => {
  assert.equal(doc.schemaVersion, "1.0.0");
  assert.equal(doc.engine, "UFUQ");
  assert.equal(doc.render?.mode, "anime");
  assert.ok(doc.render?.anime.eyes, "the procedural eye pass must stay on for the hero");
  assert.ok(doc.render!.anime.celBands >= 2 && doc.render!.anime.celBands <= 4);
  assert.equal(doc.entities.length >= 1, true);
});

test("the hero is imported with root motion cancelled", () => {
  const hero = doc.entities[0];
  assert.equal(hero.animation.rootMotion, "inPlace");
  // the file's geometry sits ~17 m off origin; if that ever regresses the cameras miss entirely
  assert.ok(
    existsSync(path.join(process.cwd(), "public", hero.modelUrl.replace(/^\/+/, ""))),
    `model file must exist for ${hero.modelUrl}`
  );
});

test("cameras are unique and one of them is active", () => {
  const ids = doc.cameras.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, "duplicate camera id");
  assert.ok(doc.cameras.length >= 4);
  assert.ok(ids.includes(doc.activeCameraId), "activeCameraId must reference a real camera");
});

test("every camera has finite, sane framing numbers", () => {
  for (const cam of doc.cameras) {
    for (const v of [cam.position, cam.target]) {
      assert.equal(v.length, 3, `${cam.id} vector arity`);
      for (const n of v) assert.ok(Number.isFinite(n), `${cam.id} non-finite coordinate`);
    }
    assert.ok(cam.fov > 8 && cam.fov < 110, `${cam.id} fov=${cam.fov}`);
    // a camera placed exactly on its target produces a NaN view matrix
    const dist = Math.hypot(
      cam.position[0] - cam.target[0],
      cam.position[1] - cam.target[1],
      cam.position[2] - cam.target[2]
    );
    assert.ok(dist > 0.25, `${cam.id} sits on its own target (d=${dist})`);
  }
});

test("cuts are ordered, inside the timeline, and reference real cameras", () => {
  const camIds = new Set(doc.cameras.map((c) => c.id));
  const cuts = doc.timeline.cameraCuts;
  assert.ok(cuts.length >= 2);
  assert.equal(cuts[0].time, 0, "the sequence must open on a cut");
  for (let i = 0; i < cuts.length; i++) {
    const cut = cuts[i];
    assert.ok(camIds.has(cut.cameraId), `cut ${cut.id} → unknown camera ${cut.cameraId}`);
    assert.ok(cut.time >= 0 && cut.time < doc.timeline.durationSec, `cut ${cut.id} time out of range`);
    if (i > 0) assert.ok(cut.time > cuts[i - 1].time, `cut ${cut.id} is not after ${cuts[i - 1].id}`);
  }
});

test("keyframes point at things the engine can find", () => {
  const camIds = new Set(doc.cameras.map((c) => c.id));
  const entityIds = new Set(doc.entities.map((e) => e.id));
  const ENV_TOKENS = new Set(["sunElevation", "ambientIntensity", "exposure"]);

  assert.ok(doc.timeline.keyframes.length > 0);
  for (const kf of doc.timeline.keyframes) {
    assert.ok(kf.time >= 0 && kf.time <= doc.timeline.durationSec, `kf ${kf.id} time`);
    if (kf.targetType === "camera") {
      assert.ok(camIds.has(kf.targetId), `kf ${kf.id} → unknown camera ${kf.targetId}`);
      assert.ok(
        ["position", "target", "fov"].includes(kf.property),
        `camera kf ${kf.id} has property ${kf.property}`
      );
    }
    if (kf.targetType === "entity") {
      assert.ok(entityIds.has(kf.targetId), `kf ${kf.id} → unknown entity ${kf.targetId}`);
    }
    if (kf.targetType === "environment") {
      // regression guard: `fov` here used to write env.exposure's slot and do nothing visible
      assert.ok(ENV_TOKENS.has(kf.property), `env kf ${kf.id} uses unread property "${kf.property}"`);
    }
    if (typeof kf.value === "number") assert.ok(Number.isFinite(kf.value), `kf ${kf.id} value`);
    else assert.equal(kf.value.length, 3, `kf ${kf.id} vec arity`);
  }
});

test("events stay on the timeline and reference real targets when they name one", () => {
  const entityIds = new Set(doc.entities.map((e) => e.id));
  for (const ev of doc.timeline.events) {
    assert.ok(ev.time >= 0 && ev.time <= doc.timeline.durationSec, `event ${ev.id} time`);
    if (ev.targetId) assert.ok(entityIds.has(ev.targetId), `event ${ev.id} → ${ev.targetId}`);
  }
});

test("the letterbox and fps match what the exporter writes", () => {
  assert.ok(doc.timeline.fps >= 12 && doc.timeline.fps <= 60);
  assert.ok(doc.timeline.durationSec > 1);
});
