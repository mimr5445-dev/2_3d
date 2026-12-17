import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { geoRegions } from "@/db/schema";
import { asc } from "drizzle-orm";
import { z } from "zod";
import crypto from "crypto";
import { databaseErrorResponse } from "@/lib/apiError";

export const dynamic = "force-dynamic";

const createRegionSchema = z.object({
  name: z.string().trim().min(2).max(100),
  nameAr: z.string().trim().min(2).max(100),
  country: z.string().trim().min(2).max(80).default("دولي"),
  latitude: z.number().min(-89.9).max(89.9),
  longitude: z.number().min(-180).max(180),
  elevationM: z.number().min(-500).max(9000).default(100),
  biome: z.enum(["desert", "coastal", "alpine", "urban"]).default("desert"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#22d3ee"),
  description: z.string().trim().max(400).default(""),
  radiusKm: z.number().min(5).max(500).default(40),
});

export async function GET() {
  try {
    await ensureStudioSchema();
    const rows = await db
      .select()
      .from(geoRegions)
      .orderBy(asc(geoRegions.isCustom), asc(geoRegions.nameAr));
    return NextResponse.json({ regions: rows });
  } catch (err) {
    console.error("GET /api/geo-regions error:", err);
    const dbError = databaseErrorResponse(err);
    if (dbError) return dbError;
    return NextResponse.json(
      { error: "تعذّر تحميل المناطق الجغرافية" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureStudioSchema();
    const body = await req.json();
    const parsed = createRegionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "بيانات الموقع الجغرافي غير صالحة", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const id = `geo-${crypto.randomBytes(5).toString("hex")}`;
    const [created] = await db
      .insert(geoRegions)
      .values({ id, ...parsed.data, isCustom: true })
      .returning();
    return NextResponse.json({ region: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/geo-regions error:", err);
    const dbError = databaseErrorResponse(err);
    if (dbError) return dbError;
    return NextResponse.json(
      { error: "تعذّر إضافة الموقع الجغرافي" },
      { status: 500 }
    );
  }
}
