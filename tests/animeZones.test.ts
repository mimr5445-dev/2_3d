import test from "node:test";
import assert from "node:assert/strict";
import { zoneFromBone } from "../src/engine/animeLook";

/**
 * The 31-bone Prisma3D rig has names that are substrings of each other, and an earlier version
 * of this chain put the generic `/head|skull|top|jaw/` and `/neck|collar|shoulder/` arms ahead of
 * the specific limb arms. Nothing threw — 15,106 vertices simply got the wrong colour band, and
 * the cel look read as a washed-out grey figure. These are the exact pairs that made it wrong.
 */
test("compound names must not fall into the generic torso/head arms", () => {
  // "leftShoulder" contains "shoulder"; "leftUpperArm" must NOT be read as a shoulder
  assert.equal(zoneFromBone("leftShoulder", 0.8), "garment");
  assert.equal(zoneFromBone("leftUpperArm", 0.8), "garmentShade");
  assert.equal(zoneFromBone("rightForearm", 0.7), "garmentShade");
  // twist bones ride their limb, never the torso
  assert.equal(zoneFromBone("leftForearmTwist", 0.6), "garmentShade");
  assert.equal(zoneFromBone("rightThighTwist", 0.3), "garmentShade");
});

test("hands and feet outrank everything (gear = gloves/boots)", () => {
  assert.equal(zoneFromBone("leftHand", 0.75), "gear");
  assert.equal(zoneFromBone("leftFootToe", 0.05), "gear");
  assert.equal(zoneFromBone("rightFootTip", 0.02), "gear");
  // "leftFootToe" also matches the leg arm (/leg|foot/); the earlier gear rule must win
  assert.notEqual(zoneFromBone("leftFootToe", 0.05), "garmentShade");
});

test("head splits hair vs skin by height, not by name", () => {
  assert.equal(zoneFromBone("head", 0.95), "hair", "crown of the head is hair");
  assert.equal(zoneFromBone("head", 0.7), "skin", "cheek is skin");
  assert.equal(zoneFromBone("jaw", 0.99), "hair", "a jaw vertex up at the crown still reads as the cap");
  assert.equal(zoneFromBone("top", 0.1), "hair", "the top bone is the hair cap wherever it sits");
});

test("neck is skin and is not swallowed by the head arm", () => {
  assert.equal(zoneFromBone("neck", 0.85), "skin");
  assert.equal(zoneFromBone("collar", 0.9), "skin");
});

test("torso family is garment, legs are the shaded tone", () => {
  for (const n of ["chest", "waist", "hip", "spine_01", "pelvis"]) {
    assert.equal(zoneFromBone(n, 0.6), "garment", n);
  }
  for (const n of ["leftThigh", "rightCalf", "leftKnee"]) {
    assert.equal(zoneFromBone(n, 0.3), "garmentShade", n);
  }
});

test("unrecognised bones return null so the caller can fall back to height", () => {
  assert.equal(zoneFromBone("geometries_1", 0.5), null);
  assert.equal(zoneFromBone("", 0.5), null);
  assert.equal(zoneFromBone("RootMotion", 0.5), null);
});

test("matching is case-insensitive", () => {
  assert.equal(zoneFromBone("LeftHand", 0.7), "gear");
  assert.equal(zoneFromBone("HEAD", 0.95), "hair");
});
