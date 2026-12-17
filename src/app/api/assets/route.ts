import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { assets } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import type { AssetCategory } from "@/engine/types";
import { databaseErrorResponse } from "@/lib/apiError";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureStudioSchema();
    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category") as AssetCategory | null;
    const valid: AssetCategory[] = [
      "character",
      "vehicle",
      "aircraft",
      "robot",
      "prop",
      "environment",
    ];

    const rows = await db
      .select()
      .from(assets)
      .where(category && valid.includes(category) ? eq(assets.category, category) : undefined)
      .orderBy(desc(assets.isBuiltin), desc(assets.createdAt));

    return NextResponse.json({
      assets: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("GET /api/assets error:", err);
    const dbError = databaseErrorResponse(err);
    if (dbError) return dbError;
    return NextResponse.json(
      { error: "تعذّر تحميل مكتبة الأصول" },
      { status: 500 }
    );
  }
}
