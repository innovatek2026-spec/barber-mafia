import type { Metadata } from "next";
import BarberApp from "@/components/barber-app";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Portal del barbero", robots: { index: false } };

export default function BarberPage() {
  return <BarberApp />;
}
