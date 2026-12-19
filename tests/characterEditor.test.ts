import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  CHARACTER_PRESETS,
  DEFAULT_CHARACTER,
  normalizeCharacterConfig,
} from "../src/engine/character";
import {
  createCharacterModel,
  exportCharacterGlb,
} from "../src/engine/characterModel";
import { parseGlbBuffer } from "../src/engine/assetAnalyzer";
import { GENERATED_CHARACTER_ASSETS } from "../src/engine/generatedCharacters";

test("character settings are bounded and malformed colors fall back safely", () => {
  const normalized = normalizeCharacterConfig({
    name: "  اختبار  ",
    height: 99,
    build: -4,
    armAngle: 99,
    legAngle: -99,
    primaryColor: "not-a-color",
    accessories: { cape: true, visor: "yes" },
  });
  assert.equal(normalized.name, "اختبار");
  assert.equal(normalized.height, 2.4);
  assert.equal(normalized.build, 0.7);
  assert.equal(normalized.armAngle, 60);
  assert.equal(normalized.legAngle, -45);
  assert.equal(normalized.primaryColor, DEFAULT_CHARACTER.primaryColor);
  assert.equal(normalized.accessories.cape, true);
  assert.equal(normalized.accessories.visor, false);
});

test("the editor model has editable named joints and three animation clips", () => {
  const model = createCharacterModel({
    ...DEFAULT_CHARACTER,
    armAngle: 20,
    legAngle: 10,
    accessories: { visor: true, cape: true, backpack: true, antenna: true },
  });
  const names: string[] = [];
  model.root.traverse((object) => names.push(object.name));
  for (const name of [
    "CharacterRoot",
    "Hips",
    "Torso",
    "Head",
    "LeftArm",
    "RightArm",
    "LeftLeg",
    "RightLeg",
    "Cape",
    "Backpack",
    "Antenna",
    "Visor",
  ]) {
    assert.ok(names.includes(name), `missing ${name}`);
  }
  const leftArm = model.root.getObjectByName("LeftArm") as THREE.Group;
  const leftLeg = model.root.getObjectByName("LeftLeg") as THREE.Group;
  assert.ok(Math.abs(leftArm.rotation.x - THREE.MathUtils.degToRad(20)) < 0.001);
  assert.ok(Math.abs(leftLeg.rotation.x - THREE.MathUtils.degToRad(10)) < 0.001);
  assert.deepEqual(
    model.animations.map((clip) => clip.name),
    ["Idle", "Walk", "Wave"]
  );
  const bounds = new THREE.Box3().setFromObject(model.root);
  assert.ok(Math.abs(bounds.getSize(new THREE.Vector3()).y - DEFAULT_CHARACTER.height) < 0.02);
  assert.ok(Math.abs(bounds.min.y) < 0.02, "feet should sit on the ground");
});

test("GLB export contains animation data and no external buffer URI", async () => {
  const bytes = await exportCharacterGlb(CHARACTER_PRESETS[0]);
  assert.equal(Buffer.from(bytes.slice(0, 4)).toString("ascii"), "glTF");
  const view = new DataView(bytes);
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(
    new TextDecoder().decode(new Uint8Array(bytes, 20, jsonLength))
  ) as { buffers?: Array<{ uri?: string }>; images?: Array<{ uri?: string }> };
  assert.equal(json.buffers?.[0]?.uri, undefined);
  assert.equal(json.images?.[0]?.uri, undefined);
  const analysis = parseGlbBuffer(new Uint8Array(bytes), "editor-test.glb");
  assert.deepEqual(analysis.animations, ["Idle", "Walk", "Wave"]);
  assert.ok(analysis.keyframeCount && analysis.keyframeCount > 0);
  assert.ok(analysis.sampleNodes.includes("LeftArm"));
  assert.ok(analysis.sampleNodes.includes("RightLeg"));
  assert.equal(analysis.defaultSizeM, CHARACTER_PRESETS[0].height);
  assert.deepEqual(
    analysis.detectedJoints.map((joint) => joint.nodeName),
    ["LeftArm", "RightArm", "LeftLeg", "RightLeg"]
  );
  const loaded = await new GLTFLoader().parseAsync(bytes, "");
  assert.deepEqual(
    loaded.animations.map((clip) => clip.name),
    ["Idle", "Walk", "Wave"]
  );
  assert.ok(
    loaded.animations
      .find((clip) => clip.name === "Walk")
      ?.tracks.some((track) => track.name === "LeftLeg.quaternion")
  );
});

test("all shipped character GLBs are readable and carry the editor clips", () => {
  assert.equal(GENERATED_CHARACTER_ASSETS.length, 3);
  for (const asset of GENERATED_CHARACTER_ASSETS) {
    const file = path.join(process.cwd(), "public", asset.modelUrl);
    const bytes = new Uint8Array(readFileSync(file));
    const analysis = parseGlbBuffer(bytes, asset.modelUrl);
    assert.deepEqual(analysis.animations, ["Idle", "Walk", "Wave"], asset.id);
    assert.ok(analysis.triangleEstimate > 0, asset.id);
    assert.equal(asset.metadata.defaultSizeM > 0, true, asset.id);
  }
});
