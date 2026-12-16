import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Booking from "@/components/booking";
import { Unavailable } from "@/components/unavailable";
import { publicShop } from "@/lib/guard";
import { isSuspended, isUnpublished } from "@/lib/shop";
import { loadPublic } from "@/lib/site";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const shop = await publicShop((await params).slug);
  return { title: { absolute: shop ? `Reserva tu hora · ${shop.shopName}` : "Barbería no encontrada" } };
}

export default async function ReservePage({ params, searchParams }: Props) {
  const shop = await publicShop((await params).slug);
  if (!shop) notFound();
  if (isUnpublished(shop)) return <Unavailable name={shop.shopName} unpublished />;
  if (isSuspended(shop)) return <Unavailable name={shop.shopName} />;
  const query = await searchParams;
  const data = await loadPublic(shop);
  return <Booking {...data} preset={{ barberId: Number(one(query.barbero)) || 0, serviceId: Number(one(query.servicio)) || 0, phone: one(query.tel).slice(0, 30), name: one(query.nombre).slice(0, 100) }} />;
}
