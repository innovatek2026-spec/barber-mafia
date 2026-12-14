import nodemailer from "nodemailer";
import { getSettings } from "./data";

// Email goes out through SMTP (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, optional MAIL_FROM).
const env = (key: string) => process.env[key]?.trim() ?? "";
export const mailReady = () => Boolean(env("SMTP_HOST") && env("SMTP_USER") && env("SMTP_PASS"));

export async function sendMail(to: string, subject: string, text: string) {
  if (!mailReady()) throw new Error("El envío de correos no está configurado.");
  const port = Number(env("SMTP_PORT")) || 587;
  const transport = nodemailer.createTransport({ host: env("SMTP_HOST"), port, secure: port === 465, auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS") }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
  const shop = (await getSettings().catch(() => null))?.shopName || "Barber Mafia";
  const fromName = shop.replace(/["<>]/g, "");
  await transport.sendMail({ from: env("MAIL_FROM") || `${fromName} <${env("SMTP_USER")}>`, to, subject, text });
}
