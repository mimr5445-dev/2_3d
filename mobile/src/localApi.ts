import { parseGlbBuffer } from "@/engine/assetAnalyzer";
import { safeThumbnailUrl, sceneDocumentSchema } from "@/lib/validation";
import type {
  AssetCategory,
  AssetRecord,
  GeoRegionRecord,
  ProjectRecord,
  RenderJobRecord,
} from "@/engine/types";
import { deleteBlob, getBlob, putBlob } from "./blobStore";
import {
  addAsset,
  addRegion,
  addRender,
  createProject,
  deleteAsset,
  deleteProject,
  deleteRegion,
  duplicateProject,
  getAssets,
  getMobileSnapshot,
  getMobileState,
  getProject,
  getRegions,
  getRenders,
  getRender,
  initializeMobileState,
  projectSummary,
  updateProject,
  updateRender,
  type MobileState,
  type NewProjectInput,
} from "./localStore";

const MAX_ASSET_BYTES = 25 * 1024 * 1024;
const VALID_CATEGORIES: AssetCategory[] = [
  "character",
  "vehicle",
  "aircraft",
  "robot",
  "prop",
  "environment",
];

let installed = false;
let initialized = false;
let originalFetch: typeof fetch | null = null;
const renderUrls = new Map<string, string>();

function assetKey(id: string): string {
  return `asset:${id}`;
}

function renderKey(id: string): string {
  return `render:${id}`;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function error(message: string, status = 400): Response {
  return json({ error: message }, status);
}

function header(init: RequestInit | undefined, name: string): string {
  return new Headers(init?.headers).get(name) ?? "";
}

async function jsonBody(body: BodyInit | null | undefined): Promise<Record<string, unknown>> {
  if (typeof body === "string") return JSON.parse(body) as Record<string, unknown>;
  if (body instanceof Blob) {
    return JSON.parse(await body.text()) as Record<string, unknown>;
  }
  return {};
}

function stringValue(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function blobFromBody(body: BodyInit | null | undefined, mime: string): Blob | null {
  if (body instanceof Blob) return body;
  if (typeof body === "string") return new Blob([body], { type: mime });
  if (body instanceof ArrayBuffer) return new Blob([body], { type: mime });
  if (ArrayBuffer.isView(body)) {
    return new Blob([body], { type: mime });
  }
  return null;
}

function objectUrl(blob: Blob): string | null {
  return typeof URL.createObjectURL === "function" ? URL.createObjectURL(blob) : null;
}

async function refreshRenderUrls(): Promise<void> {
  for (const render of getMobileState().renders) {
    if (!render.objectKey) continue;
    const blob = await getBlob(renderKey(render.id));
    if (!blob) continue;
    const url = objectUrl(blob);
    if (url) renderUrls.set(render.id, url);
  }
}

async function initialize(): Promise<void> {
  if (initialized) return;
  initializeMobileState();
  await refreshRenderUrls();
  initialized = true;
}

/** Snapshot used by the standalone React entry, with durable render URLs restored. */
export async function getMobileSnapshotWithArtifacts(): Promise<MobileState> {
  await initialize();
  const snapshot = getMobileSnapshot();
  snapshot.renders = snapshot.renders.map((render) => {
    const url = render.objectKey ? renderUrls.get(render.id) : undefined;
    return {
      ...render,
      fileUrl: url ?? null,
      artifactReady: Boolean(url),
    };
  });
  return snapshot;
}

function projectExport(project: ProjectRecord): Record<string, unknown> {
  return {
    format: "ufuq-project-bundle",
    schemaVersion: "1.0.0",
    exportedAt: new Date().toISOString(),
    compatibleTargets: ["web-studio", "android-companion-v1", "desktop-runtime"],
    project: {
      id: project.id,
      slug: project.slug,
      title: project.title,
      description: project.description,
      biome: project.biome,
      locationName: project.locationName,
      coordinates: { lat: project.latitude, lon: project.longitude },
      durationSec: project.durationSec,
      fps: project.fps,
      thumbnailUrl: project.thumbnailUrl,
    },
    scene: project.sceneData,
  };
}

/**
 * Import the portable bundle produced by the web Studio and the mobile export
 * endpoint. The imported scene gets a fresh project id so existing work is
 * never overwritten, while all scene entities, cameras and timeline data survive.
 */
function importProjectBundle(value: unknown): ProjectRecord | null {
  if (!value || typeof value !== "object") return null;
  const bundle = value as {
    format?: unknown;
    project?: unknown;
    scene?: unknown;
  };
  if (bundle.format !== "ufuq-project-bundle" || !bundle.scene) return null;
  const scene = bundle.scene as Record<string, unknown>;
  if (!Array.isArray(scene.entities) || !Array.isArray(scene.cameras)) return null;
  const parsed = sceneDocumentSchema.safeParse(scene);
  if (!parsed.success) return null;

  const source =
    bundle.project && typeof bundle.project === "object"
      ? (bundle.project as Record<string, unknown>)
      : {};
  const thumbnail = safeThumbnailUrl.safeParse(source.thumbnailUrl);
  const project = createProject({
    title: stringValue(source.title, "مشروع مستورد").trim() || "مشروع مستورد",
    description: stringValue(source.description).trim(),
    biome: parsed.data.environment.biome,
    locationName:
      stringValue(source.locationName, parsed.data.geo.locationName).trim() ||
      parsed.data.geo.locationName,
    latitude: parsed.data.geo.latitude,
    longitude: parsed.data.geo.longitude,
    durationSec: parsed.data.timeline.durationSec,
    fps: parsed.data.timeline.fps,
    thumbnailUrl: thumbnail.success ? thumbnail.data : undefined,
  });
  return updateProject(project.id, {
    sceneData: parsed.data as unknown as ProjectRecord["sceneData"],
  });
}

function engineManifest(): Record<string, unknown> {
  return {
    engine: "UFUQ Engine",
    engineAr: "محرك أُفُق للمحاكاة ثلاثية الأبعاد والإنتاج السينمائي",
    version: "1.0.0",
    schemaVersion: "1.0.0",
    portableBundleExtension: ".ufuq.json",
    supportedAssetFormats: [".glb", ".gltf"],
    supportedCompression: ["KHR_draco_mesh_compression"],
    subsystems: [
      "webgl2-pbr-renderer",
      "skeletal-animation-mixer",
      "morph-target-facial-rig",
      "mechanical-joint-controller",
      "cannon-es-rigid-body-physics",
      "unified-event-bus",
      "web-audio-3d-spatializer",
      "particle-weather-vfx",
      "geospatial-3d-globe",
      "multi-camera-timeline-sequencer",
      "smart-asset-analyzer",
      "ai-cinematic-director",
      "mediarecorder-video-exporter",
    ],
    androidCompanion: {
      ready: true,
      protocol: "Local REST-compatible JSON + (.ufuq.json)",
      storage: "IndexedDB + localStorage",
    },
  };
}

async function handleProjects(
  segments: string[],
  method: string,
  init: RequestInit | undefined,
  url: URL
): Promise<Response> {
  const id = segments[2];
  const action = segments[3];
  if (segments.length === 2) {
    if (method === "GET") {
      const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();
      const biome = url.searchParams.get("biome");
      const projects = getMobileState().projects.filter((project) => {
        const matchesSearch =
          !search ||
          `${project.title} ${project.locationName} ${project.description}`
            .toLowerCase()
            .includes(search);
        return matchesSearch && (!biome || project.biome === biome);
      });
      return json({ projects: projects.map(projectSummary) });
    }
    if (method === "POST") {
      const body = await jsonBody(init?.body);
      const title = stringValue(body.title).trim();
      if (title.length < 2 || title.length > 120) {
        return error("بيانات المشروع غير صالحة");
      }
      const project = createProject({
        title,
        description: stringValue(body.description).trim(),
        biome: body.biome as NewProjectInput["biome"],
        locationName: stringValue(body.locationName, "وادي نيوم").trim() || "وادي نيوم",
        latitude: numberValue(body.latitude, 28.2),
        longitude: numberValue(body.longitude, 35.1),
        durationSec: numberValue(body.durationSec, 20),
        fps: numberValue(body.fps, 30),
        thumbnailUrl: stringValue(body.thumbnailUrl) || undefined,
      });
      return json({ project }, 201);
    }
    return error("طريقة الطلب غير مدعومة", 405);
  }

  if (segments.length === 3 && id === "import" && method === "POST") {
    const body = await jsonBody(init?.body);
    const project = importProjectBundle(body.bundle ?? body);
    return project
      ? json({ project }, 201)
      : error("حزمة المشروع غير صالحة أو غير متوافقة", 400);
  }

  if (!id) return error("المشروع غير موجود", 404);
  if (action === "duplicate" && method === "POST") {
    const project = duplicateProject(id);
    return project ? json({ project }, 201) : error("المشروع غير موجود", 404);
  }
  if (action === "export" && method === "GET") {
    const project = getProject(id);
    if (!project) return error("المشروع غير موجود", 404);
    return new Response(JSON.stringify(projectExport(project), null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${project.slug}.ufuq.json"`,
      },
    });
  }
  if (method === "GET") {
    const project = getProject(id);
    return project ? json({ project }) : error("المشروع غير موجود", 404);
  }
  if (method === "PATCH") {
    const body = await jsonBody(init?.body);
    const project = updateProject(id, {
      ...(body.title !== undefined ? { title: stringValue(body.title).trim() } : {}),
      ...(body.description !== undefined
        ? { description: stringValue(body.description).trim() }
        : {}),
      ...(body.biome !== undefined ? { biome: body.biome as ProjectRecord["biome"] } : {}),
      ...(body.locationName !== undefined
        ? { locationName: stringValue(body.locationName).trim() }
        : {}),
      ...(body.latitude !== undefined ? { latitude: numberValue(body.latitude, 28.2) } : {}),
      ...(body.longitude !== undefined ? { longitude: numberValue(body.longitude, 35.1) } : {}),
      ...(body.durationSec !== undefined
        ? { durationSec: numberValue(body.durationSec, 20) }
        : {}),
      ...(body.fps !== undefined ? { fps: numberValue(body.fps, 30) } : {}),
      ...(body.thumbnailUrl !== undefined
        ? { thumbnailUrl: stringValue(body.thumbnailUrl) }
        : {}),
      ...(body.sceneData !== undefined
        ? { sceneData: body.sceneData as ProjectRecord["sceneData"] }
        : {}),
    });
    return project ? json({ project }) : error("المشروع غير موجود", 404);
  }
  if (method === "DELETE") {
    const rendersToDelete = getRenders(id);
    if (!deleteProject(id)) return error("المشروع غير موجود", 404);
    for (const render of rendersToDelete) {
      await deleteBlob(renderKey(render.id));
      const url = renderUrls.get(render.id);
      if (url) {
        URL.revokeObjectURL(url);
        renderUrls.delete(render.id);
      }
    }
    return json({ ok: true, id });
  }
  return error("طريقة الطلب غير مدعومة", 405);
}

async function handleAssets(
  segments: string[],
  method: string,
  init: RequestInit | undefined,
  url: URL
): Promise<Response> {
  const id = segments[2];
  const file = segments[3];
  if (segments.length === 2 && method === "GET") {
    const category = url.searchParams.get("category") as AssetCategory | null;
    const assets = getAssets().filter(
      (asset) =>
        !category || !VALID_CATEGORIES.includes(category) || asset.category === category
    );
    return json({ assets });
  }
  if (segments.length === 3 && id === "upload" && method === "POST") {
    if (!(init?.body instanceof FormData)) return error("يرجى إرفاق ملف GLB أو GLTF");
    const fileValue = init.body.get("file");
    if (!fileValue || typeof fileValue === "string") {
      return error("يرجى إرفاق ملف نموذج ثلاثي الأبعاد بصيغة GLB أو GLTF");
    }
    const uploaded = fileValue as File;
    const extension = uploaded.name.toLowerCase().match(/\.(glb|gltf)$/)?.[1];
    if (!extension) return error("الصيغ المدعومة فقط: .glb و .gltf");
    if (uploaded.size === 0 || uploaded.size > MAX_ASSET_BYTES) {
      return error("حجم الملف يجب أن يكون بين 1 بايت و 25 ميجابايت");
    }
    let analysis;
    try {
      analysis = parseGlbBuffer(new Uint8Array(await uploaded.arrayBuffer()), uploaded.name);
    } catch (parseError) {
      return error(parseError instanceof Error ? parseError.message : "تعذّر تحليل النموذج");
    }
    const assetId = `asset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    await putBlob(assetKey(assetId), uploaded);
    const baseName = uploaded.name
      .replace(/\.(glb|gltf)$/i, "")
      .replace(/[_-]+/g, " ")
      .trim();
    const requestedCategory = String(init.body.get("category") ?? "") as AssetCategory;
    const asset: AssetRecord = {
      id: assetId,
      name: baseName || "Imported Asset",
      nameAr: String(init.body.get("nameAr") ?? "").trim() || baseName || "أصل مستورد",
      category: VALID_CATEGORIES.includes(requestedCategory)
        ? requestedCategory
        : analysis.suggestedCategory,
      modelUrl: `/api/assets/${assetId}/file`,
      thumbnailUrl: null,
      fileSizeKb: Math.max(1, Math.round(uploaded.size / 1024)),
      isBuiltin: false,
      metadata: analysis,
      createdAt: new Date().toISOString(),
    };
    addAsset(asset);
    return json({ asset, storage: { durable: true } }, 201);
  }
  if (id && file === "file" && method === "GET") {
    const blob = await getBlob(assetKey(id));
    if (!blob) return error("الملف غير موجود", 404);
    return new Response(blob, {
      headers: { "Content-Type": blob.type || "model/gltf-binary" },
    });
  }
  if (id && method === "DELETE") {
    if (!deleteAsset(id)) return error("الأصل غير موجود", 404);
    await deleteBlob(assetKey(id));
    return json({ ok: true, id });
  }
  return error("طريقة الطلب غير مدعومة", 405);
}

async function handleRegions(
  segments: string[],
  method: string,
  init: RequestInit | undefined
): Promise<Response> {
  const id = segments[2];
  if (segments.length === 2 && method === "GET") {
    return json({ regions: getRegions() });
  }
  if (segments.length === 2 && method === "POST") {
    const body = await jsonBody(init?.body);
    const nameAr = stringValue(body.nameAr).trim();
    const name = stringValue(body.name, nameAr).trim();
    if (nameAr.length < 2 || name.length < 2) return error("بيانات الموقع غير صالحة");
    const region: GeoRegionRecord = {
      id: `geo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      nameAr,
      country: stringValue(body.country, "مخصص"),
      latitude: numberValue(body.latitude, 24.5),
      longitude: numberValue(body.longitude, 39.6),
      elevationM: numberValue(body.elevationM, 100),
      biome: (body.biome as GeoRegionRecord["biome"]) ?? "desert",
      color: stringValue(body.color, "#22d3ee"),
      description: stringValue(body.description),
      radiusKm: numberValue(body.radiusKm, 40),
      isCustom: true,
    };
    addRegion(region);
    return json({ region }, 201);
  }
  if (id && method === "DELETE") {
    return deleteRegion(id) ? json({ ok: true, id }) : error("الموقع غير موجود", 404);
  }
  return error("طريقة الطلب غير مدعومة", 405);
}

async function handleRenders(
  segments: string[],
  method: string,
  init: RequestInit | undefined,
  url: URL
): Promise<Response> {
  const id = segments[2];
  const file = segments[3];
  if (segments.length === 2 && method === "GET") {
    const projectId = url.searchParams.get("projectId") ?? undefined;
    const renders = getRenders(projectId).map((render) => {
      const objectUrlValue = render.objectKey ? renderUrls.get(render.id) : undefined;
      return {
        ...render,
        fileUrl: objectUrlValue ?? null,
        artifactReady: Boolean(objectUrlValue),
      };
    });
    return json({ renders });
  }
  if (segments.length === 2 && method === "POST") {
    const body = await jsonBody(init?.body);
    const projectId = stringValue(body.projectId);
    if (!getProject(projectId)) return error("المشروع غير موجود", 404);
    const format = body.format as RenderJobRecord["format"];
    if (!["webm", "json", "png"].includes(format)) return error("صيغة التصدير غير مدعومة");
    const render: RenderJobRecord = {
      id: `render-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      projectId,
      title: stringValue(body.title, "تصدير أُفُق").trim(),
      format,
      resolution: stringValue(body.resolution, "1280x720"),
      durationSec: numberValue(body.durationSec, 0),
      status: "completed",
      fileSizeKb: numberValue(body.fileSizeKb, 0),
      objectKey: null,
      mime: null,
      fileUrl: null,
      artifactReady: false,
      createdAt: new Date().toISOString(),
    };
    addRender(render);
    return json({ render }, 201);
  }
  if (id && file === "file" && method === "GET") {
    const blob = await getBlob(renderKey(id));
    if (!blob) return error("الملف غير موجود", 404);
    return new Response(blob, {
      headers: { "Content-Type": blob.type || "application/octet-stream" },
    });
  }
  if (id && file === "file" && method === "PUT") {
    const existing = getRender(id);
    if (!existing) return error("سجل التصدير غير موجود", 404);
    const mime = header(init, "content-type") || existing.mime || "application/octet-stream";
    const blob = blobFromBody(init?.body, mime);
    if (!blob) return error("لا توجد بيانات ملف للتصدير");
    const extension =
      url.searchParams.get("ext") ??
      (mime.includes("webm") ? "webm" : mime.includes("png") ? "png" : "json");
    await putBlob(renderKey(id), blob);
    const updated = updateRender(id, {
      objectKey: `${id}.${extension}`,
      mime,
      fileSizeKb: Math.max(1, Math.round(blob.size / 1024)),
    });
    if (!updated) return error("سجل التصدير غير موجود", 404);
    const urlValue = objectUrl(blob);
    if (urlValue) renderUrls.set(id, urlValue);
    return json({
      render: { ...updated, fileUrl: urlValue ?? null, artifactReady: Boolean(urlValue) },
    });
  }
  return error("طريقة الطلب غير مدعومة", 405);
}

/** Handle the REST-shaped calls made by the unchanged studio components. */
export async function handleLocalApiRequest(
  url: URL,
  init: RequestInit = {}
): Promise<Response> {
  await initialize();
  const method = (init.method ?? "GET").toUpperCase();
  const segments = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const resource = segments[1];
  try {
    if (resource === "projects") return await handleProjects(segments, method, init, url);
    if (resource === "assets") return await handleAssets(segments, method, init, url);
    if (resource === "geo-regions") return await handleRegions(segments, method, init);
    if (resource === "renders") return await handleRenders(segments, method, init, url);
    if (resource === "health" && method === "GET") {
      return json({ ok: true, mode: "android-local", engine: "UFUQ Engine" });
    }
    if (resource === "engine" && segments[2] === "manifest" && method === "GET") {
      return json(engineManifest());
    }
    return error("المسار غير موجود", 404);
  } catch (cause) {
    return error(cause instanceof Error ? cause.message : "تعذّر تنفيذ العملية محليًا", 500);
  }
}

function requestUrl(input: RequestInfo | URL): URL | null {
  try {
    if (typeof input === "string" || input instanceof URL) {
      return new URL(input, window.location.href);
    }
    return new URL(input.url);
  } catch {
    return null;
  }
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = objectUrl(blob);
  if (!url) return;
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function handleApiAnchor(event: MouseEvent): Promise<void> {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const anchor = target.closest("a");
  if (!anchor) return;
  let url: URL;
  try {
    url = new URL(anchor.href, window.location.href);
  } catch {
    return;
  }
  if (!url.pathname.startsWith("/api/")) return;
  event.preventDefault();
  event.stopPropagation();
  const response = await handleLocalApiRequest(url);
  if (!response.ok) return;
  const disposition = response.headers.get("content-disposition") ?? "";
  const matchedName = disposition.match(/filename="?([^";]+)"?/i)?.[1];
  const fileName =
    matchedName ??
    (url.pathname.includes("/export")
      ? `${url.pathname.split("/").filter(Boolean).at(-2) ?? "project"}.ufuq.json`
      : "ufuq-export.json");
  downloadBlob(await response.blob(), fileName);
}

/**
 * Install only in the Android entry point. The normal Next.js web app never
 * imports this module and therefore keeps its original PostgreSQL fetch path.
 */
export function installLocalApi(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = requestUrl(input);
    if (url && url.origin === window.location.origin && url.pathname.startsWith("/api/")) {
      return handleLocalApiRequest(url, init);
    }
    return originalFetch!(input, init);
  };
  document.addEventListener("click", (event) => {
    void handleApiAnchor(event);
  }, true);
}
