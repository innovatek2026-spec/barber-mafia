import { clearSession, readSession, setSession } from "@/lib/auth";
import { startTrial } from "@/lib/billing";
import { q, tx } from "@/lib/db";
import { fail, ok, text, toChileMobile } from "@/lib/http";
import { mailReady } from "@/lib/mail";
import { checkOwnerCode, isEmail, maskEmail, sendOwnerCode } from "@/lib/owner";
import { checkPassword, hashPassword } from "@/lib/passwords";
import { superEmail } from "@/lib/platform";
import { freeSlug, getShop, getShopByOwnerEmail } from "@/lib/shop";

export const dynamic = "force-dynamic";

const DEFAULT_SERVICES = [
  { name: "Corte", description: "Corte a tijera o máquina, con terminación", price: 10000, duration: 30 },
  { name: "Corte + barba", description: "Corte y perfilado de barba", price: 14000, duration: 45 },
  { name: "Barba", description: "Perfilado y toalla caliente", price: 6000, duration: 20 },
];

export async function GET() {
  const session = await readSession("owner");
  const shop = session ? await getShop(session.id) : null;
  return ok({ loggedIn: Boolean(shop), shop: shop ? { name: shop.shopName, slug: shop.slug } : null, superAdmin: Boolean(shop && session?.sa), mailReady: mailReady() });
}

const wait = () => new Promise((resolve) => setTimeout(resolve, 400));

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const email = text(body.email, 160).toLowerCase();
  switch (body.action) {
    case "lookup": {
      if (!isEmail(email)) return fail("Revisa tu correo.");
      const shop = await getShopByOwnerEmail(email);
      if (!shop) return fail("No hay una barbería con ese correo. ¿Quieres crear una?", 404);
      return ok({ hasPassword: shop.hasPassword, canCode: mailReady(), emailHint: maskEmail(email) });
    }
    case "send-code": {
      const shop = isEmail(email) ? await getShopByOwnerEmail(email) : null;
      if (!shop) return fail("No hay una barbería con ese correo.", 404);
      if (!mailReady()) return fail("El ingreso por código no está disponible. Entra con tu contraseña.");
      try {
        await sendOwnerCode(email, shop.shopName);
      } catch (error) {
        return fail(error instanceof Error ? error.message : "No pudimos enviar el código.", 500);
      }
      return ok({ sent: true, emailHint: maskEmail(email) });
    }
    case "verify": {
      const shop = isEmail(email) ? await getShopByOwnerEmail(email) : null;
      const code = text(body.code, 10).replace(/\D/g, "");
      if (!shop || code.length !== 6 || !(await checkOwnerCode(email, code))) return fail("Código incorrecto o vencido.", 401);
      // The emailed code proves the inbox: the platform's super-admin email gets /super.
      await setSession({ role: "owner", id: shop.id, sa: email === superEmail() });
      return ok();
    }
    case "password": {
      const shop = isEmail(email) ? await getShopByOwnerEmail(email) : null;
      await wait();
      if (!shop) return fail("Correo o contraseña incorrectos.", 401);
      const [row] = await q<{ owner_password: string | null }>("select owner_password from bm_shops where id = $1", [shop.id]);
      if (!checkPassword(text(body.password, 200), row?.owner_password)) return fail("Correo o contraseña incorrectos.", 401);
      // Super-admin by password only for the platform's own (exempt) shop; any other shop needs the emailed code.
      await setSession({ role: "owner", id: shop.id, sa: email === superEmail() && shop.exempt });
      return ok();
    }
    case "signup": {
      const shopName = text(body.shopName, 60);
      const password = text(body.password, 200);
      if (shopName.length < 3) return fail("Escribe el nombre de tu barbería.");
      if (!isEmail(email)) return fail("Revisa tu correo.");
      const whatsapp = toChileMobile(text(body.whatsapp, 30));
      if (!whatsapp) return fail(text(body.whatsapp, 30) ? "Revisa el WhatsApp de la barbería: debe ser un celular chileno (ej: +56 9 4426 8291)." : "Escribe el WhatsApp de la barbería (ej: +56 9 4426 8291).");
      if (password.length < 8) return fail("La contraseña debe tener al menos 8 caracteres.");
      if (body.accept !== true) return fail("Acepta los términos para continuar.");
      if (email === superEmail()) return fail("Ese correo ya tiene una barbería. Ingresa con él.", 409);
      if (await getShopByOwnerEmail(email)) return fail("Ese correo ya tiene una barbería. Ingresa con él.", 409);
      const slug = await freeSlug(shopName);
      try {
        const shopId = await tx(async (client) => {
          const { rows } = await client.query(
            "insert into bm_shops (slug, shop_name, city, owner_email, owner_password, plan_status, tagline, whatsapp) values ($1,$2,$3,$4,$5,'trial',$6,$7) returning id",
            [slug, shopName, text(body.city, 60), email, hashPassword(password), "Agenda tu hora en línea", whatsapp],
          );
          const id = Number(rows[0].id);
          await startTrial(client, id);
          for (const [i, s] of DEFAULT_SERVICES.entries()) {
            await client.query("insert into bm_services (shop_id, name, description, price, duration, sort) values ($1,$2,$3,$4,$5,$6)", [id, s.name, s.description, s.price, s.duration, i]);
          }
          return id;
        });
        await setSession({ role: "owner", id: shopId, sa: false });
        return ok({ slug });
      } catch (error) {
        if ((error as { code?: string }).code === "23505") return fail("Ese correo ya tiene una barbería. Ingresa con él.", 409);
        throw error;
      }
    }
    case "logout":
      await clearSession("owner");
      return ok();
    default:
      return fail("Acción no válida.");
  }
}
