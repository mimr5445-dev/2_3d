import { redirect } from "next/navigation";
import { db } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { projects } from "@/db/schema";
import { desc } from "drizzle-orm";

export const dynamic = "force-dynamic";

export default async function StudioIndexPage() {
  await ensureStudioSchema();

  const [first] = await db
    .select({ id: projects.id })
    .from(projects)
    .orderBy(desc(projects.isFeatured), desc(projects.updatedAt))
    .limit(1);

  if (first) {
    redirect(`/studio/${first.id}`);
  }
  redirect("/");
}
