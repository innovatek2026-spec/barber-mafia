import type { Metadata } from "next";
import SuperApp from "@/components/super-app";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Super-admin", robots: { index: false } };

export default function SuperPage() {
  return <SuperApp />;
}
