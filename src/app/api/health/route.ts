import { db } from "@/db";
import { describeDatabaseTarget, isDatabaseConfigured } from "@/db";
import { ensureStudioSchema } from "@/db/bootstrap";
import { classifyDatabaseError, type DatabaseErrorCode } from "@/lib/apiError";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * Deployment diagnostics, not just a boolean.
 *
 * This is the first thing an operator (or a Vercel check) hits when the studio is broken, and it
 * used to answer `{ ok: false }` for every possible cause — unconfigured variable, unreachable
 * host, rotated password, exhausted connection quota. The body now carries a stable `code` and
 * the redacted target so the fix is obvious without reading function logs.
 *
 * Never echoes the connection string: describeDatabaseTarget() strips credentials.
 */
export async function GET() {
  const configured = isDatabaseConfigured();

  if (!configured) {
    return Response.json(
      {
        ok: false,
        status: "not_configured",
        code: "DATABASE_NOT_CONFIGURED" satisfies DatabaseErrorCode,
        error: "متغيّر DATABASE_URL غير مضبوط في بيئة التشغيل.",
        hint:
          "في Vercel: Settings → Environment Variables → أضف DATABASE_URL (الهدف: Production + Preview، وRuntime على الأقل) ثم أعد النشر. محليًا: انسخ .env.example إلى .env.local.",
        configured: false,
        target: null,
        poolMax: process.env.PG_POOL_MAX ?? "10 (default)",
      },
      { status: 503 }
    );
  }

  try {
    await ensureStudioSchema();
    await db.execute(sql`select 1`);
    return Response.json({
      ok: true,
      status: "ready",
      configured: true,
      target: describeDatabaseTarget(),
      poolMax: process.env.PG_POOL_MAX ?? "10 (default)",
      uploadsDir: process.env.UPLOADS_DIR ?? "public/uploads (fallback)",
      time: new Date().toISOString(),
    });
  } catch (err) {
    const code = classifyDatabaseError(err) ?? "DATABASE_ERROR";
    return Response.json(
      {
        ok: false,
        status: code === "DATABASE_NOT_CONFIGURED" ? "not_configured" : "unavailable",
        code,
        error:
          code === "DATABASE_UNREACHABLE"
            ? "الخادم لا يستطيع الوصول إلى قاعدة البيانات."
            : code === "DATABASE_AUTH_FAILED"
              ? "رفضت قاعدة البيانات بيانات الاتصال."
              : code === "DATABASE_TLS_REQUIRED"
                ? "قاعدة البيانات تشترط اتصالاً مشفّراً."
                : "تعذّر تجهيز مخطط الاستوديو.",
        hint:
          code === "DATABASE_UNREACHABLE"
            ? "تأكد من المضيف والمنفذ وأن IP ضمن القائمة المسموحة."
            : code === "DATABASE_TLS_REQUIRED"
              ? 'أضف "?sslmode=require" إلى DATABASE_URL.'
              : code === "DATABASE_AUTH_FAILED"
                ? "أعد نسخ سلسلة الاتصال بعد أي تدوير للبيانات."
                : "راجع سجلات الدالة ثم أعد المحاولة.",
        configured: true,
        target: describeDatabaseTarget(),
      },
      { status: 503 }
    );
  }
}
