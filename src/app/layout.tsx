import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { getSettings } from "@/lib/data";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings().catch(() => null);
  const name = settings?.shopName || "Barber Mafia";
  const host = process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
  return {
    metadataBase: new URL(host),
    title: { default: `${name} · Agenda tu hora`, template: `%s · ${name}` },
    description: `${name}: barbería en ${settings?.city || "Los Ángeles"}. Elige tu barbero, tu servicio y tu hora en menos de un minuto.`,
    applicationName: name,
    formatDetection: { telephone: false },
    openGraph: { type: "website", locale: "es_CL", siteName: name, title: `${name} · Agenda tu hora`, images: ["/og.jpg"] },
  };
}

export const viewport: Viewport = { themeColor: "#ff6a13", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-CL">
      <body>{children}</body>
    </html>
  );
}
