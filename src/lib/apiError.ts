import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError, describeDatabaseTarget, isDatabaseConfigured } from "@/db";

/**
 * One mapping from low-level database failures to answers an operator can act on.
 *
 * Before this, every route caught its DB error and returned a 500 with a generic Arabic string,
 * while /api/health said only `{ ok: false }`. An unconfigured deployment therefore looked
 * identical to a broken query, a bad password, or a sleeping Neon branch — and the actual cause
 * (a missing runtime variable) was only visible in server logs that a Vercel operator rarely
 * opens first.
 *
 * Codes are stable so the UI can branch on them instead of string-matching Arabic prose.
 */
export type DatabaseErrorCode =
  | "DATABASE_NOT_CONFIGURED"
  | "DATABASE_UNREACHABLE"
  | "DATABASE_AUTH_FAILED"
  | "DATABASE_TLS_REQUIRED"
  | "DATABASE_QUOTA_EXCEEDED";

const CODE_BY_SQLSTATE: Record<string, DatabaseErrorCode> = {
  "28P01": "DATABASE_AUTH_FAILED",
  "28000": "DATABASE_AUTH_FAILED",
  "3D000": "DATABASE_AUTH_FAILED", // database does not exist
  "08004": "DATABASE_QUOTA_EXCEEDED", // too many connections / rejected
  "53300": "DATABASE_QUOTA_EXCEEDED",
};

export function classifyDatabaseError(err: unknown): DatabaseErrorCode | null {
  if (err instanceof DatabaseNotConfiguredError || !isDatabaseConfigured()) {
    return "DATABASE_NOT_CONFIGURED";
  }
  const anyErr = err as { code?: string; errno?: string; message?: string };
  const sqlstate = anyErr?.code;
  if (typeof sqlstate === "string" && CODE_BY_SQLSTATE[sqlstate]) {
    return CODE_BY_SQLSTATE[sqlstate];
  }
  // pg surfaces transport problems as Node errno/strings rather than SQLSTATEs.
  const needle = `${sqlstate ?? ""} ${anyErr?.errno ?? ""} ${anyErr?.message ?? ""}`.toLowerCase();
  if (
    needle.includes("econnrefused") ||
    needle.includes("econnreset") ||
    needle.includes("etimedout") ||
    needle.includes("enotfound") ||
    needle.includes("eai_again") ||
    needle.includes("connection terminated") ||
    needle.includes("timeout")
  ) {
    return "DATABASE_UNREACHABLE";
  }
  if (needle.includes("self-signed") || needle.includes("ssl")) {
    return "DATABASE_TLS_REQUIRED";
  }
  return null;
}

const GUIDANCE: Record<DatabaseErrorCode, { ar: string; hintAr: string; status: number }> = {
  DATABASE_NOT_CONFIGURED: {
    ar: "متغيّر DATABASE_URL غير مضبوط في بيئة التشغيل.",
    hintAr:
      "في Vercel: Settings → Environment Variables → أضف DATABASE_URL بامتياز Production وPreview وDevelopment (الهدف Runtime على الأقل)، ثم أعد النشر. محليًا: أنشئ .env من .env.example.",
    status: 503,
  },
  DATABASE_UNREACHABLE: {
    ar: "الخادم لا يستطيع الوصول إلى قاعدة البيانات.",
    hintAr:
      "تأكد أن المضيف يقبل اتصالات من الخارج، وأن المنفذ 5432 مفتوح، وأن عنوان IP لديك ضمن القائمة المسموحة (Neon/Vercel Postgres تحتاج ذلك أحيانًا).",
    status: 503,
  },
  DATABASE_AUTH_FAILED: {
    ar: "رفضت قاعدة البيانات كلمة المرور أو اسم المستخدم.",
    hintAr:
      "أعد نسخ سلسلة الاتصال كاملة من مزوّد القاعدة بعد أي تدوير للبيانات، وانتبه أن تكون مرمّزة (password) دون مسافات زائدة.",
    status: 503,
  },
  DATABASE_TLS_REQUIRED: {
    ar: "قاعدة البيانات تشترط اتصالاً مشفّراً (SSL).",
    hintAr: 'أضف "?sslmode=require" إلى نهاية DATABASE_URL أو فعّلها من إعدادات المزوّد.',
    status: 503,
  },
  DATABASE_QUOTA_EXCEEDED: {
    ar: "خطة قاعدة البيانات لا تحتمل المزيد من الاتصالات.",
    hintAr:
      "اضبط PG_POOL_MAX=1 على الخادم اللاتوظيفي، وقلّل عدد النسخ المتزامنة، أو رقِّ خطة المزوّد.",
    status: 503,
  },
};

/** Shared prose so a page and an API response never disagree about the same failure. */
export function guidanceFor(code: DatabaseErrorCode): { ar: string; hintAr: string; status: number } {
  return GUIDANCE[code];
}

/**
 * Returns a response when `err` is database-shaped, or null when the caller should keep its own
 * generic handling (validation bugs, programmer errors, and so on must not be mislabelled as
 * infrastructure problems).
 */
export function databaseErrorResponse(err: unknown): NextResponse | null {
  const code = classifyDatabaseError(err);
  if (!code) return null;
  const guidance = GUIDANCE[code];
  return NextResponse.json(
    {
      error: guidance.ar,
      code,
      hint: guidance.hintAr,
      // null when unset; never includes credentials
      target: describeDatabaseTarget(),
      configured: isDatabaseConfigured(),
    },
    { status: guidance.status }
  );
}

/** The 503 body for endpoints that want to fail fast before touching the pool. */
export function databaseNotConfiguredResponse(): NextResponse {
  const guidance = GUIDANCE.DATABASE_NOT_CONFIGURED;
  return NextResponse.json(
    {
      error: guidance.ar,
      code: "DATABASE_NOT_CONFIGURED",
      hint: guidance.hintAr,
      target: describeDatabaseTarget(),
      configured: false,
    },
    { status: guidance.status }
  );
}
