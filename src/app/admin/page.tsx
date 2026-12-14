import type { Metadata } from "next";
import AdminApp from "@/components/admin-app";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Administración", robots: { index: false } };

export default function AdminPage() {
  return <AdminApp />;
}
