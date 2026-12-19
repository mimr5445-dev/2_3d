import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  RefreshCw,
  Smartphone,
} from "lucide-react";
import {
  checkForAndroidUpdate,
  installApkUpdate,
  type UpdateCheckResult,
} from "./updates";
import type { UpdateMetadataError } from "./updateMetadata";

const metadataMessages: Record<Exclude<UpdateMetadataError, null>, string> = {
  "missing-apk": "لم يحتوِ Release على ملف ufuq-android-release.apk.",
  "invalid-apk-url": "رابط ملف APK في Release غير مسموح به.",
  "missing-metadata": "أضف UFUQ-VERSION-CODE وUFUQ-SHA256 إلى وصف Release.",
  "hash-conflict": "قيمة SHA-256 في Release غير متطابقة؛ أوقف التثبيت وراجع الملف.",
};

function errorMessage(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : "";
  if (message.includes("404")) return "لم يتم العثور على إصدار Android.";
  if (
    message.includes("install") ||
    message.includes("APK") ||
    message.includes("update") ||
    message.includes("prepare")
  ) {
    return "تعذّر تجهيز ملف APK. تحقق من الاتصال ومن بيانات Release.";
  }
  return "تعذّر فحص التحديثات. تحقق من الاتصال وحاول مرة أخرى.";
}

export default function UpdateCenter() {
  const [result, setResult] = useState<UpdateCheckResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [installing, setInstalling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      setResult(await checkForAndroidUpdate());
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    checkForAndroidUpdate()
      .then((next) => {
        if (active) setResult(next);
      })
      .catch((cause) => {
        if (active) setError(errorMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleInstall() {
    if (!result?.update) return;
    setInstalling(true);
    setError(null);
    setNotice(null);
    try {
      await installApkUpdate(result.update);
      setNotice(
        "تم تنزيل الملف والتحقق منه وفتح شاشة تثبيت Android. أكمل التثبيت بموافقتك من نظام Android."
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setInstalling(false);
    }
  }

  const update = result?.update;
  const releaseUrl = result?.release?.html_url;
  const safeReleaseUrl = releaseUrl?.startsWith("https://github.com/")
    ? releaseUrl
    : null;

  return (
    <main className="min-h-dvh bg-[#07090d] studio-grid-bg text-slate-100 pb-[calc(2rem+var(--safe-bottom))]">
      <div className="mx-auto max-w-2xl px-4 pt-[calc(1rem+var(--safe-top))] space-y-5">
        <header className="flex items-center justify-between gap-3">
          <a
            href="#/"
            className="inline-flex h-9 items-center rounded-lg border border-white/12 px-3 text-sm text-slate-300 hover:bg-white/8"
          >
            العودة إلى أُفُق
          </a>
          <h1 className="text-xl font-bold">الإصدارات والتحديث</h1>
        </header>

        <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/5 p-3">
          <p className="text-sm font-bold text-cyan-200">ما الجديد في 1.1.0؟</p>
          <p className="mt-1 text-xs leading-5 text-slate-400">
            محرر شخصيات ثلاثية الأبعاد مع معاينة مباشرة، تخصيص المظهر والأطراف، وتصدير GLB وحركات مدمجة.
          </p>
        </div>

        <section className="studio-glass-strong rounded-2xl border border-white/10 p-5 space-y-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300">
              <Smartphone className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm text-slate-400">الإصدار المثبت حاليًا</p>
              <p className="text-lg font-bold" dir="ltr">
                {result ? `${result.current.versionName} (${result.current.versionCode})` : "جارٍ القراءة…"}
              </p>
            </div>
          </div>

          {loading && (
            <div className="flex items-center gap-2 text-sm text-slate-300" role="status">
              <RefreshCw className="h-4 w-4 animate-spin" />
              جارٍ فحص GitHub Releases…
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-400/25 bg-red-400/10 p-3 text-sm text-red-200" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/10 p-3 text-sm text-emerald-200" role="status">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {!loading && result && !result.release && (
            <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-sm leading-6 text-slate-300">
              لا توجد إصدارات Android منشورة بعد. ستظهر هنا عند نشر إصدار عام على GitHub Releases.
            </div>
          )}

          {!loading && result?.release && update && (
            <div className="space-y-3 border-t border-white/10 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm text-slate-400">أحدث إصدار منشور</p>
                  <p className="font-bold" dir="ltr">
                    {update.versionName}
                    {update.versionCode !== null ? ` (${update.versionCode})` : ""}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    update.updateAvailable
                      ? "bg-amber-500/15 text-amber-300"
                      : "bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  {update.updateAvailable ? "تحديث متاح" : "التطبيق محدّث"}
                </span>
              </div>

              {update.updateAvailable && update.canInstall && (
                <button
                  type="button"
                  onClick={() => void handleInstall()}
                  disabled={installing}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:cursor-wait disabled:opacity-60"
                >
                  <Download className="h-4 w-4" />
                  {installing ? "جارٍ التحقق وتنزيل APK…" : "تنزيل APK وتثبيت التحديث"}
                </button>
              )}

              {update.updateAvailable && !update.canInstall && (
                <div className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-sm leading-6 text-amber-100">
                  {!result.isNativeAndroid
                    ? "التثبيت المباشر متاح داخل تطبيق Android فقط. افتحه على جهازك."
                    : update.metadataError
                      ? metadataMessages[update.metadataError]
                      : "بيانات التحديث غير مكتملة؛ راجع وصف Release."}
                </div>
              )}

              {!update.updateAvailable && (
                <p className="text-sm text-slate-400">لا تحتاج إلى تثبيت نسخة جديدة الآن.</p>
              )}
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-xs leading-5 text-slate-400">
            بعد ضغط زر التحميل، سيتحقق التطبيق من SHA-256 ثم يفتح شاشة تأكيد تثبيت Android.
            لن يتم تثبيت أي شيء صامتًا بدون موافقتك.
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading || installing}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/12 px-3 text-sm text-slate-200 hover:bg-white/8 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              فحص مرة أخرى
            </button>
            {safeReleaseUrl && (
              <a
                href={safeReleaseUrl}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-cyan-300 hover:text-cyan-200"
              >
                صفحة Release على GitHub
              </a>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
