export type DayHours = { open: boolean; start: string; end: string; breaks: { start: string; end: string }[] };
export type Schedule = DayHours[]; // index 0 = Sunday
export type Settings = { shopName: string; tagline: string; city: string; address: string; whatsapp: string; instagram: string; ownerEmail: string; slotStep: number; bookingDays: number };
export type Barber = { id: number; name: string; specialty: string; photo: string; photoId: number | null; sort: number; active: boolean; schedule: Schedule; email: string; hasLogin: boolean };
export type Service = { id: number; name: string; description: string; price: number; duration: number; photo: string; photoId: number | null; caption: string; sort: number; active: boolean };
export type Block = { id: number; barberId: number | null; startDate: string; endDate: string; startTime: string | null; endTime: string | null; reason: string };
export type Booking = { id: number; barberId: number; serviceId: number | null; barberName: string; serviceName: string; price: number; duration: number; date: string; time: string; endTime: string; name: string; phone: string; email: string; status: "confirmada" | "realizada" | "cancelada"; createdAt: string; code: string; waConfirmed?: boolean };
export type PublicBarber = Pick<Barber, "id" | "name" | "specialty" | "photo"> & { workDays: boolean[] };
export type PublicService = Pick<Service, "id" | "name" | "description" | "price" | "duration" | "photo" | "caption">;
export type PublicSettings = Pick<Settings, "shopName" | "tagline" | "city" | "address" | "whatsapp" | "instagram" | "bookingDays">;
