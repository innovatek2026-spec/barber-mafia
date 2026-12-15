import { ready } from "./db";

// Every booking carries an unguessable code (80 random bits) used in its card URL, so cards
// can't be listed by counting booking numbers. The platform schema creates it with each booking.
export const ensureBookingCodes = () => ready();
export const isCode = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{20}$/.test(value);
