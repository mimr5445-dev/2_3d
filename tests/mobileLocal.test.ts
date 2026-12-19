import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/**
 * Exercise the same REST-shaped adapter used by the unchanged studio UI. The
 * browser globals are deliberately small fakes; IndexedDB falls back to its
 * in-memory implementation under Node.
 */
test("Android local adapter preserves projects, assets and render artifacts", async () => {
  const values = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() {
      return values.size;
    },
  } as Storage;
  Object.assign(globalThis, {
    window: {
      localStorage,
      location: { href: "https://localhost/", origin: "https://localhost" },
      setTimeout,
    },
  });

  const { handleLocalApiRequest } = await import("../mobile/src/localApi");
  const call = (path: string, init?: RequestInit) =>
    handleLocalApiRequest(new URL(path, "https://localhost"), init);

  const initial = await call("/api/projects");
  assert.equal(initial.status, 200);
  const initialBody = (await initial.json()) as { projects: Array<{ id: string }> };
  assert.equal(initialBody.projects.length, 4);
  assert.ok(initialBody.projects.some((project) => project.id === "proj-neom-ops"));

  const createdResponse = await call("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "مشروع الاختبار", biome: "desert" }),
  });
  assert.equal(createdResponse.status, 201);
  const created = (await createdResponse.json()) as { project: { id: string } };
  const projectId = created.project.id;

  const patched = await call(`/api/projects/${projectId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "مشروع الاختبار المحفوظ" }),
  });
  assert.equal(patched.status, 200);
  const patchedBody = (await patched.json()) as { project: { title: string } };
  assert.equal(patchedBody.project.title, "مشروع الاختبار المحفوظ");

  const exported = await call(`/api/projects/${projectId}/export`);
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get("content-disposition") ?? "", /ufuq\.json/);
  const bundle = (await exported.json()) as { format: string; scene: unknown };
  assert.equal(bundle.format, "ufuq-project-bundle");
  assert.ok(bundle.scene);

  const importedResponse = await call("/api/projects/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bundle }),
  });
  assert.equal(importedResponse.status, 201);
  const imported = (await importedResponse.json()) as {
    project: {
      id: string;
      title: string;
      sceneData: unknown;
    };
  };
  assert.notEqual(imported.project.id, projectId);
  assert.equal(imported.project.title, "مشروع الاختبار المحفوظ");
  assert.deepEqual(imported.project.sceneData, bundle.scene);

  const invalidImport = await call("/api/projects/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bundle: { format: "not-ufuq" } }),
  });
  assert.equal(invalidImport.status, 400);

  const renderResponse = await call("/api/renders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectId,
      title: "لقطة اختبار",
      format: "png",
      fileSizeKb: 1,
    }),
  });
  assert.equal(renderResponse.status, 201);
  const render = (await renderResponse.json()) as { render: { id: string } };
  const renderId = render.render.id;
  const uploadedRender = await call(`/api/renders/${renderId}/file?ext=png`, {
    method: "PUT",
    headers: { "Content-Type": "image/png" },
    body: new Blob(["png-test"], { type: "image/png" }),
  });
  assert.equal(uploadedRender.status, 200);
  const uploadedBody = (await uploadedRender.json()) as {
    render: { artifactReady: boolean; objectKey: string };
  };
  assert.equal(uploadedBody.render.artifactReady, true);
  assert.ok(uploadedBody.render.objectKey.endsWith(".png"));
  const renderBytes = await call(`/api/renders/${renderId}/file`);
  assert.equal(await renderBytes.text(), "png-test");

  const modelBytes = readFileSync(new URL("../public/models/robot.glb", import.meta.url));
  const form = new FormData();
  form.append(
    "file",
    new File([modelBytes], "robot-test.glb", { type: "model/gltf-binary" })
  );
  const assetResponse = await call("/api/assets/upload", { method: "POST", body: form });
  assert.equal(assetResponse.status, 201);
  const asset = (await assetResponse.json()) as { asset: { id: string; modelUrl: string } };
  const assetBytes = await call(asset.asset.modelUrl);
  assert.equal(assetBytes.status, 200);
  assert.ok((await assetBytes.arrayBuffer()).byteLength > 20);

  const deleted = await call(`/api/projects/${projectId}`, { method: "DELETE" });
  assert.equal(deleted.status, 200);
  assert.equal((await call(`/api/projects/${projectId}`)).status, 404);
});
