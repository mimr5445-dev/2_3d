import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { assets } from "@/db/schema";
import { eq } from "drizzle-orm";
import path from "path";
import { unlink } from "fs/promises";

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

    if (row.modelUrl.startsWith("/uploads/")) {
      const safeName = path.basename(row.modelUrl);
      const filePath = path.join(process.cwd(), "public", "uploads", safeName);
      await unlink(filePath).catch(() => {});
    }

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("DELETE /api/assets/[id] error:", err);
    return NextResponse.json({ error: "تعذّر حذف الأصل" }, { status: 500 });
  }
}
