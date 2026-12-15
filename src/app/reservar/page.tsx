import { redirect } from "next/navigation";
import { DEMO_SLUG } from "@/lib/schema";

export const dynamic = "force-dynamic";

// The old single-shop address (/reservar, also in WhatsApp bot links already sent) now opens the demo shop.
export default async function LegacyReserve({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) if (typeof value === "string") query.set(key, value);
  const rest = query.toString();
  redirect(`/${DEMO_SLUG}/reservar${rest ? `?${rest}` : ""}`);
}
