export type DayHours = { open: boolean; start: string; end: string; breaks: { start: string; end: string }[] };
export type Schedule = DayHours[]; // index 0 = Sunday
export type PlanStatus = "trial" | "active" | "suspended";
export type Settings = { id: number; slug: string; shopName: string; tagline: string; city: string; address: string; whatsapp: string; instagram: string; ownerEmail: string; slotStep: number; bookingDays: number; planStatus: PlanStatus; exempt: boolean; emailVerified: boolean };
export type Barber = { id: number; shopId: number; name: string; specialty: string; bio: string; photo: string; photoId: number | null; sort: number; active: boolean; schedule: Schedule; email: string; phone: string; hasLogin: boolean };
export type Service = { id: number; name: string; description: string; price: number; duration: number; photo: string; photoId: number | null; caption: string; sort: number; active: boolean };
export type Block = { id: number; barberId: number | null; startDate: string; endDate: string; startTime: string | null; endTime: string | null; reason: string };
export type Booking = {
  id: number; barberId: number; serviceId: number | null; barberName: string; serviceName: string; price: number; duration: number; date: string; time: string; endTime: string;
  name: string; phone: string; email: string; status: "confirmada" | "realizada" | "cancelada"; createdAt: string; code: string; waConfirmed?: boolean;
  /** The barber confirmed the booking (and the client got the confirmation by WhatsApp or the share sheet). */
  barberConfirmed?: boolean; confirmChannel?: string | null;
  /** Added by hand by the barber/owner (walk-in) instead of the online page. */
  source?: "online" | "manual";
  /** The day-before reminder was sent (the barber opened WhatsApp with it). */
  reminded?: boolean;
};
export type PublicBarber = Pick<Barber, "id" | "name" | "specialty" | "bio" | "photo"> & { workDays: boolean[] };
export type PublicService = Pick<Service, "id" | "name" | "description" | "price" | "duration" | "photo" | "caption">;
export type PublicSettings = Pick<Settings, "slug" | "shopName" | "tagline" | "city" | "address" | "whatsapp" | "instagram" | "bookingDays">;
