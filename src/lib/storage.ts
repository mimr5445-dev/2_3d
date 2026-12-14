import { access, constants, readdir } from "node:fs/promises";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * Upload storage for imported 3D assets.
 *
 * Why this exists: the upload route used to write into `<cwd>/public/uploads`. On Vercel's
 * Node runtime the function filesystem is read-only outside `/tmp`, so `mkdir` threw and every
 * single upload failed with a 500 — and even where writing is allowed, files created at runtime
 * are never served by the static file handler (static assets are frozen at build time).
 *
 * So: pick the first directory that is actually writable, and always serve the bytes through
 * `GET /api/assets/:id/file` instead of a public path.
 */

export type UploadLocation = {
  dir: string;
  /** true when the path lives on instance-local scratch — the file can vanish on scale-in. */
  ephemeral: boolean;
};

const ASSET_ID_PATTERN = /^asset-[0-9a-f]{4,32}$/;
const MODEL_EXTENSIONS = [".glb", ".gltf"] as const;

function candidateDirs(): Array<{ dir: string; ephemeral: boolean }> {
  const list: Array<{ dir: string; ephemeral: boolean }> = [];

  // 1. operator-supplied persistent mount (EFS, Cloud Run volume, /data on a VPS…)
  if (process.env.UPLOADS_DIR) {
    list.push({ dir: process.env.UPLOADS_DIR, ephemeral: false });
  }

  // 2. local development: public/uploads is served directly by `next dev`
  list.push({ dir: path.join(process.cwd(), "public", "uploads"), ephemeral: false });

  // 3. serverless reality: /tmp is the only writable place, and it is per-instance
  list.push({ dir: path.join(os.tmpdir(), "ufuq-uploads"), ephemeral: true });

  return list;
}

async function isWritableDir(dir: string): Promise<boolean> {
  try {
    await mkdir(dir, { recursive: true });
    await access(dir, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** Chooses (and creates) the first usable upload directory. Never returns a read-only path. */
export async function resolveUploadsDir(): Promise<UploadLocation> {
  for (const candidate of candidateDirs()) {
    if (await isWritableDir(candidate.dir)) {
      return candidate;
    }
  }

  throw new Error(
    "UPLOADS_DIR is not writable and no fallback directory could be created. " +
      "Point UPLOADS_DIR at a persistent volume, or enable external object storage.",
  );
}

/** Physical file name for an asset: `asset-abc123.glb`. */
export function assetFileName(assetId: string, ext: string): string {
  if (!ASSET_ID_PATTERN.test(assetId)) {
    throw new Error(`Refusing to build a file name from an unexpected asset id: ${assetId}`);
  }
  const normalized = ext.toLowerCase() === ".gltf" ? ".gltf" : ".glb";
  return `${assetId}${normalized}`;
}

/** Public URL the engine should load — served by /api/assets/[id]/file, not by static hosting. */
export function assetFileUrl(assetId: string): string {
  return `/api/assets/${assetId}/file`;
}

/**
 * Locates the stored file for an asset, checking every candidate directory (an instance may
 * have written to public/uploads before UPLOADS_DIR was configured).
 */
export async function findStoredAssetFile(assetId: string): Promise<string | null> {
  if (!ASSET_ID_PATTERN.test(assetId)) return null;

  for (const { dir } of candidateDirs()) {
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch {
      continue; // directory does not exist here — normal for a fresh instance
    }
    const hit = entries.find(
      (name) => name.startsWith(`${assetId}.`) && MODEL_EXTENSIONS.some((ext) => name.endsWith(ext)),
    );
    if (hit) return path.join(dir, hit);
  }

  return null;
}

export async function storeAssetFile(
  assetId: string,
  ext: string,
  bytes: Uint8Array,
): Promise<{ location: UploadLocation; fileName: string }> {
  const location = await resolveUploadsDir();
  const fileName = assetFileName(assetId, ext);
  await writeFile(path.join(location.dir, fileName), bytes);
  return { location, fileName };
}

/** Best-effort cleanup: a missing file is not an error. */
export async function removeStoredAssetFile(assetId: string): Promise<boolean> {
  const found = await findStoredAssetFile(assetId);
  if (!found) return false;
  try {
    await unlink(found);
    return true;
  } catch {
    return false;
  }
}

/** The model URL we hand back for a DB row that predates the API-served storage. */
export function isLegacyPublicUpload(modelUrl: string): boolean {
  return modelUrl.startsWith("/uploads/");
}

/* ------------------------------------------------------------------ renders */

/**
 * Export artifacts (WebM / PNG / scenario JSON).
 *
 * A render job used to be metadata only: the browser recorded a real WebM, logged a row, and
 * the file went straight to the download bar. Refresh the page and "سجل الإخراج" was a list of
 * jobs whose output no longer existed anywhere. These helpers keep the bytes beside the row.
 *
 * Same storage reality as assets: on Vercel only /tmp is writable, and files there do not
 * survive scale-in — so `objectKey` records *that* it was stored, and a missing file degrades
 * to "the artifact is no longer on this instance" rather than a 500.
 */
const RENDER_ID_PATTERN = /^render-[a-z0-9][a-z0-9_-]{2,40}$/;

export const RENDER_MIME: Record<string, string> = {
  ".webm": "video/webm",
  ".png": "image/png",
  ".json": "application/json",
};

export function renderExtForFormat(format: string): ".webm" | ".png" | ".json" | null {
  return format === "webm" || format === "png" || format === "json"
    ? (`.${format}` as ".webm" | ".png" | ".json")
    : null;
}

/** Renders live in a `renders` subdirectory so asset cleanup can never touch them. */
async function renderDirs(): Promise<string[]> {
  const dirs: string[] = [];
  for (const candidate of candidateDirs()) {
    const dir = path.join(candidate.dir, "renders");
    try {
      await mkdir(dir, { recursive: true });
      await access(dir, constants.W_OK);
      dirs.push(dir);
    } catch {
      // read-only base (or no permission) — try the next candidate
    }
  }
  return dirs;
}

export function renderFileName(renderId: string, ext: string): string {
  if (!RENDER_ID_PATTERN.test(renderId)) {
    throw new Error(`Refusing to build a file name from an unexpected render id: ${renderId}`);
  }
  if (!RENDER_MIME[ext]) throw new Error(`Unsupported render extension: ${ext}`);
  return `${renderId}${ext}`;
}

export function renderFileUrl(renderId: string): string {
  return `/api/renders/${renderId}/file`;
}

export async function findStoredRenderFile(
  renderId: string,
): Promise<{ path: string; mime: string } | null> {
  if (!RENDER_ID_PATTERN.test(renderId)) return null;
  for (const dir of await renderDirs()) {
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch {
      continue;
    }
    const hit = entries.find((name) => Object.keys(RENDER_MIME).some((ext) => name === `${renderId}${ext}`));
    if (hit) {
      const ext = path.extname(hit);
      return { path: path.join(dir, hit), mime: RENDER_MIME[ext] ?? "application/octet-stream" };
    }
  }
  return null;
}

export async function storeRenderFile(
  renderId: string,
  ext: string,
  bytes: Uint8Array,
): Promise<{ fileName: string; ephemeral: boolean }> {
  const dirs = await renderDirs();
  if (dirs.length === 0) {
    throw new Error("No writable directory for render artifacts (set UPLOADS_DIR).");
  }
  const fileName = renderFileName(renderId, ext);
  await writeFile(path.join(dirs[0], fileName), bytes);
  // dirs[0] mirrors resolveUploadsDir()'s preference order; the tmp fallback is per-instance.
  return { fileName, ephemeral: dirs[0].includes(os.tmpdir()) };
}

export async function removeStoredRenderFile(renderId: string): Promise<boolean> {
  const found = await findStoredRenderFile(renderId);
  if (!found) return false;
  try {
    await unlink(found.path);
    return true;
  } catch {
    return false;
  }
}
