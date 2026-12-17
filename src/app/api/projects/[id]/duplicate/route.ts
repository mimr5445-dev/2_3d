import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { projects } from "@/db/schema";
import { eq } from "drizzle-orm";
import crypto from "crypto";
import { databaseErrorResponse } from "@/lib/apiError";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureStudioSchema();
    const { id } = await context.params;
    const [orig] = await db.select().from(projects).where(eq(projects.id, id));
    if (!orig) {
      return NextResponse.json({ error: "المشروع غير موجود" }, { status: 404 });
    }

    const newId = `proj-${crypto.randomBytes(6).toString("hex")}`;
    const [copy] = await db
      .insert(projects)
      .values({
        id: newId,
        slug: `${newId}-${Date.now().toString(36)}`,
        title: `${orig.title} (نسخة)`,
        description: orig.description,
        thumbnailUrl: orig.thumbnailUrl,
        biome: orig.biome,
        locationName: orig.locationName,
        latitude: orig.latitude,
        longitude: orig.longitude,
        durationSec: orig.durationSec,
        fps: orig.fps,
        sceneData: orig.sceneData,
        isFeatured: false,
      })
      .returning();

    return NextResponse.json(
      {
        project: {
          ...copy,
          entityCount: copy.sceneData?.entities?.length ?? 0,
          cameraCount: copy.sceneData?.cameras?.length ?? 0,
          createdAt: copy.createdAt.toISOString(),
          updatedAt: copy.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/projects/[id]/duplicate error:", err);
    const dbError = databaseErrorResponse(err);
    if (dbError) return dbError;
    return NextResponse.json({ error: "تعذّر نسخ المشروع" }, { status: 500 });
  }
}
