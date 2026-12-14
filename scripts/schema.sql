-- Barber Mafia: one barbershop, its own database. Every table starts with bm_.
create extension if not exists btree_gist;

create table if not exists bm_settings (
  id int primary key default 1 check (id = 1),
  shop_name text not null default 'Barber Mafia',
  tagline text not null default 'Cortes, barba y navaja en Los Ángeles',
  city text not null default 'Los Ángeles',
  address text not null default '',
  whatsapp text not null default '+56944268291',
  instagram text not null default '',
  owner_email text not null default 'cristian.chavarria26@gmail.com',
  owner_password text,
  slot_step int not null default 30,
  booking_days int not null default 30,
  updated_at timestamptz not null default now()
);

create table if not exists bm_images (
  id bigserial primary key,
  mime text not null,
  data bytea not null,
  created_at timestamptz not null default now()
);

create table if not exists bm_barbers (
  id serial primary key,
  name text not null,
  specialty text not null default '',
  photo_id bigint references bm_images(id) on delete set null,
  sort int not null default 0,
  active boolean not null default true,
  deleted boolean not null default false,
  schedule jsonb not null,
  email text,
  password_hash text,
  created_at timestamptz not null default now()
);
create unique index if not exists bm_barbers_email on bm_barbers (lower(email)) where email is not null and email <> '' and not deleted;

create table if not exists bm_services (
  id serial primary key,
  name text not null,
  description text not null default '',
  price int not null,
  duration int not null,
  photo_id bigint references bm_images(id) on delete set null,
  caption text not null default '',
  sort int not null default 0,
  active boolean not null default true,
  deleted boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists bm_blocks (
  id serial primary key,
  barber_id int references bm_barbers(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  start_time text,
  end_time text,
  reason text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists bm_bookings (
  id serial primary key,
  barber_id int not null references bm_barbers(id),
  service_id int references bm_services(id),
  barber_name text not null,
  service_name text not null,
  price int not null,
  duration int not null,
  day date not null,
  start_min int not null,
  end_min int not null,
  client_name text not null,
  client_phone text not null,
  client_email text not null default '',
  status text not null default 'confirmada' check (status in ('confirmada', 'realizada', 'cancelada')),
  created_at timestamptz not null default now(),
  constraint bm_no_double_booking exclude using gist (barber_id with =, day with =, int4range(start_min, end_min) with &&) where (status <> 'cancelada')
);
create index if not exists bm_bookings_day on bm_bookings (day);
-- Random code for the booking's card URL (/api/card/<code>.png); the app also adds it on first use.
alter table bm_bookings add column if not exists code text default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20);
update bm_bookings set code = substr(replace(gen_random_uuid()::text, '-', ''), 1, 20) where code is null;
create unique index if not exists bm_bookings_code on bm_bookings (code);

-- WhatsApp bot (the app also adds these on first use).
alter table bm_bookings add column if not exists wa_confirmed_at timestamptz;
alter table bm_settings add column if not exists wa_enabled boolean not null default true;
alter table bm_settings add column if not exists wa_greeting text not null default '';
create table if not exists bm_wa_chats (
  wa_id text primary key, name text not null default '', last_inbound_at timestamptz, paused_until timestamptz,
  state text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists bm_wa_events (
  id bigserial primary key, wa_id text not null default '', direction text not null, kind text not null default '',
  msg_id text, detail text not null default '', created_at timestamptz not null default now()
);
create unique index if not exists bm_wa_events_msg on bm_wa_events (msg_id) where msg_id is not null;
create index if not exists bm_wa_events_at on bm_wa_events (created_at);

create table if not exists bm_codes (
  id serial primary key,
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  used boolean not null default false,
  created_at timestamptz not null default now()
);

-- Nothing here is reachable through Supabase's public API: the app talks to Postgres directly.
alter table bm_settings enable row level security;
alter table bm_images enable row level security;
alter table bm_barbers enable row level security;
alter table bm_services enable row level security;
alter table bm_blocks enable row level security;
alter table bm_bookings enable row level security;
alter table bm_codes enable row level security;
alter table bm_wa_chats enable row level security;
alter table bm_wa_events enable row level security;
