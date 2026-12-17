import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { projects } from "@/db/schema";
import { desc, eq, ilike, and } from "drizzle-orm";
import { z } from "zod";
import crypto from "crypto";
import { createBlankScene } from "@/engine/presets";
import { safeThumbnailUrl, toLikePattern } from "@/lib/validation";
import type { BiomeType } from "@/engine/types";
import { databaseErrorResponse } from "@/lib/apiError";

export const dynamic = "force-dynamic";

const createProjectSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(600).optional().default(""),
  biome: z.enum(["desert", "coastal", "alpine", "urban"]).optional().default("desert"),
  locationName: z.string().trim().max(120).optional().default("وادي نيوم"),
  latitude: z.number().min(-90).max(90).optional().default(28.2),
  longitude: z.number().min(-180).max(180).optional().default(35.1),
  durationSec: z.number().min(4).max(300).optional().default(20),
  fps: z.number().int().min(12).max(60).optional().default(30),
  thumbnailUrl: safeThumbnailUrl.optional(),
});

const BIOME_THUMBS: Record<BiomeType, string> = {
  desert: "/images/scene-desert-ops.jpg",
  coastal: "/images/scene-airfield.jpg",
  alpine: "/images/scene-orbital-globe.jpg",
  urban: "/images/scene-tokyo-night.jpg",
};

export async function GET(req: NextRequest) {
  try {
    await ensureStudioSchema();
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim();
    const biome = searchParams.get("biome")?.trim() as BiomeType | null;

    const conditions = [];
    if (search) {
      conditions.push(ilike(projects.title, toLikePattern(search)));
    }
    if (biome && ["desert", "coastal", "alpine", "urban"].includes(biome)) {
      conditions.push(eq(projects.biome, biome));
    }

    const rows = await db
      .select()
      .from(projects)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(projects.isFeatured), desc(projects.updatedAt));

    const summaries = rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      description: r.description,
      thumbnailUrl: r.thumbnailUrl,
      biome: r.biome,
      locationName: r.locationName,
      latitude: r.latitude,
      longitude: r.longitude,
      durationSec: r.durationSec,
      fps: r.fps,
      isFeatured: r.isFeatured,
      entityCount: r.sceneData?.entities?.length ?? 0,
      cameraCount: r.sceneData?.cameras?.length ?? 0,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));

    return NextResponse.json({ projects: summaries });
  } catch (err) {
    console.error("GET /api/projects error:", err);
    const dbError = databaseErrorResponse(err);
    if (dbError) return dbError;
    return NextResponse.json(
      { error: "تعذّر تحميل قائمة المشاريع" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureStudioSchema();
    const body = await req.json();
    const parsed = createProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "بيانات المشروع غير صالحة", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const id = `proj-${crypto.randomBytes(6).toString("hex")}`;
    const slug = `${id}-${Date.now().toString(36)}`;
    const sceneData = createBlankScene(
      data.biome,
      data.locationName,
      data.latitude,
      data.longitude
    );
    sceneData.timeline.durationSec = data.durationSec;
    sceneData.timeline.fps = data.fps;

    const [created] = await db
      .insert(projects)
      .values({
        id,
        slug,
        title: data.title,
        description: data.description,
        thumbnailUrl: data.thumbnailUrl || BIOME_THUMBS[data.biome],
        biome: data.biome,
        locationName: data.locationName,
        latitude: data.latitude,
        longitude: data.longitude,
        durationSec: data.durationSec,
        fps: data.fps,
        sceneData,
        isFeatured: false,
      })
      .returning();

    return NextResponse.json(
      {
        project: {
          ...created,
          entityCount: created.sceneData?.entities?.length ?? 0,
          cameraCount: created.sceneData?.cameras?.length ?? 0,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/projects error:", err);
    const dbError = databaseErrorResponse(err);
    if (dbError) return dbError;
    return NextResponse.json(
      { error: "تعذّر إنشاء المشروع الجديد" },
      { status: 500 }
    );
  }
}
