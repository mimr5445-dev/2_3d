import { stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { renderJobs } from "@/db/schema";
import { eq } from "drizzle-orm";
import { findStoredRenderFile, RENDER_MIME, storeRenderFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

const RENDER_ID_PATTERN = /^render-[a-z0-9][a-z0-9_-]{2,40}$/;
/** A 60 s 720p WebM lands near 25 MB; this leaves headroom without inviting abuse. */
const MAX_BYTES = 200 * 1024 * 1024;

/**
 * Stores and serves an export artifact.
 *
 * Render rows used to be pure metadata: the browser held the WebM, the API recorded a job, and
 * the file never left the tab. The studio now PUTs the recorded bytes here so "سجل الإخراج" can
 * replay an export from any later session.
 *
 * GET honours single-range requests because <video> asks for `bytes=0-` before playback and
 * expects 206 semantics for seeking.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureStudioSchema();
    const { id } = await context.params;
    if (!RENDER_ID_PATTERN.test(id)) {
      return NextResponse.json({ error: "معرّف التصدير غير صالح" }, { status: 400 });
    }

    const [row] = await db
      .select({ id: renderJobs.id, title: renderJobs.title, objectKey: renderJobs.objectKey })
      .from(renderJobs)
      .where(eq(renderJobs.id, id));

    if (!row) {
      return NextResponse.json({ error: "عملية التصدير غير موجودة" }, { status: 404 });
    }

    const file = await findStoredRenderFile(id);
    if (!file) {
      return NextResponse.json(
        {
          error: "ملف الإخراج لم يعد موجوداً على هذا الخادم",
          hint: "تُحفظ المخرجات على قرص مؤقت ما لم يُضبط UPLOADS_DIR على مجلد دائم؛ أعد التسجيل أو فعّل تخزيناً خارجياً.",
        },
        { status: 404 }
      );
    }

    const info = await stat(file.path);
    const ext = path.extname(file.path).toLowerCase();
    const downloadName = `${id}${ext}`;
    const range = req.headers.get("range");

    // Single-range only. Multi-range (multipart/byteranges) is not what a media element asks for.
    const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Number(match[2]) : info.size - 1;
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < info.size) {
        const clipped = Math.min(end, info.size - 1);
        const body = Readable.toWeb(
          createReadStream(file.path, { start, end: clipped })
        ) as ReadableStream;
        return new NextResponse(body, {
          status: 206,
          headers: {
            "Content-Type": file.mime,
            "Content-Length": String(clipped - start + 1),
            "Content-Range": `bytes ${start}-${clipped}/${info.size}`,
            "Accept-Ranges": "bytes",
            "Content-Disposition": `inline; filename="${downloadName}"`,
            "Cache-Control": "private, max-age=300",
          },
        });
      }
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${info.size}` },
      });
    }

    const body = Readable.toWeb(createReadStream(file.path)) as ReadableStream;
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": file.mime,
        "Content-Length": String(info.size),
        "Accept-Ranges": "bytes",
        "Content-Disposition": `inline; filename="${downloadName}"`,
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err) {
    console.error("GET /api/renders/[id]/file error:", err);
    return NextResponse.json({ error: "تعذّر قراءة ملف الإخراج" }, { status: 500 });
  }
}

/** Raw-body upload: `fetch(url, { method: "PUT", body: blob })`. Extension comes from the row. */
export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureStudioSchema();
    const { id } = await context.params;
    if (!RENDER_ID_PATTERN.test(id)) {
      return NextResponse.json({ error: "معرّف التصدير غير صالح" }, { status: 400 });
    }

    const [row] = await db
      .select({ id: renderJobs.id, format: renderJobs.format })
      .from(renderJobs)
      .where(eq(renderJobs.id, id));

    if (!row) {
      return NextResponse.json({ error: "عملية التصدير غير موجودة" }, { status: 404 });
    }

    const declared = new URL(req.url).searchParams.get("ext");
    const ext = declared ? `.${declared.replace(/^\./, "").toLowerCase()}` : `.${row.format}`;
    if (!RENDER_MIME[ext]) {
      return NextResponse.json({ error: `صيغة غير مدعومة: ${ext}` }, { status: 400 });
    }

    const bytes = new Uint8Array(await req.arrayBuffer());
    if (bytes.byteLength === 0) {
      return NextResponse.json({ error: "المحتوى فارغ" }, { status: 400 });
    }
    if (bytes.byteLength > MAX_BYTES) {
      return NextResponse.json(
        { error: "حجم الإخراج يتجاوز الحد المسموح (200 ميغابايت)" },
        { status: 413 }
      );
    }

    const stored = await storeRenderFile(id, ext, bytes);
    const [updated] = await db
      .update(renderJobs)
      .set({ objectKey: stored.fileName, mime: RENDER_MIME[ext], fileSizeKb: Math.max(1, Math.round(bytes.byteLength / 1024)) })
      .where(eq(renderJobs.id, id))
      .returning();

    return NextResponse.json(
      {
        render: {
          ...updated,
          createdAt:
            updated.createdAt instanceof Date
              ? updated.createdAt.toISOString()
              : updated.createdAt,
        },
        ephemeral: stored.ephemeral,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("PUT /api/renders/[id]/file error:", err);
    return NextResponse.json({ error: "تعذّر حفظ ملف الإخراج" }, { status: 500 });
  }
}

/** Used by the list UI to show whether an artifact is actually retrievable right now. */
export async function HEAD(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!RENDER_ID_PATTERN.test(id)) {
    return new NextResponse(null, { status: 400 });
  }
  const file = await findStoredRenderFile(id);
  return new NextResponse(null, {
    status: file ? 200 : 404,
    headers: file ? { "Content-Type": file.mime } : {},
  });
}
