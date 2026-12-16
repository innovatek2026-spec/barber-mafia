import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CitaView from "@/components/cita";
import { citaByToken } from "@/lib/rsvp";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export const metadata: Metadata = { title: { absolute: "Tu cita" }, robots: { index: false, follow: false } };

// The client's own link (from the reminder and the booking): appointment, deposit, stamps, "Voy" / "Cancelar".
export default async function CitaPage({ params, searchParams }: Props) {
  const { token } = await params;
  const query = await searchParams;
  const data = await citaByToken(token, query.pago === "mp");
  if (!data) notFound();
  return <CitaView token={token} initial={data} failed={query.mp === "fallo"} />;
}
