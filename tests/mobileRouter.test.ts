import assert from "node:assert/strict";
import test from "node:test";
import { mobileRouteKey, parseMobileRoute } from "../mobile/src/router";

test("Android hash routes keep studio ids and globe state", () => {
  assert.deepEqual(parseMobileRoute("#/studio/proj-neom-ops?view=globe"), {
    name: "studio",
    id: "proj-neom-ops",
    view: "globe",
  });
  assert.deepEqual(parseMobileRoute("#/studio/proj-anime-hero"), {
    name: "studio",
    id: "proj-anime-hero",
    view: "scene",
  });
  assert.deepEqual(parseMobileRoute("#/"), { name: "hub" });
  assert.deepEqual(parseMobileRoute("#/updates"), { name: "updates" });
  assert.equal(mobileRouteKey(parseMobileRoute("#/updates")), "updates");
  assert.equal(
    mobileRouteKey(parseMobileRoute("#/studio/proj-neom-ops?view=globe")),
    "studio:proj-neom-ops:globe"
  );
});
