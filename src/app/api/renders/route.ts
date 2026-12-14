import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { renderJobs } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import crypto from "crypto";

export const dynamic = "force-dynamic";

const createRenderSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().trim().min(1).max(160),
  format: z.enum(["webm", "json", "png"]),
  resolution: z.string().max(40).default("1280x720"),
  durationSec: z.number().min(0).max(600).default(0),
  fileSizeKb: z.number().int().min(0).default(0),
});

export async function GET(req: NextRequest) {
  try {
    await ensureStudioSchema();
    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get("projectId");
    const rows = await db
      .select()
      .from(renderJobs)
      .where(projectId ? eq(renderJobs.projectId, projectId) : undefined)
      .orderBy(desc(renderJobs.createdAt))
      .limit(20);
    return NextResponse.json({
      renders: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    });
  } catch (err) {
    console.error("GET /api/renders error:", err);
    return NextResponse.json(
      { error: "تعذّر تحميل سجل التصدير" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureStudioSchema();
    const body = await req.json();
    const parsed = createRenderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "بيانات التصدير غير صالحة" },
        { status: 400 }
      );
    }
    const id = `render-${crypto.randomBytes(5).toString("hex")}`;
    const [created] = await db
      .insert(renderJobs)
      .values({ id, ...parsed.data, status: "completed" })
      .returning();
    return NextResponse.json(
      { render: { ...created, createdAt: created.createdAt.toISOString() } },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/renders error:", err);
    return NextResponse.json(
      { error: "تعذّر تسجيل عملية التصدير" },
      { status: 500 }
    );
  }
}
