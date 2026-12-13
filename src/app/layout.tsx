import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { IBM_Plex_Sans_Arabic, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const ibmArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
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
