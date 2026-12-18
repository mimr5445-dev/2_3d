import assert from "node:assert/strict";
import test from "node:test";
import { createDemoProjects } from "../src/engine/demoData";

test("Android and web seeds share the exact flagship scene identities", () => {
  const projects = createDemoProjects();
  assert.deepEqual(
    projects.map((project) => project.id),
    [
      "proj-neom-ops",
      "proj-coastal-dawn",
      "proj-tokyo-twilight",
      "proj-anime-hero",
    ]
  );
  for (const project of projects) {
    assert.equal(project.sceneData.engine, "UFUQ");
    assert.ok(project.sceneData.entities.length > 0);
    assert.ok(project.sceneData.cameras.length > 0);
  }
  assert.notEqual(projects[0].sceneData, createDemoProjects()[0].sceneData);
});
