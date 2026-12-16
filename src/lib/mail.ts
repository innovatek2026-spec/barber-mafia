import nodemailer from "nodemailer";
import { PLATFORM } from "./platform";

// Email goes out through SMTP (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, optional MAIL_FROM).
// Local tests only: MAIL_OUTBOX=<file> writes each email as a JSON line there instead of sending it.
const env = (key: string) => process.env[key]?.trim() ?? "";
export const mailReady = () => Boolean(env("MAIL_OUTBOX") || (env("SMTP_HOST") && env("SMTP_USER") && env("SMTP_PASS")));

export async function sendMail(to: string, subject: string, text: string, fromName: string = PLATFORM.name) {
  if (env("MAIL_OUTBOX") && process.env.VERCEL !== "1") {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(env("MAIL_OUTBOX"), `${JSON.stringify({ to, subject, text, at: new Date().toISOString() })}\n`);
    return;
  }
  if (!mailReady()) throw new Error("El envío de correos no está configurado.");
  const port = Number(env("SMTP_PORT")) || 587;
  const transport = nodemailer.createTransport({ host: env("SMTP_HOST"), port, secure: port === 465, auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS") }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
  const name = fromName.replace(/["<>]/g, "");
  await transport.sendMail({ from: env("MAIL_FROM") || `${name} <${env("SMTP_USER")}>`, to, subject, text });
}
