-- ESQUEMA CORREGIDO para CoreID — reemplaza cualquier versión anterior.
-- Los nombres de columna coinciden exactamente con lo que common.js envía
-- (después de pasar por userToRow/cardToRow/requestToRow/scanToRow).

drop table if exists escaneos;
drop table if exists solicitudes;
drop table if exists carnets;
drop table if exists usuarios;

create table usuarios (
  id text primary key,              -- ej. "USR-AB12-CD34" (lo genera uid() en el navegador)
  name text not null,
  email text unique not null,
  password text not null,           -- demo: texto plano, solo para la simulación
  role text not null check (role in ('admin','usuario')),
  org_name text,
  created_at timestamptz default now()
);

create table carnets (
  id text primary key,              -- ej. "ID-AB12-CD34"
  nombre text not null,
  org text,
  cargo text,
  vence text,                       -- se guarda como texto DD/MM/AAAA (así lo valida el JS)
  estado text not null default 'activa' check (estado in ('activa','suspendida','vencida','revocada')),
  foto text,                        -- data URL de la foto (recortada)
  logo text,                        -- data URL del logo de la institución
  send_email text,
  send_phone text,
  emision text,                     -- YYYY-MM-DD (string)
  firma text,
  issued_by text,
  created_at timestamptz default now()
);

create table solicitudes (
  id text primary key,              -- ej. "SOL-AB12-CD34"
  card_data jsonb not null,         -- el objeto pendingCard completo
  estado text not null default 'pendiente' check (estado in ('pendiente','aprobada','rechazada')),
  requested_by text,
  requested_by_org text,
  created_at timestamptz default now(),
  reviewed_at timestamptz
);

create table escaneos (
  id bigint generated always as identity primary key,
  carnet_id text,                   -- id del carnet escaneado (o 'N/D' si el QR era inválido)
  nombre text,
  estado text,
  result_label text,
  auth_ok boolean,
  timestamp timestamptz default now()
);

-- Seguridad básica: habilitar RLS y permitir lectura/escritura abierta por
-- ahora (esto es una demo sin autenticación de Supabase todavía — cuando
-- migremos signup/login a supabase.auth, aquí se restringe por usuario).
alter table usuarios enable row level security;
alter table carnets enable row level security;
alter table solicitudes enable row level security;
alter table escaneos enable row level security;

create policy "acceso abierto demo - usuarios" on usuarios for all using (true) with check (true);
create policy "acceso abierto demo - carnets" on carnets for all using (true) with check (true);
create policy "acceso abierto demo - solicitudes" on solicitudes for all using (true) with check (true);
create policy "acceso abierto demo - escaneos" on escaneos for all using (true) with check (true);
