import { clearSession, readSession, setSession } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { q } from "@/lib/db";
import { fail, ok, text } from "@/lib/http";
import { checkOwnerCode, loginMode, sendOwnerCode } from "@/lib/owner";
import { checkPassword, hashPassword } from "@/lib/passwords";

export const dynamic = "force-dynamic";

export async function GET() {
  const mode = await loginMode();
  return ok({ loggedIn: Boolean(await readSession("owner")), mode: mode.mode, hasPassword: mode.hasPassword, emailHint: mode.emailHint });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const mode = await loginMode();
  switch (body.action) {
    case "send-code": {
      if (mode.mode !== "code") return fail("El ingreso por código no está disponible.");
      try {
        await sendOwnerCode(mode.email, (await getSettings()).shopName);
      } catch (error) {
        return fail(error instanceof Error ? error.message : "No pudimos enviar el código.", 500);
      }
      return ok({ sent: true, emailHint: mode.emailHint });
    }
    case "verify": {
      const code = text(body.code, 10).replace(/\D/g, "");
      if (code.length !== 6 || !(await checkOwnerCode(mode.email, code))) return fail("Código incorrecto o vencido.", 401);
      await setSession("owner", 1);
      return ok();
    }
    case "password": {
      const [row] = await q<{ owner_password: string | null }>("select owner_password from bm_settings where id = 1");
      await new Promise((resolve) => setTimeout(resolve, 400));
      if (!checkPassword(text(body.password, 200), row?.owner_password)) return fail("Contraseña incorrecta.", 401);
      await setSession("owner", 1);
      return ok();
    }
    case "setup": {
      // Only while there is no way to email a code and no password yet: the first visitor sets it.
      if (mode.mode !== "setup") return fail("La contraseña ya fue creada.", 409);
      const password = text(body.password, 200);
      if (password.length < 8) return fail("Usa al menos 8 caracteres.");
      const updated = await q("update bm_settings set owner_password = $1, updated_at = now() where id = 1 and owner_password is null returning id", [hashPassword(password)]);
      if (!updated.length) return fail("La contraseña ya fue creada.", 409);
      await setSession("owner", 1);
      return ok();
    }
    case "logout":
      await clearSession("owner");
      return ok();
    default:
      return fail("Acción no válida.");
  }
}
