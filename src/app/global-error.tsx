"use client";

/**
 * Root-level fallback. It has to render its own <html>/<body> because it replaces the root
 * layout when that layout itself throws.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="ar" dir="rtl">
      <body
        style={{
          margin: 0,
          background: "#07090d",
          color: "#e2e8f0",
          fontFamily: "'IBM Plex Sans Arabic', system-ui, sans-serif",
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
        }}
      >
        <div style={{ maxWidth: 560, textAlign: "center" }}>
          <h1 style={{ fontSize: 22, margin: "0 0 12px" }}>خطأ غير متوقّع في التطبيق</h1>
          <p style={{ fontSize: 14, lineHeight: 1.7, color: "#94a3b8", margin: "0 0 20px" }}>
            تعذّر عرض الواجهة. أعد تحميل الصفحة، وإن بقيت المشكلة فتحقّق من متغيرات البيئة
            ومن سجلات النشر.
          </p>
          {process.env.NODE_ENV !== "production" && (
            <pre
              style={{
                textAlign: "start",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
                fontSize: 12,
                background: "#0d1117",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 12,
                padding: 16,
                color: "#f59e0b",
              }}
            >
              {error.message}
            </pre>
          )}
          <button
            onClick={reset}
            style={{
              marginTop: 20,
              background: "#f59e0b",
              color: "#000",
              border: "none",
              borderRadius: 12,
              padding: "10px 20px",
              fontSize: 14,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            إعادة المحاولة
          </button>
        </div>
      </body>
    </html>
  );
}
