import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { assets } from "@/db/schema";
import { eq } from "drizzle-orm";
import { removeStoredAssetFile } from "@/lib/storage";
import { databaseErrorResponse } from "@/lib/apiError";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureStudioSchema();
    const { id } = await context.params;
    const [row] = await db.select().from(assets).where(eq(assets.id, id));
    if (!row) {
      return NextResponse.json({ error: "الأصل غير موجود" }, { status: 404 });
    }
    if (row.isBuiltin) {
      return NextResponse.json(
        { error: "لا يمكن حذف الأصول المدمجة في المحرك" },
        { status: 403 }
      );
    }

    await db.delete(assets).where(eq(assets.id, id));

    // Searches every candidate upload directory, so rows written before the storage change
    // (`/uploads/<file>.glb` under cwd) are cleaned up too.
    const removedFile = await removeStoredAssetFile(id);

    return NextResponse.json({ ok: true, id, fileRemoved: removedFile });
  } catch (err) {
    console.error("DELETE /api/assets/[id] error:", err);
    const dbError = databaseErrorResponse(err);
    if (dbError) return dbError;
    return NextResponse.json({ error: "تعذّر حذف الأصل" }, { status: 500 });
  }
}
