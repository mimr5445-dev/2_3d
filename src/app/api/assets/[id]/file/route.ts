import { stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { assets } from "@/db/schema";
import { eq } from "drizzle-orm";
import { findStoredAssetFile } from "@/lib/storage";
import { databaseErrorResponse } from "@/lib/apiError";

export const dynamic = "force-dynamic";

const CONTENT_TYPES: Record<string, string> = {
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
};

/**
 * Streams an uploaded model.
 *
 * Uploaded assets used to be referenced as `/uploads/<file>.glb`, which assumes runtime-written
 * files are served as static content — they are not (and on Vercel they cannot even be written).
 * The engine therefore loads imported assets through this URL instead.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureStudioSchema();
    const { id } = await context.params;

    if (!/^asset-[0-9a-f]{4,32}$/.test(id)) {
      return NextResponse.json({ error: "معرّف الأصل غير صالح" }, { status: 400 });
    }

    const [row] = await db
      .select({ id: assets.id, name: assets.name, modelUrl: assets.modelUrl })
      .from(assets)
      .where(eq(assets.id, id));

    if (!row) {
      return NextResponse.json({ error: "الأصل غير موجود" }, { status: 404 });
    }

    const file = await findStoredAssetFile(id);
    if (!file) {
      // Built-in assets point at /models/*.glb and are served statically, so reaching this
      // branch means the upload is simply gone (instance recycled, ephemeral /tmp).
      return NextResponse.json(
        {
          error: "ملف النموذج لم يعد موجوداً على هذا الخادم",
          hint: "الأصول المرفوعة تُخزَّن على قرص مؤقت ما لم يُضبط UPLOADS_DIR على مجلد دائم; أعد الرفع أو فعّل تخزيناً خارجياً.",
          modelUrl: row.modelUrl,
        },
        { status: 404 }
      );
    }

    const info = await stat(file);
    const body = Readable.toWeb(createReadStream(file)) as ReadableStream;

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": CONTENT_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
        "Content-Length": String(info.size),
        "Content-Disposition": `inline; filename="${id}${path.extname(file)}"`,
        // Content is immutable for a given asset id, so the browser/engine can cache hard.
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Ufuq-Storage": "local",
      },
    });
  } catch (err) {
    console.error("GET /api/assets/[id]/file error:", err);
    const dbError = databaseErrorResponse(err);
    if (dbError) return dbError;
    return NextResponse.json({ error: "تعذّر جلب ملف الأصل" }, { status: 500 });
  }
}
