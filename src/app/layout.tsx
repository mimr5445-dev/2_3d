import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import "./globals.css";

/**
 * Self-hosted via next/font/local rather than next/font/google.
 *
 * Two reasons: (1) next/font/google makes the *build itself* a network client, so any
 * sandbox/CI/offline build dies with "Failed to fetch IBM Plex Sans Arabic" — the app can
 * then never be verified end to end; (2) the font is now served from our own origin with
 * hashed, preloaded files, so there is no third-party request on the critical path.
 * Files come from google/fonts (SIL Open Font License 1.1); the licences ship alongside.
 */
const ibmArabic = localFont({
  src: [
    { path: "./fonts/IBMPlexSansArabic-Light.ttf", weight: "300", style: "normal" },
    { path: "./fonts/IBMPlexSansArabic-Regular.ttf", weight: "400", style: "normal" },
    { path: "./fonts/IBMPlexSansArabic-Medium.ttf", weight: "500", style: "normal" },
    { path: "./fonts/IBMPlexSansArabic-SemiBold.ttf", weight: "600", style: "normal" },
    { path: "./fonts/IBMPlexSansArabic-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-arabic",
  display: "swap",
  fallback: ["Segoe UI", "Tahoma", "Noto Sans Arabic", "sans-serif"],
});

const jetbrainsMono = localFont({
  // variable file: one request covers the whole 100–800 weight axis
  src: [{ path: "./fonts/JetBrainsMono-var.ttf", weight: "100 800", style: "normal" }],
  variable: "--font-mono",
  display: "swap",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
});

export const metadata: Metadata = {
  title: "أُفُق | محرك واستوديو المحاكاة ثلاثية الأبعاد والإنتاج السينمائي",
  description:
    "منصة أُفُق (UFUQ Engine) — محرك واستوديو احترافي متكامل لبناء العوالم ثلاثية الأبعاد، تشغيل الأصول الحقيقية، المحاكاة الفيزيائية والميكانيكية، الصوت المكاني، والإخراج السينمائي، مصمم بدقة لشاشات الهاتف والحاسوب.",
  applicationName: "UFUQ Engine",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "أُفُق",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#07090d",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${ibmArabic.variable} ${jetbrainsMono.variable} dark`}
    >
      <body className="bg-[#07090d] text-slate-100 font-sans antialiased selection:bg-amber-500/30 selection:text-amber-200 overflow-x-hidden">
        {children}
      </body>
    </html>
  );
}
