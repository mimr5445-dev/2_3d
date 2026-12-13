"use client";

import { useEffect } from "react";
import Link from "next/link";
import { UfuqLogo } from "@/components/UfuqLogo";

/**
 * Segment error boundary.
 *
 * Every page queries PostgreSQL with no try/catch, so a dead or unconfigured database used to
 * render the raw Next.js stack page. This keeps the failure inside the app shell and gives the
 * user a retry instead.
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[ufuq] page error:", error);
  }, [error]);

  const isProd = process.env.NODE_ENV === "production";

  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center gap-6 px-6 py-16 text-center">
      <UfuqLogo size={44} />

      <div className="max-w-xl space-y-3">
        <h1 className="text-2xl font-semibold text-slate-100">
          تعذّر تحميل هذه الصفحة
        </h1>
        <p className="text-sm leading-relaxed text-slate-400">
          فشل الاتصال بقاعدة البيانات أو بمسار الخادم. جرّب إعادة المحاولة؛ وإن تكرّر
          فالأرجح أن متغير{" "}
          <code className="px-1.5 py-0.5 rounded bg-panel-elevated text-cyan-telemetry font-mono text-xs">
            DATABASE_URL
          </code>{" "}
          غير مضبوط في بيئة التشغيل.
        </p>
      </div>

      {!isProd && (
        <pre className="max-w-2xl overflow-auto rounded-xl border border-line bg-panel p-4 text-start text-xs leading-relaxed text-amber-cinema/90 font-mono">
          {error.message}
          {error.stack ? `\n\n${error.stack}` : ""}
        </pre>
      )}

      {isProd && error.digest && (
        <p className="font-mono text-[11px] text-slate-600">digest: {error.digest}</p>
      )}

      <div className="flex items-center gap-3">
        <button
          onClick={reset}
          className="rounded-xl bg-amber-cinema px-5 py-2.5 text-sm font-semibold text-black transition hover:brightness-110"
        >
          إعادة المحاولة
        </button>
        <Link
          href="/"
          className="rounded-xl border border-line px-5 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-panel"
        >
          العودة للمركز
        </Link>
      </div>
    </div>
  );
}
