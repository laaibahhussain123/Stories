import type { Metadata, Viewport } from "next";
import "@fontsource/noto-naskh-arabic/arabic-400.css";
import "@fontsource/noto-naskh-arabic/arabic-700.css";
import "./globals.css";
import { NavBar } from "@/components/NavBar";

export const metadata: Metadata = {
  title: "Daily Arabic Story",
  description: "One short story a day to practise beginner Modern Standard Arabic.",
  applicationName: "Daily Arabic Story",
  appleWebApp: { capable: true, title: "Arabic Story", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f5c5c",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <main className="page">{children}</main>
        <NavBar />
      </body>
    </html>
  );
}
