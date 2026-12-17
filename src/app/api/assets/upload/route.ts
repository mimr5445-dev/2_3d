import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { assets } from "@/db/schema";
import { parseGlbBuffer } from "@/engine/assetAnalyzer";
import { assetFileUrl, storeAssetFile } from "@/lib/storage";
import crypto from "crypto";
import path from "path";
import type { AssetCategory } from "@/engine/types";
import { databaseErrorResponse } from "@/lib/apiError";

export const dynamic = "force-dynamic";

const MAX_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

export async function POST(req: NextRequest) {
  try {
    await ensureStudioSchema();
    const formData = await req.formData();
    const file = formData.get("file");
    const customNameAr = (formData.get("nameAr") as string | null)?.trim();
    const customCategory = (formData.get("category") as AssetCategory | null)?.trim() as
      | AssetCategory
      | undefined;

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "يرجى إرفاق ملف نموذج ثلاثي الأبعاد بصيغة GLB أو GLTF" },
        { status: 400 }
      );
    }

    const ext = path.extname(file.name).toLowerCase();
    if (ext !== ".glb" && ext !== ".gltf") {
      return NextResponse.json(
        { error: "الصيغ المدعومة فقط: .glb و .gltf" },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { error: "حجم الملف يجب أن يكون بين 1 بايت و 25 ميجابايت" },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    // Run Smart Asset Analyzer server-side to validate & inspect the 3D model
    let analysis;
    try {
      analysis = parseGlbBuffer(bytes, file.name);
    } catch (parseErr) {
      return NextResponse.json(
        {
          error:
            parseErr instanceof Error
              ? parseErr.message
              : "تعذّر تحليل ملف النموذج ثلاثي الأبعاد",
        },
        { status: 400 }
      );
    }

    const id = `asset-${crypto.randomBytes(6).toString("hex")}`;
    // Writes to UPLOADS_DIR, else public/uploads (dev), else /tmp (serverless). Never a path
    // that the runtime cannot write to, and never a URL that depends on static file serving.
    const { location, fileName } = await storeAssetFile(id, ext, bytes);

    const baseName = path.basename(file.name, ext).replace(/[_-]+/g, " ").trim();
    const validCategories: AssetCategory[] = [
      "character",
      "vehicle",
      "aircraft",
      "robot",
      "prop",
      "environment",
    ];
    const finalCategory =
      customCategory && validCategories.includes(customCategory)
        ? customCategory
        : analysis.suggestedCategory;

    const [created] = await db
      .insert(assets)
      .values({
        id,
        name: baseName || "Imported Asset",
        nameAr: customNameAr || baseName || "أصل مستورد",
        category: finalCategory,
        modelUrl: assetFileUrl(id),
        thumbnailUrl: null,
        fileSizeKb: Math.max(1, Math.round(file.size / 1024)),
        isBuiltin: false,
        metadata: analysis,
      })
      .returning();

    return NextResponse.json(
      {
        asset: {
          ...created,
          createdAt: created.createdAt.toISOString(),
        },
        // Lets the UI warn honestly: on a serverless runtime /tmp dies with the instance.
        storage: {
          durable: !location.ephemeral,
          fileName,
          hint: location.ephemeral
            ? "حُفظ الملف في قرص مؤقت لهذا النسخة؛ اضبط UPLOADS_DIR على مجلد دائم أو فعّل تخزيناً خارجياً ليبقى الأصل بعد إعادة التشغيل."
            : undefined,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/assets/upload error:", err);
    const dbError = databaseErrorResponse(err);
    if (dbError) return dbError;
    return NextResponse.json(
      { error: "تعذّر رفع وتحليل الأصل ثلاثي الأبعاد" },
      { status: 500 }
    );
  }
}
