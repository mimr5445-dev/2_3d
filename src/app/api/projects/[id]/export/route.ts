import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { projects } from "@/db/schema";
import { eq } from "drizzle-orm";
import { databaseErrorResponse } from "@/lib/apiError";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureStudioSchema();
    const { id } = await context.params;
    const [row] = await db.select().from(projects).where(eq(projects.id, id));
    if (!row) {
      return NextResponse.json({ error: "المشروع غير موجود" }, { status: 404 });
    }

    const bundle = {
      format: "ufuq-project-bundle",
      schemaVersion: "1.0.0",
      exportedAt: new Date().toISOString(),
      compatibleTargets: ["web-studio", "android-companion-v1", "desktop-runtime"],
      project: {
        id: row.id,
        slug: row.slug,
        title: row.title,
        description: row.description,
        biome: row.biome,
        locationName: row.locationName,
        coordinates: { lat: row.latitude, lon: row.longitude },
        durationSec: row.durationSec,
        fps: row.fps,
      },
      scene: row.sceneData,
    };

    return new NextResponse(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${row.slug}.ufuq.json"`,
      },
    });
  } catch (err) {
    console.error("GET /api/projects/[id]/export error:", err);
    const dbError = databaseErrorResponse(err);
    if (dbError) return dbError;
    return NextResponse.json({ error: "تعذّر تصدير المشروع" }, { status: 500 });
  }
}
