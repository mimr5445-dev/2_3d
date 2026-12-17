import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { geoRegions } from "@/db/schema";
import { eq } from "drizzle-orm";
import { databaseErrorResponse } from "@/lib/apiError";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureStudioSchema();
    const { id } = await context.params;
    const [row] = await db
      .select()
      .from(geoRegions)
      .where(eq(geoRegions.id, id));
    if (!row) {
      return NextResponse.json({ error: "الموقع غير موجود" }, { status: 404 });
    }
    if (!row.isCustom) {
      return NextResponse.json(
        { error: "لا يمكن حذف المواقع الجغرافية الأساسية" },
        { status: 403 }
      );
    }
    await db.delete(geoRegions).where(eq(geoRegions.id, id));
    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("DELETE /api/geo-regions/[id] error:", err);
    const dbError = databaseErrorResponse(err);
    if (dbError) return dbError;
    return NextResponse.json({ error: "تعذّر حذف الموقع" }, { status: 500 });
  }
}
