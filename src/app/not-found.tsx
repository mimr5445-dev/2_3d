import Link from "next/link";
import { UfuqLogo } from "@/components/UfuqLogo";

export default function NotFound() {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center gap-6 px-6 py-16 text-center">
      <UfuqLogo size={44} />

      <div className="space-y-2">
        <p className="font-mono text-xs tracking-[0.3em] text-cyan-telemetry">404</p>
        <h1 className="text-2xl font-semibold text-slate-100">
          هذه الصفحة غير موجودة في الاستوديو
        </h1>
        <p className="max-w-md text-sm leading-relaxed text-slate-400">
          قد يكون المشروع حُذف، أو أن الرابط مكتوب بشكل خاطئ. من هنا يمكنك العودة إلى مركز
          المشاريع أو بدء مشهد جديد.
        </p>
      </div>

      <div className="flex items-center gap-3">
        <Link
          href="/"
          className="rounded-xl bg-amber-cinema px-5 py-2.5 text-sm font-semibold text-black transition hover:brightness-110"
        >
          مركز المشاريع
        </Link>
        <Link
          href="/studio"
          className="rounded-xl border border-line px-5 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-panel"
        >
          فتح الاستوديو
        </Link>
      </div>
    </div>
  );
}
