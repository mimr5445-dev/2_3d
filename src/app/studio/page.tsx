import { redirect } from "next/navigation";
import { db, isDatabaseConfigured } from "@/db";
import { classifyDatabaseError } from "@/lib/apiError";
import { ensureStudioSchema } from "@/db/bootstrap";
import { projects } from "@/db/schema";
import { desc } from "drizzle-orm";

export const dynamic = "force-dynamic";

import { DatabaseSetupNotice } from "@/components/DatabaseSetupNotice";

export default async function StudioIndexPage() {
  if (!isDatabaseConfigured()) return <DatabaseSetupNotice />;

  try {
    await ensureStudioSchema();
  } catch (err) {
    // The schema probe is the cheapest place to learn the database is unreachable, wrong host,
    // or demanding TLS. Anything after this point is a real query bug and should still surface.
    const code = classifyDatabaseError(err);
    if (code) return <DatabaseSetupNotice code={code} />;
    throw err;
  }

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
