import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { projects } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { safeThumbnailUrl, sceneDocumentSchema } from "@/lib/validation";
import type { UfuqSceneDocument } from "@/engine/types";
import { databaseErrorResponse } from "@/lib/apiError";

export const dynamic = "force-dynamic";

const updateProjectSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(600).optional(),
  biome: z.enum(["desert", "coastal", "alpine", "urban"]).optional(),
  locationName: z.string().trim().max(120).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  durationSec: z.number().min(2).max(600).optional(),
  fps: z.number().int().min(12).max(60).optional(),
  thumbnailUrl: safeThumbnailUrl.optional(),
  sceneData: sceneDocumentSchema.optional(),
});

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
    return NextResponse.json({
      project: {
        ...row,
        entityCount: row.sceneData?.entities?.length ?? 0,
        cameraCount: row.sceneData?.cameras?.length ?? 0,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("GET /api/projects/[id] error:", err);
    const dbError = databaseErrorResponse(err);
    if (dbError) return dbError;
    return NextResponse.json({ error: "تعذّر جلب المشروع" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureStudioSchema();
    const { id } = await context.params;
    const body = await req.json();
    const parsed = updateProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "بيانات التحديث غير صالحة", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const updateValues: Partial<typeof projects.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (data.title !== undefined) updateValues.title = data.title;
    if (data.description !== undefined) updateValues.description = data.description;
    if (data.biome !== undefined) updateValues.biome = data.biome;
    if (data.locationName !== undefined) updateValues.locationName = data.locationName;
    if (data.latitude !== undefined) updateValues.latitude = data.latitude;
    if (data.longitude !== undefined) updateValues.longitude = data.longitude;
    if (data.durationSec !== undefined) updateValues.durationSec = data.durationSec;
    if (data.fps !== undefined) updateValues.fps = data.fps;
    if (data.thumbnailUrl !== undefined) updateValues.thumbnailUrl = data.thumbnailUrl;
    if (data.sceneData !== undefined) {
      // The validator only constrains the paths read below; unknown engine fields pass through
      // untouched, so the document is still the client's own UfuqSceneDocument at runtime.
      updateValues.sceneData = data.sceneData as unknown as UfuqSceneDocument;
      updateValues.biome = data.sceneData.environment.biome;
      updateValues.locationName = data.sceneData.geo.locationName;
      updateValues.latitude = data.sceneData.geo.latitude;
      updateValues.longitude = data.sceneData.geo.longitude;
      updateValues.durationSec = data.sceneData.timeline.durationSec;
      updateValues.fps = data.sceneData.timeline.fps;
    }

    const [updated] = await db
      .update(projects)
      .set(updateValues)
      .where(eq(projects.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "المشروع غير موجود" }, { status: 404 });
    }

    return NextResponse.json({
      project: {
        ...updated,
        entityCount: updated.sceneData?.entities?.length ?? 0,
        cameraCount: updated.sceneData?.cameras?.length ?? 0,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("PATCH /api/projects/[id] error:", err);
    const dbError = databaseErrorResponse(err);
    if (dbError) return dbError;
    return NextResponse.json({ error: "تعذّر حفظ المشروع" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureStudioSchema();
    const { id } = await context.params;
    const [deleted] = await db
      .delete(projects)
      .where(eq(projects.id, id))
      .returning({ id: projects.id });
    if (!deleted) {
      return NextResponse.json({ error: "المشروع غير موجود" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, id: deleted.id });
  } catch (err) {
    console.error("DELETE /api/projects/[id] error:", err);
    const dbError = databaseErrorResponse(err);
    if (dbError) return dbError;
    return NextResponse.json({ error: "تعذّر حذف المشروع" }, { status: 500 });
  }
}
