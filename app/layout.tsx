import "./globals.css";
import type { Metadata, Viewport } from "next";
import Nav, { Footer } from "@/components/Nav";
import { LangProvider } from "@/lib/lang";
export const metadata: Metadata = { title: "RESTORA - Restaurant ordering, reservations and kitchen", description: "Complete restaurant management and online ordering platform.", icons: { icon: "/favicon.png", apple: "/icon-192.png" }, manifest: "/manifest.webmanifest" };
export const viewport: Viewport = { themeColor: "#c94a14", width: "device-width", initialScale: 1 };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body><a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">{"تخطَّ إلى المحتوى"}</a><LangProvider><Nav /><main id="main" className="mx-auto max-w-6xl px-4 py-6">{children}</main><Footer /></LangProvider><footer style={{textAlign:"center",padding:"14px 16px",fontSize:13,opacity:0.75}}><span dir="rtl" lang="ar">© احمد عصام محمد توفيق حسن</span></footer></body></html>);
}
