/**
 * Client-side export helpers.
 *
 * Deliberately a separate module from `@/lib/storage`: that one imports node:fs and must never
 * reach a client bundle. Both the studio record button and the director's screenshot logged a
 * render row and then dropped the bytes on the floor — this is the shared path that registers a
 * job *and* uploads its artifact, so the output survives a page reload.
 */
import type { RenderJobRecord } from "@/engine/types";

export interface RenderJobInput {
  projectId: string;
  title: string;
  format: "webm" | "json" | "png";
  resolution: string;
  durationSec: number;
  fileSizeKb: number;
}

/** Upload failures must not lose the job row, so this never throws — it reports. */
export async function createRenderWithArtifact(
  input: RenderJobInput,
  blob: Blob,
  ext?: string
): Promise<{ render: RenderJobRecord | null; uploaded: boolean; error?: string }> {
  let res: Response;
  try {
    res = await fetch("/api/renders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch (err) {
    return { render: null, uploaded: false, error: String(err) };
  }
  if (!res.ok) {
    return { render: null, uploaded: false, error: `HTTP ${res.status}` };
  }

  const data = (await res.json()) as { render?: RenderJobRecord };
  const render = data.render ?? null;
  const id = render?.id;
  if (!id) return { render, uploaded: false, error: "no render id" };

  try {
    const put = await fetch(
      `/api/renders/${id}/file${ext ? `?ext=${encodeURIComponent(ext)}` : ""}`,
      {
        method: "PUT",
        headers: { "Content-Type": blob.type || "application/octet-stream" },
        body: blob,
      }
    );
    if (!put.ok) {
      return { render, uploaded: false, error: `upload HTTP ${put.status}` };
    }
    const body = (await put.json()) as { render?: RenderJobRecord };
    // The PUT refreshes objectKey/mime/fileSizeKb server-side; prefer its view of the row.
    return { render: { ...(render as object), ...(body.render ?? {}) } as RenderJobRecord, uploaded: true };
  } catch (err) {
    return { render, uploaded: false, error: String(err) };
  }
}

/** captureScreenshot() returns a data URL; the upload path wants bytes. */
export function dataUrlToBlob(dataUrl: string, mime = "image/png"): Blob {
  const comma = dataUrl.indexOf(",");
  const head = comma >= 0 ? dataUrl.slice(0, comma) : "";
  const payload = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  if (!head.includes("base64")) {
    return new Blob([decodeURIComponent(payload)], { type: mime });
  }
  const bin = atob(payload);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function approxDataUrlKb(dataUrl: string): number {
  return Math.max(1, Math.round((dataUrl.length * 3) / 4 / 1024));
}
