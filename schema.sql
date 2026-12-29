-- ==========================================================================
-- Northgate Realty — Supabase Database Schema
-- Run this entire file in the Supabase Dashboard -> SQL Editor.
--
-- IMPORTANT ADMIN SETUP:
-- 1. In Supabase Dashboard -> Authentication -> Sign In / Providers,
--    disable "Allow new users to sign up" so random visitors cannot register.
-- 2. In Authentication -> Users, manually invite/create your admin email & password.
-- 3. Only signed-in (authenticated) admin users can modify projects/units
--    or read enquiries.
-- ==========================================================================

-- Needed for gen_random_uuid() on older Postgres setups (pre-installed on Supabase)
create extension if not exists pgcrypto;

-- --------------------------------------------------------------------------
-- 1. Tables
-- --------------------------------------------------------------------------

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  location text not null check (char_length(trim(location)) > 0),
  status text not null check (char_length(trim(status)) > 0),
  description text not null default '',
  image_url text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.units (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  unit_number text not null check (char_length(trim(unit_number)) > 0),
  configuration text not null check (char_length(trim(configuration)) > 0),
  size text not null check (char_length(trim(size)) > 0),
  price numeric(12, 2) not null check (price >= 0),
  status text not null default 'available' check (status in ('available', 'booked', 'sold')),
  created_at timestamptz not null default now()
);

create index if not exists idx_units_project_id on public.units(project_id);

create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  phone text not null check (char_length(trim(phone)) > 0),
  message text not null check (char_length(trim(message)) > 0),
  created_at timestamptz not null default now()
);

-- --------------------------------------------------------------------------
-- 2. Row Level Security (RLS)
-- --------------------------------------------------------------------------

alter table public.projects enable row level security;
alter table public.units enable row level security;
alter table public.enquiries enable row level security;

-- Projects: anyone can read; only authenticated admin can insert/update/delete
drop policy if exists "Public can read projects" on public.projects;
create policy "Public can read projects"
  on public.projects for select
  using (true);

drop policy if exists "Admin can insert projects" on public.projects;
create policy "Admin can insert projects"
  on public.projects for insert
  to authenticated
  with check ((select auth.role()) = 'authenticated');

drop policy if exists "Admin can update projects" on public.projects;
create policy "Admin can update projects"
  on public.projects for update
  to authenticated
  using ((select auth.role()) = 'authenticated')
  with check ((select auth.role()) = 'authenticated');

drop policy if exists "Admin can delete projects" on public.projects;
create policy "Admin can delete projects"
  on public.projects for delete
  to authenticated
  using ((select auth.role()) = 'authenticated');

-- Units: anyone can read; only authenticated admin can insert/update/delete
drop policy if exists "Public can read units" on public.units;
create policy "Public can read units"
  on public.units for select
  using (true);

drop policy if exists "Admin can insert units" on public.units;
create policy "Admin can insert units"
  on public.units for insert
  to authenticated
  with check ((select auth.role()) = 'authenticated');

drop policy if exists "Admin can update units" on public.units;
create policy "Admin can update units"
  on public.units for update
  to authenticated
  using ((select auth.role()) = 'authenticated')
  with check ((select auth.role()) = 'authenticated');

drop policy if exists "Admin can delete units" on public.units;
create policy "Admin can delete units"
  on public.units for delete
  to authenticated
  using ((select auth.role()) = 'authenticated');

-- Enquiries: anyone can submit; only authenticated admin can read/delete
drop policy if exists "Anyone can submit enquiries" on public.enquiries;
create policy "Anyone can submit enquiries"
  on public.enquiries for insert
  to anon, authenticated
  with check (
    char_length(trim(name)) > 0
    and char_length(trim(phone)) > 0
    and char_length(trim(message)) > 0
  );

drop policy if exists "Admin can read enquiries" on public.enquiries;
create policy "Admin can read enquiries"
  on public.enquiries for select
  to authenticated
  using ((select auth.role()) = 'authenticated');

drop policy if exists "Admin can delete enquiries" on public.enquiries;
create policy "Admin can delete enquiries"
  on public.enquiries for delete
  to authenticated
  using ((select auth.role()) = 'authenticated');

-- --------------------------------------------------------------------------
-- 3. Optional Sample Seed Data (runs only if projects table is empty)
-- --------------------------------------------------------------------------

do $$
declare
  p1 uuid;
  p2 uuid;
  p3 uuid;
begin
  if not exists (select 1 from public.projects) then
    insert into public.projects (name, location, status, description, image_url)
    values (
      'Oakridge Residences',
      'Westside District',
      'Ready to Move',
      'Quiet low-rise courtyard apartments clad in stucco and natural timber.',
      ''
    ) returning id into p1;

    insert into public.projects (name, location, status, description, image_url)
    values (
      'Harborview Towers',
      'Bayfront Quarter',
      'Under Construction',
      'Mid-rise residential tower overlooking the waterfront promenade.',
      ''
    ) returning id into p2;

    insert into public.projects (name, location, status, description, image_url)
    values (
      'Meadow Park Villas',
      'North Hills',
      'Upcoming',
      'Two-level limestone townhouse villas arranged along a pedestrian lane.',
      ''
    ) returning id into p3;

    insert into public.units (project_id, unit_number, configuration, size, price, status) values
      (p1, 'A-101', '2 BHK', '1,120 sq ft', 420000, 'available'),
      (p1, 'A-204', '2 BHK', '1,150 sq ft', 435000, 'booked'),
      (p1, 'B-302', '3 BHK', '1,480 sq ft', 545000, 'available'),
      (p1, 'B-401', '3 BHK', '1,510 sq ft', 565000, 'sold'),
      (p2, 'T1-402', '1 BHK', '740 sq ft', 310000, 'available'),
      (p2, 'T1-705', '2 BHK', '1,080 sq ft', 455000, 'available'),
      (p2, 'T1-1003', '3 BHK', '1,620 sq ft', 640000, 'booked'),
      (p2, 'T1-1201', '3 BHK', '1,680 sq ft', 690000, 'available'),
      (p3, 'V-01', '3 BHK Villa', '2,100 sq ft', 780000, 'available'),
      (p3, 'V-02', '3 BHK Villa', '2,100 sq ft', 785000, 'sold'),
      (p3, 'V-03', '4 BHK Villa', '2,480 sq ft', 895000, 'available'),
      (p3, 'V-04', '4 BHK Villa', '2,520 sq ft', 915000, 'booked');
  end if;
end $$;
