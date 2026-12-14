import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `s1$${salt.toString("base64")}$${scryptSync(password, salt, 32).toString("base64")}`;
}
export function checkPassword(password: string, stored: string | null | undefined) {
  if (!stored) return false;
  const [tag, salt, hash] = stored.split("$");
  if (tag !== "s1" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = scryptSync(password, Buffer.from(salt, "base64"), expected.length);
  return timingSafeEqual(expected, actual);
}
