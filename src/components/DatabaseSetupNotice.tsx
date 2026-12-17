import { describeDatabaseTarget, isDatabaseConfigured } from "@/db";
import { guidanceFor, type DatabaseErrorCode } from "@/lib/apiError";

/**
 * Shown in place of the hub and studio pages when no connection string is configured.
 *
 * Without this, an unconfigured deployment renders the generic error boundary — the visitor sees
 * "something went wrong" and has no way to learn that the fix is a single environment variable.
 * Rendering guidance is also cheaper than throwing: no error digest in the logs, no retry storm.
 */
export function DatabaseSetupNotice({ code, hint }: { code?: DatabaseErrorCode; hint?: string } = {}) {
  const target = describeDatabaseTarget();
  // The unset case is the default copy. When a caller passes a diagnosis (configured but the
  // server refused the connection, a rotated password, TLS demanded) reuse the exact same
  // wording the API returns, so a page and a fetch() can never disagree in front of the user.
  const guidance = code ? guidanceFor(code) : null;
  const headline =
    code === "DATABASE_UNREACHABLE"
      ? "لا يمكن الوصول إلى قاعدة البيانات"
      : code === "DATABASE_AUTH_FAILED"
        ? "رفضت قاعدة البيانات بيانات الاتصال"
        : code === "DATABASE_TLS_REQUIRED"
          ? "قاعدة البيانات تشترط اتصالاً مشفّراً"
          : code === "DATABASE_QUOTA_EXCEEDED"
            ? "اكتمل حدّ الاتصالات المسموح"
            : "متغيّر <span-placeholder>DATABASE_URL</span-placeholder> غير مضبوط";

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-[#070b14] text-white flex items-center justify-center p-6"
    >
      <div className="w-full max-w-2xl space-y-6">
        <header className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-amber-500/15 border border-amber-400/35 px-3 h-7 text-[11px] text-amber-200">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            تعذّر بدء الاستوديو
          </div>
          <h1 className="text-2xl font-bold">
            {headline === "متغيّر <span-placeholder>DATABASE_URL</span-placeholder> غير مضبوط" ? (
              <>
                متغيّر <span dir="ltr" className="font-mono">DATABASE_URL</span> غير مضبوط
              </>
            ) : (
              headline
            )}
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            {guidance
              ? guidance.ar
              : "طبقة البيانات في هذا المشروع هي PostgreSQL، ولا يمكن رسم المشاريع أو حفظها بدونه. التطبيق لا يفشل بصمت: هذه الرسالة تعني أن الخادم لم يستلم سلسلة اتصال، وأن باقي الواجهة سليمة."}
          </p>
          {(guidance ?? hint) && (
            <p className="text-[13px] text-amber-200/90 leading-relaxed">{hint ?? guidance?.hintAr}</p>
          )}
        </header>

        <section className="rounded-2xl bg-white/4 border border-white/10 p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-200">على النشر (Vercel)</h2>
          <ol className="list-decimal mr-5 space-y-1.5 text-[13px] text-slate-300 leading-relaxed">
            <li>
              <span className="text-slate-100">Settings → Environment Variables</span> — أضف
              <span dir="ltr" className="font-mono text-amber-200"> DATABASE_URL</span>.
            </li>
            <li>
              فعّلها للبيئات <span className="font-mono">Production</span> و
              <span className="font-mono"> Preview</span> و<span className="font-mono">Development</span>.
            </li>
            <li>
              تأكد أن الامتياز <span className="font-mono">Runtime</span> مفعّل (لا Build فقط) —
              وإلا بنى المشروع ثم انهار عند أول طلب.
            </li>
            <li>أعد النشر (Deploy → Redeploy)، ثم افتح </li>
          </ol>
          <a
            href="/api/health"
            dir="ltr"
            className="inline-block font-mono text-[12px] text-cyan-300 underline decoration-cyan-400/40"
          >
            /api/health
          </a>
        </section>

        <section className="rounded-2xl bg-white/4 border border-white/10 p-4 space-y-2">
          <h2 className="text-sm font-semibold text-slate-200">محليًا</h2>
          <p className="text-[13px] text-slate-300 leading-relaxed">
            انسخ <span dir="ltr" className="font-mono">.env.example</span> إلى{" "}
            <span dir="ltr" className="font-mono">.env.local</span> ثم شغّل الخادم. للتجارب الخفيفة
            توجد قاعدة <span dir="ltr" className="font-mono">PGLite</span> خلف جسر pg-wire:
          </p>
          <pre
            dir="ltr"
            className="mt-2 p-3 rounded-xl bg-black/50 border border-white/10 text-[12px] font-mono text-slate-200 overflow-x-auto"
          >
{`node /path/to/pgtest/serve.mjs &
DATABASE_URL=postgres://<user>:<pass>@127.0.0.1:55444/postgres \\
PG_POOL_MAX=1 npx tsx src/db/seed.ts
DATABASE_URL=... PG_POOL_MAX=1 npm run dev`}
          </pre>
          <p className="text-[12px] text-slate-500 leading-relaxed">
            ملاحظة: <span dir="ltr" className="font-mono">PG_POOL_MAX=1</span> ضروري مع الجسر
            أحادي الاتصال، وإلا علِق الخادم عند أول استعلام متزامن.
          </p>
        </section>

        <section className="rounded-2xl bg-black/40 border border-white/10 p-4 space-y-1.5">
          <h2 className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
            ما يراه الخادم الآن
          </h2>
          <dl className="text-[12px] font-mono text-slate-300 space-y-1" dir="ltr">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">DATABASE_URL set</dt>
              <dd className={isDatabaseConfigured() ? "text-emerald-300" : "text-amber-300"}>
                {String(isDatabaseConfigured())}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">code</dt>
              <dd className="text-amber-300">{code ?? "DATABASE_NOT_CONFIGURED"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">redacted target</dt>
              <dd>{target ?? "—"}</dd>
            </div>
          </dl>
          <p className="pt-1 text-[11px] text-slate-500 leading-relaxed" dir="rtl">
            لا تُعرض كلمة المرور أبدًا؛ تُخفى كل البيانات الحسّاسة من سلسلة الاتصال قبل أي رسالة.
          </p>
        </section>
      </div>
    </main>
  );
}
