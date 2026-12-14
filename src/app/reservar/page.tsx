import type { Metadata } from "next";
import Booking from "@/components/booking";
import { loadPublic } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reserva tu hora" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function ReservePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const data = await loadPublic();
  return <Booking {...data} preset={{ barberId: Number(one(query.barbero)) || 0, serviceId: Number(one(query.servicio)) || 0, phone: one(query.tel).slice(0, 30), name: one(query.nombre).slice(0, 100) }} />;
}
