-- BioPulse initial schema. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null unique,
  phone text,
  department text,
  introduction text,
  designation text default 'Team Member',
  role text not null default 'member' check (role in ('admin','member')),
  approval_status text not null default 'pending' check (approval_status in ('pending','approved','rejected')),
  member_code text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists dob date;
alter table public.profiles add column if not exists gender text;
alter table public.profiles add column if not exists address text;
alter table public.profiles add column if not exists qualification text;
alter table public.profiles add column if not exists skills text;
alter table public.profiles add column if not exists interests text;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text default 'Research',
  description text,
  status text not null default 'Planning' check (status in ('Planning','In Progress','Completed','On Hold')),
  progress integer not null default 0 check(progress between 0 and 100),
  deadline date,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_members (
  project_id uuid references public.projects(id) on delete cascade,
  member_id uuid references public.profiles(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key(project_id,member_id)
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  storage_path text not null unique,
  mime_type text,
  size_bytes bigint,
  project_id uuid references public.projects(id) on delete set null,
  uploaded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check(length(trim(body)) > 0 and length(body) <= 5000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  kind text default 'info',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  action text not null,
  target_type text,
  target_id text,
  details jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Explicit join-request and messaging structures for the complete portal.
create table if not exists public.join_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  status text not null default 'PENDING' check(status in ('PENDING','APPROVED','REJECTED')),
  designation text,
  admin_notes text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  role text not null check(role in ('admin','member'))
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  title text,
  is_group boolean not null default false,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid references public.conversations(id) on delete cascade,
  member_id uuid references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key(conversation_id,member_id)
);

create table if not exists public.id_cards (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null unique references public.profiles(id) on delete cascade,
  member_code text not null unique,
  qr_payload text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.company_settings (
  id integer primary key default 1 check(id=1),
  company_name text not null default 'BioPulse',
  tagline text not null default 'Innovation in Healthcare. Powered by Technology.',
  contact_email text,
  contact_phone text,
  address text,
  logo_url text,
  updated_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and approval_status='approved'); $$;

create or replace function public.is_approved_member()
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.profiles where id=auth.uid() and approval_status='approved'); $$;

create or replace function public.prevent_profile_escalation()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
  if not public.is_admin() and (
    new.role is distinct from old.role or
    new.approval_status is distinct from old.approval_status or
    new.designation is distinct from old.designation
  ) then
    raise exception 'Administrative profile fields can only be changed by an administrator';
  end;
  return new;
end;
$$;
drop trigger if exists prevent_profile_escalation on public.profiles;
create trigger prevent_profile_escalation before update on public.profiles
for each row execute procedure public.prevent_profile_escalation();

-- Create a profile after Supabase Auth signup. Role is always member; approval is pending.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
 insert into public.profiles(id,full_name,email,role,approval_status)
 values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''),new.email,'member','pending')
 on conflict(id) do nothing;
 return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.documents enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;
alter table public.join_requests enable row level security;
alter table public.user_roles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.id_cards enable row level security;
alter table public.company_settings enable row level security;

-- Profiles: approved members can see approved directory; users can update only their own non-role fields.
drop policy if exists "approved profiles readable" on public.profiles;
create policy "approved profiles readable" on public.profiles for select to authenticated
using (
  id=auth.uid()
  or (public.is_approved_member() and approval_status='approved')
);
create policy "admins manage profiles" on public.profiles for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "member update own profile" on public.profiles for update to authenticated using (id=auth.uid() and role='member') with check (id=auth.uid() and role='member');
drop policy if exists "member insert own pending profile" on public.profiles;
create policy "member insert own pending profile" on public.profiles for insert to authenticated
with check (
  id=auth.uid()
  and role='member'
  and approval_status='pending'
);

create policy "approved members read projects" on public.projects for select to authenticated using (public.is_approved_member());
create policy "admins manage projects" on public.projects for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "approved members read project assignments" on public.project_members for select to authenticated using (public.is_approved_member());
create policy "admins manage project assignments" on public.project_members for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "approved members read documents" on public.documents for select to authenticated using (public.is_approved_member());
create policy "admins manage documents" on public.documents for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "participants read messages" on public.messages for select to authenticated using (sender_id=auth.uid() or recipient_id=auth.uid());
create policy "approved members send messages" on public.messages for insert to authenticated with check (sender_id=auth.uid() and public.is_approved_member());

create policy "users read own notifications" on public.notifications for select to authenticated using (user_id=auth.uid() or public.is_admin());
create policy "users update own notifications" on public.notifications for update to authenticated using (user_id=auth.uid() or public.is_admin()) with check (user_id=auth.uid() or public.is_admin());
create policy "admins create notifications" on public.notifications for insert to authenticated with check (public.is_admin());

create policy "admins read activity" on public.activity_logs for select to authenticated using (public.is_admin());
create policy "authenticated create activity" on public.activity_logs for insert to authenticated with check (actor_id=auth.uid());

create policy "admins manage join requests" on public.join_requests for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "members view own join request" on public.join_requests for select to authenticated using(profile_id=auth.uid());

create policy "admins manage user roles" on public.user_roles for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "users view own role" on public.user_roles for select to authenticated using(user_id=auth.uid());

create policy "conversation members read conversations" on public.conversations for select to authenticated using(exists(select 1 from public.conversation_members cm where cm.conversation_id=id and cm.member_id=auth.uid()));
create policy "conversation members manage conversations" on public.conversations for all to authenticated using(public.is_admin()) with check(public.is_admin());

create policy "conversation participants read membership" on public.conversation_members for select to authenticated using(member_id=auth.uid() or public.is_admin());
create policy "admins manage conversation membership" on public.conversation_members for all to authenticated using(public.is_admin()) with check(public.is_admin());

create policy "members view own id card" on public.id_cards for select to authenticated using(member_id=auth.uid() or public.is_admin());
create policy "admins manage id cards" on public.id_cards for all to authenticated using(public.is_admin()) with check(public.is_admin());

create policy "approved members read company settings" on public.company_settings for select to authenticated using(public.is_approved_member());
create policy "admins manage company settings" on public.company_settings for all to authenticated using(public.is_admin()) with check(public.is_admin());

-- Private storage bucket. Admins upload; approved members can download via signed URLs.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('project-documents','project-documents',false,52428800,
 array['application/pdf','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','image/jpeg','image/png','application/zip'])
on conflict(id) do nothing;

create policy "admins upload project docs" on storage.objects for insert to authenticated with check(bucket_id='project-documents' and public.is_admin());
create policy "approved members download project docs" on storage.objects for select to authenticated using(bucket_id='project-documents' and public.is_approved_member());
create policy "admins delete project docs" on storage.objects for delete to authenticated using(bucket_id='project-documents' and public.is_admin());

-- IMPORTANT: Bootstrap exactly three admins using a trusted SQL Editor session after their Auth accounts exist.
-- Replace the three emails below with the real founder/co-founder/CEO email addresses.
-- Run this block only from Supabase SQL Editor (never expose service-role credentials in browser).
/*
update public.profiles
set role='admin', approval_status='approved',
    designation=case email
      when 'founder@example.com' then 'Founder'
      when 'cofounder@example.com' then 'Co-Founder'
      when 'ceo@example.com' then 'CEO'
    end
where email in ('founder@example.com','cofounder@example.com','ceo@example.com');

-- Verify exactly three initial admins:
select email, designation, role, approval_status
from public.profiles where role='admin';
*/

-- Admin approval helper: run updates from SQL Editor or implement a protected Edge Function.
-- Example:
-- update public.profiles set approval_status='approved', member_code='BP-2026-0001' where id='USER_UUID';
