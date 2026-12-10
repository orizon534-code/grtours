-- =====================================================================
-- GR Tours & Travels  -  Trip planner database (Supabase)
--
-- HOW TO USE: Supabase dashboard > SQL Editor > New query >
--             paste the whole of setup.sql > Run.
-- It is safe to run more than once.
--
-- WHO CAN DO WHAT
--   Public (customers, no login)  : can only open ONE trip by its secret
--                                   token, and only change it when the
--                                   admin switched "Customer can edit" ON.
--   Admin (logged in)             : can do everything.
-- Nothing else is exposed. Customer phone numbers and view counts are
-- never sent to the public trip page.
-- =====================================================================

-- ---------- who is an admin ------------------------------------------
create table if not exists public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;   -- no policies = nobody reads it directly

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- The FIRST user you create in Supabase (Authentication > Users) becomes the admin.
create or replace function public.make_first_user_admin()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.admins) then
    insert into public.admins (user_id) values (new.id);
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created_make_admin on auth.users;
create trigger on_auth_user_created_make_admin
  after insert on auth.users
  for each row execute function public.make_first_user_admin();

-- ---------- tables ----------------------------------------------------
create table if not exists public.places (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 120),
  category    text not null default 'town',
  region      text,
  description text,
  lat         double precision,
  lng         double precision,
  image_url   text,
  sort        integer not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists public.templates (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  days       integer not null default 1,
  summary    text,
  stops      jsonb not null default '[]'::jsonb,
  sort       integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.trips (
  id                    uuid primary key default gen_random_uuid(),
  token                 text not null unique
                          default substr(replace(gen_random_uuid()::text, '-', ''), 1, 14),
  title                 text not null default 'New trip',
  customer_name         text,
  customer_phone        text,
  start_date            date,
  travelers             integer,
  vehicle               text,
  welcome_note          text,
  cover_image           text,
  allow_customer_edit   boolean not null default false,
  is_active             boolean not null default true,
  views                 integer not null default 0,
  last_viewed_at        timestamptz,
  last_customer_edit_at timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create table if not exists public.stops (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references public.trips(id) on delete cascade,
  day         integer not null default 1 check (day between 1 and 60),
  position    integer not null default 0,
  title       text not null check (char_length(title) between 1 and 120),
  category    text not null default 'town',
  description text,
  time_label  text,
  image_url   text,
  lat         double precision,
  lng         double precision,
  note        text,
  added_by    text not null default 'admin',
  created_at  timestamptz not null default now()
);
create index if not exists stops_trip_idx on public.stops (trip_id, day, position);

create table if not exists public.activity (
  id         uuid primary key default gen_random_uuid(),
  trip_id    uuid not null references public.trips(id) on delete cascade,
  actor      text not null,
  summary    text not null,
  before     jsonb,
  created_at timestamptz not null default now()
);
create index if not exists activity_trip_idx on public.activity (trip_id, created_at desc);

-- ---------- row level security ---------------------------------------
alter table public.places    enable row level security;
alter table public.templates enable row level security;
alter table public.trips     enable row level security;
alter table public.stops     enable row level security;
alter table public.activity  enable row level security;

drop policy if exists places_read  on public.places;
drop policy if exists places_admin on public.places;
create policy places_read  on public.places for select to anon, authenticated using (true);
create policy places_admin on public.places for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists templates_admin on public.templates;
create policy templates_admin on public.templates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists trips_admin on public.trips;
create policy trips_admin on public.trips for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists stops_admin on public.stops;
create policy stops_admin on public.stops for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists activity_admin on public.activity;
create policy activity_admin on public.activity for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant usage on schema public to anon, authenticated;
grant select on public.places to anon;
grant select, insert, update, delete
  on public.places, public.templates, public.trips, public.stops, public.activity
  to authenticated;

-- ---------- small helpers ---------------------------------------------
create or replace function public._try_uuid(p text) returns uuid
language plpgsql immutable as $$
begin return p::uuid; exception when others then return null; end $$;

create or replace function public._try_date(p text) returns date
language plpgsql immutable as $$
begin
  if p is null or p = '' then return null; end if;
  return p::date;
exception when others then return null;
end $$;

create or replace function public._num(p jsonb, k text) returns double precision
language plpgsql immutable as $$
declare v text := p ->> k;
begin
  if v is null or v = '' then return null; end if;
  return v::double precision;
exception when others then return null;
end $$;

create or replace function public._category(p text) returns text
language sql immutable as $$
  select case when p in ('temple','beach','waterfall','hills','island','town','stay','food','drive')
              then p else 'town' end;
$$;

-- ---------- PUBLIC: open a trip by its secret token --------------------
create or replace function public.get_trip(p_token text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t public.trips;
begin
  select * into t from public.trips where token = p_token and is_active;
  if not found then return null; end if;

  return jsonb_build_object(
    'trip', jsonb_build_object(
      'title', t.title, 'customer_name', t.customer_name, 'start_date', t.start_date,
      'travelers', t.travelers, 'vehicle', t.vehicle, 'welcome_note', t.welcome_note,
      'cover_image', t.cover_image, 'can_edit', t.allow_customer_edit,
      'updated_at', t.updated_at),
    'stops', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'day', s.day, 'position', s.position, 'title', s.title,
        'category', s.category, 'description', s.description, 'time_label', s.time_label,
        'image_url', s.image_url, 'lat', s.lat, 'lng', s.lng, 'note', s.note,
        'added_by', s.added_by) order by s.day, s.position)
      from public.stops s where s.trip_id = t.id), '[]'::jsonb),
    'places', case when t.allow_customer_edit then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'category', p.category, 'region', p.region,
        'description', p.description, 'lat', p.lat, 'lng', p.lng, 'image_url', p.image_url)
        order by p.sort, p.name)
      from public.places p), '[]'::jsonb) else '[]'::jsonb end
  );
end $$;

create or replace function public.track_view(p_token text)
returns void
language sql security definer set search_path = public as $$
  update public.trips set views = views + 1, last_viewed_at = now()
  where token = p_token and is_active;
$$;

-- ---------- PUBLIC: customer changes their plan (only if admin allowed) -
-- A customer may: move stops between days, reorder, remove stops, write a
-- note on a stop, and add new places. They cannot rewrite the admin's text.
create or replace function public.customer_save(p_token text, p_stops jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t public.trips;
  e jsonb;
  i int := 0;
  sid uuid;
  keep uuid[] := '{}';
  ex public.stops;
  new_day int;
  new_note text;
  before_snap jsonb;
  before_sig jsonb;
  after_sig jsonb;
  base_snap jsonb;
  last_act public.activity;
  n_added int; n_removed int; n_changed int;
  v_summary text;
begin
  select * into t from public.trips where token = p_token and is_active for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if not t.allow_customer_edit then raise exception 'EDIT_NOT_ALLOWED'; end if;
  if jsonb_typeof(p_stops) is distinct from 'array' then raise exception 'BAD_REQUEST'; end if;
  if jsonb_array_length(p_stops) > 80 then raise exception 'TOO_MANY_STOPS'; end if;

  select coalesce(jsonb_agg(to_jsonb(s) order by s.day, s.position), '[]'::jsonb),
         coalesce(jsonb_agg(jsonb_build_array(s.id, s.day, s.position, s.note) order by s.day, s.position), '[]'::jsonb)
    into before_snap, before_sig
    from public.stops s where s.trip_id = t.id;

  for e in select value from jsonb_array_elements(p_stops) loop
    i := i + 1;
    sid := public._try_uuid(e ->> 'id');
    new_day := greatest(1, least(60, coalesce(public._num(e, 'day'), 1)::int));
    new_note := nullif(left(coalesce(e ->> 'note', ''), 400), '');

    select * into ex from public.stops where id = sid and trip_id = t.id;
    if found then
      update public.stops set day = new_day, position = i, note = new_note where id = ex.id;
      keep := keep || ex.id;
    else
      insert into public.stops (trip_id, day, position, title, category, description, lat, lng, note, added_by)
      values (
        t.id, new_day, i,
        left(coalesce(nullif(trim(e ->> 'title'), ''), 'New place'), 120),
        public._category(e ->> 'category'),
        nullif(left(coalesce(e ->> 'description', ''), 500), ''),
        case when public._num(e, 'lat') between -90 and 90 then public._num(e, 'lat') end,
        case when public._num(e, 'lng') between -180 and 180 then public._num(e, 'lng') end,
        new_note, 'customer')
      returning id into sid;
      keep := keep || sid;
    end if;
  end loop;

  delete from public.stops where trip_id = t.id and not (id = any (keep));

  select coalesce(jsonb_agg(jsonb_build_array(s.id, s.day, s.position, s.note) order by s.day, s.position), '[]'::jsonb)
    into after_sig from public.stops s where s.trip_id = t.id;

  -- nothing really changed: do not write a log line
  if after_sig = before_sig then
    return public.get_trip(p_token) -> 'stops';
  end if;

  -- One "editing session" = one log line. Keep the plan from BEFORE the session started.
  select * into last_act from public.activity where trip_id = t.id order by created_at desc limit 1;
  if found and last_act.actor = 'customer' and last_act.created_at > now() - interval '30 minutes' then
    base_snap := last_act.before;
  else
    last_act := null;
    base_snap := before_snap;
  end if;

  select count(*) filter (where b.id is null),
         count(*) filter (where b.id is not null and (b.day is distinct from f.day or b.note is distinct from f.note))
    into n_added, n_changed
    from public.stops f
    left join jsonb_to_recordset(base_snap) as b(id uuid, day int, note text) on b.id = f.id
   where f.trip_id = t.id;

  select count(*) into n_removed
    from jsonb_to_recordset(base_snap) as b(id uuid)
   where not exists (select 1 from public.stops f where f.id = b.id and f.trip_id = t.id);

  v_summary := concat_ws(', ',
    case when n_added   > 0 then 'added '   || n_added   || case when n_added   = 1 then ' place' else ' places' end end,
    case when n_removed > 0 then 'removed ' || n_removed || case when n_removed = 1 then ' place' else ' places' end end,
    case when n_changed > 0 then 'moved or added a note on ' || n_changed || case when n_changed = 1 then ' place' else ' places' end end);
  if v_summary = '' then v_summary := 'changed the order of places'; end if;
  v_summary := 'Customer ' || v_summary;

  if last_act.id is not null then
    update public.activity set summary = v_summary, created_at = now() where id = last_act.id;
  else
    insert into public.activity (trip_id, actor, summary, before)
    values (t.id, 'customer', v_summary, before_snap);
  end if;

  update public.trips set updated_at = now(), last_customer_edit_at = now() where id = t.id;
  return public.get_trip(p_token) -> 'stops';
end $$;

-- ---------- ADMIN: save a trip and all its stops in one go -------------
create or replace function public.admin_save_trip(p_trip jsonb, p_stops jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  tid uuid := public._try_uuid(p_trip ->> 'id');
  t public.trips;
  e jsonb;
  i int := 0;
  sid uuid;
  keep uuid[] := '{}';
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN' using errcode = '42501'; end if;
  if jsonb_typeof(p_stops) is distinct from 'array' then raise exception 'BAD_REQUEST'; end if;

  if tid is not null then select * into t from public.trips where id = tid; end if;

  if t.id is null then
    insert into public.trips (title, customer_name, customer_phone, start_date, travelers, vehicle,
                              welcome_note, cover_image, allow_customer_edit, is_active)
    values (
      left(coalesce(nullif(trim(p_trip ->> 'title'), ''), 'New trip'), 160),
      nullif(left(p_trip ->> 'customer_name', 120), ''),
      nullif(left(p_trip ->> 'customer_phone', 40), ''),
      public._try_date(p_trip ->> 'start_date'),
      public._num(p_trip, 'travelers')::int,
      nullif(left(p_trip ->> 'vehicle', 120), ''),
      nullif(left(p_trip ->> 'welcome_note', 1500), ''),
      nullif(p_trip ->> 'cover_image', ''),
      coalesce((p_trip ->> 'allow_customer_edit')::boolean, false),
      coalesce((p_trip ->> 'is_active')::boolean, true))
    returning * into t;
  else
    update public.trips set
      title          = left(coalesce(nullif(trim(p_trip ->> 'title'), ''), 'New trip'), 160),
      customer_name  = nullif(left(p_trip ->> 'customer_name', 120), ''),
      customer_phone = nullif(left(p_trip ->> 'customer_phone', 40), ''),
      start_date     = public._try_date(p_trip ->> 'start_date'),
      travelers      = public._num(p_trip, 'travelers')::int,
      vehicle        = nullif(left(p_trip ->> 'vehicle', 120), ''),
      welcome_note   = nullif(left(p_trip ->> 'welcome_note', 1500), ''),
      cover_image    = nullif(p_trip ->> 'cover_image', ''),
      allow_customer_edit = case when p_trip ? 'allow_customer_edit'
                                 then (p_trip ->> 'allow_customer_edit')::boolean else allow_customer_edit end,
      is_active      = case when p_trip ? 'is_active'
                            then (p_trip ->> 'is_active')::boolean else is_active end,
      updated_at     = now()
    where id = t.id
    returning * into t;
  end if;

  for e in select value from jsonb_array_elements(p_stops) loop
    i := i + 1;
    sid := public._try_uuid(e ->> 'id');
    if sid is not null and exists (select 1 from public.stops where id = sid and trip_id = t.id) then
      update public.stops set
        day = greatest(1, least(60, coalesce(public._num(e, 'day'), 1)::int)),
        position = i,
        title = left(coalesce(nullif(trim(e ->> 'title'), ''), 'Untitled stop'), 120),
        category = public._category(e ->> 'category'),
        description = nullif(left(coalesce(e ->> 'description', ''), 1500), ''),
        time_label = nullif(left(coalesce(e ->> 'time_label', ''), 40), ''),
        image_url = nullif(e ->> 'image_url', ''),
        lat = public._num(e, 'lat'),
        lng = public._num(e, 'lng'),
        note = nullif(left(coalesce(e ->> 'note', ''), 400), ''),
        added_by = coalesce(nullif(e ->> 'added_by', ''), added_by)
      where id = sid;
    else
      if sid is null or exists (select 1 from public.stops where id = sid) then
        sid := gen_random_uuid();
      end if;
      insert into public.stops (id, trip_id, day, position, title, category, description, time_label, image_url, lat, lng, note, added_by)
      values (
        sid, t.id,
        greatest(1, least(60, coalesce(public._num(e, 'day'), 1)::int)), i,
        left(coalesce(nullif(trim(e ->> 'title'), ''), 'Untitled stop'), 120),
        public._category(e ->> 'category'),
        nullif(left(coalesce(e ->> 'description', ''), 1500), ''),
        nullif(left(coalesce(e ->> 'time_label', ''), 40), ''),
        nullif(e ->> 'image_url', ''),
        public._num(e, 'lat'),
        public._num(e, 'lng'),
        nullif(left(coalesce(e ->> 'note', ''), 400), ''),
        coalesce(nullif(e ->> 'added_by', ''), 'admin'));
    end if;
    keep := keep || sid;
  end loop;

  delete from public.stops where trip_id = t.id and not (id = any (keep));

  return jsonb_build_object(
    'trip', to_jsonb(t),
    'stops', coalesce((select jsonb_agg(to_jsonb(s) order by s.day, s.position)
                         from public.stops s where s.trip_id = t.id), '[]'::jsonb));
end $$;

-- ---------- ADMIN: undo a customer's changes ---------------------------
create or replace function public.admin_restore_stops(p_activity_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.activity;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN' using errcode = '42501'; end if;
  select * into a from public.activity where id = p_activity_id;
  if not found or a.before is null then raise exception 'NOT_FOUND'; end if;

  delete from public.stops
   where trip_id = a.trip_id
     and id not in (select (x ->> 'id')::uuid from jsonb_array_elements(a.before) x);

  insert into public.stops
  select * from jsonb_populate_recordset(null::public.stops, a.before)
  on conflict (id) do update set
    day = excluded.day, position = excluded.position, title = excluded.title,
    category = excluded.category, description = excluded.description,
    time_label = excluded.time_label, image_url = excluded.image_url,
    lat = excluded.lat, lng = excluded.lng, note = excluded.note, added_by = excluded.added_by;

  insert into public.activity (trip_id, actor, summary)
  values (a.trip_id, 'admin', 'Admin restored the plan from before the customer''s changes');
  update public.trips set updated_at = now() where id = a.trip_id;

  return coalesce((select jsonb_agg(to_jsonb(s) order by s.day, s.position)
                     from public.stops s where s.trip_id = a.trip_id), '[]'::jsonb);
end $$;

-- ---------- who may call which function --------------------------------
revoke all on function public.get_trip(text)             from public;
revoke all on function public.track_view(text)           from public;
revoke all on function public.customer_save(text, jsonb) from public;
revoke all on function public.admin_save_trip(jsonb, jsonb) from public;
revoke all on function public.admin_restore_stops(uuid)  from public;

grant execute on function public.get_trip(text)             to anon, authenticated;
grant execute on function public.track_view(text)           to anon, authenticated;
grant execute on function public.customer_save(text, jsonb) to anon, authenticated;
grant execute on function public.admin_save_trip(jsonb, jsonb) to authenticated;
grant execute on function public.admin_restore_stops(uuid)  to authenticated;
grant execute on function public.is_admin()                 to anon, authenticated;

-- ---------- photo storage (admin uploads, everyone can view) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-images', 'trip-images', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = true, file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

drop policy if exists "trip images admin insert" on storage.objects;
drop policy if exists "trip images admin update" on storage.objects;
drop policy if exists "trip images admin delete" on storage.objects;
create policy "trip images admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'trip-images' and public.is_admin());
create policy "trip images admin update" on storage.objects for update to authenticated
  using (bucket_id = 'trip-images' and public.is_admin());
create policy "trip images admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'trip-images' and public.is_admin());

-- ---------- live updates for the admin panel ---------------------------
-- Lets the admin panel show "Ravi changed the plan" the moment it happens.
do $live$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.activity;
    exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.trips;
    exception when duplicate_object then null; end;
  end if;
end
$live$;


-- =====================================================================
-- Starter places and the 5 packages from your website.
-- They are only added when the tables are empty, so running this file again
-- never makes duplicates. Edit or delete them any time in the admin panel.
-- =====================================================================
do $seed$
begin
  if not exists (select 1 from public.places) then
    insert into public.places (name, category, region, description, lat, lng, sort) values
  ('Murdeshwar Temple and Shiva Statue', 'temple', 'Uttara Kannada', 'The Raja Gopura and the giant Lord Shiva statue stand right beside the Arabian Sea. Take the lift up the gopura for the view.', 14.0942, 74.4849, 10),
  ('Murdeshwar Beach', 'beach', 'Uttara Kannada', 'A wide beach in front of the temple. Good for a walk and for the sunset behind the statue.', 14.0912, 74.4838, 20),
  ('Netrani Island', 'island', 'Uttara Kannada', 'A small island a boat ride away from Murdeshwar, known for scuba diving and snorkelling. We arrange the transport to the boat point.', 14.0166, 74.3305, 30),
  ('Idagunji Mahaganapati Temple', 'temple', 'Uttara Kannada', 'An old Ganesha temple near the Sharavati river, about 15 km from Murdeshwar. Free lunch is served to devotees at noon.', 14.2303, 74.4944, 40),
  ('Apsarakonda Falls and Beach', 'waterfall', 'Uttara Kannada', 'A small forest waterfall behind a temple, a quiet beach and the Kelginoor lagoon, close to Honnavar. There are few shops, so carry water.', 14.231, 74.446, 50),
  ('Honnavar', 'town', 'Uttara Kannada', 'Port town where the Sharavati river meets the sea. A good stop for lunch and fuel.', 14.2798, 74.4439, 60),
  ('Gokarna Mahabaleshwar Temple', 'temple', 'Uttara Kannada', 'One of the most sacred Shiva temples on this coast, in the middle of Gokarna town, a few minutes from the main beach.', 14.542, 74.3196, 70),
  ('Kudle Beach, Gokarna', 'beach', 'Uttara Kannada', 'A calm, curved beach with small cafes. Good for an evening walk.', 14.5282, 74.3166, 80),
  ('Om Beach, Gokarna', 'beach', 'Uttara Kannada', 'Two bays shaped like the sacred Om symbol. Swimming, boat rides and sunset.', 14.5333, 74.3167, 90),
  ('Yana Rocks', 'hills', 'Uttara Kannada', 'Tall black limestone rock towers inside Western Ghats forest. Short walk from the parking area. Wear shoes with a good grip.', 14.5897, 74.5663, 100),
  ('Sirsi Marikamba Temple', 'temple', 'Uttara Kannada', 'The famous temple of Goddess Marikamba in the hill town of Sirsi.', 14.618, 74.835, 110),
  ('Jog Falls', 'waterfall', 'Shivamogga', 'One of the highest waterfalls in India. Best seen during and after the monsoon, when the river is full.', 14.2292, 74.8125, 120),
  ('Dandeli', 'hills', 'Uttara Kannada', 'Forest town on the Kali river, known for river rafting and jungle stays.', 15.2667, 74.6167, 130),
  ('Maravanthe Beach', 'beach', 'Udupi', 'A scenic stretch where the highway runs between the sea on one side and the Souparnika river on the other.', 13.7143, 74.6414, 140),
  ('Kollur Mookambika Temple', 'temple', 'Udupi', 'The temple of Goddess Mookambika at the foot of the Kodachadri hills.', 13.8625, 74.8147, 150),
  ('Kundapura', 'town', 'Udupi', 'River and sea town on the way to Udupi. Known for good coastal food.', 13.6231, 74.6926, 160),
  ('Udupi Sri Krishna Matha', 'temple', 'Udupi', 'The famous Krishna temple, and the home of Udupi cooking. Try the local meals.', 13.3409, 74.7421, 170),
  ('Malpe Beach', 'beach', 'Udupi', 'A wide beach and the boat point for St Mary''s Island.', 13.3549, 74.704, 180),
  ('St Mary''s Island', 'island', 'Udupi', 'A small island of tall six-sided rock columns, reached by a short boat ride from Malpe.', 13.379, 74.676, 190),
  ('Mangaluru', 'town', 'Dakshina Kannada', 'The port city, with beaches, old temples and churches, and a lot of good seafood.', 12.9141, 74.856, 200),
  ('Dharmasthala Manjunatha Temple', 'temple', 'Dakshina Kannada', 'A famous Shiva temple on the banks of the Netravati river, known for the free meals served to every visitor.', 12.9526, 75.379, 210),
  ('Kukke Subramanya Temple', 'temple', 'Dakshina Kannada', 'The temple of Lord Subramanya at the foot of the Kumara Parvatha hills.', 12.6643, 75.6078, 220),
  ('Shiradi Ghat', 'hills', 'Western Ghats', 'A winding mountain road through the Western Ghats, with forest, mist and many viewpoints.', 12.88, 75.62, 230),
  ('Sakleshpur', 'hills', 'Hassan', 'A hill town of coffee estates and misty valleys.', 12.945, 75.785, 240),
  ('Hotel stay in Murdeshwar', 'stay', 'Uttara Kannada', 'We can book a room near the temple or the beach on request.', 14.0947, 74.4855, 250),
  ('Overnight stay in Gokarna', 'stay', 'Uttara Kannada', 'Room booked in Gokarna town or near the beach, as you prefer.', 14.5479, 74.3188, 260),
  ('Lunch break', 'food', null, 'Lunch at a clean, well-reviewed local restaurant on the way. Your driver will suggest the best one.', null, null, 270),
  ('Breakfast stop', 'food', null, 'Idli, dosa and filter coffee at a local favourite before the day starts.', null, null, 280),
  ('Mangaluru Airport pickup', 'drive', 'Dakshina Kannada', 'Your driver waits at arrivals with a name board.', 12.9613, 74.8901, 290),
  ('Goa Airport pickup', 'drive', 'Goa', 'Your driver waits at arrivals with a name board.', 15.3808, 73.8314, 300),
  ('Hubballi Airport pickup', 'drive', 'Dharwad', 'Your driver waits at arrivals with a name board.', 15.3617, 75.0849, 310),
  ('Return to Murdeshwar', 'drive', 'Uttara Kannada', 'Drive back and drop at your hotel or the railway station.', 14.0985, 74.4755, 320);
  end if;

  if not exists (select 1 from public.templates) then
    insert into public.templates (name, days, summary, stops, sort) values
  ('Murdeshwar Darshan', 1, 'Full day. Murdeshwar, Idagunji and Apsarakonda.', $json$[{"day":1,"position":1,"title":"Murdeshwar Temple and Shiva Statue","category":"temple","description":"The Raja Gopura and the giant Lord Shiva statue stand right beside the Arabian Sea. Take the lift up the gopura for the view.","time_label":"7:30 AM","image_url":"","lat":14.0942,"lng":74.4849,"note":"","added_by":"admin"},{"day":1,"position":2,"title":"Idagunji Mahaganapati Temple","category":"temple","description":"An old Ganesha temple near the Sharavati river, about 15 km from Murdeshwar. Free lunch is served to devotees at noon.","time_label":"10:00 AM","image_url":"","lat":14.2303,"lng":74.4944,"note":"","added_by":"admin"},{"day":1,"position":3,"title":"Lunch break","category":"food","description":"Lunch at a clean, well-reviewed local restaurant on the way. Your driver will suggest the best one.","time_label":"1:00 PM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":1,"position":4,"title":"Apsarakonda Falls and Beach","category":"waterfall","description":"A small forest waterfall behind a temple, a quiet beach and the Kelginoor lagoon, close to Honnavar. There are few shops, so carry water.","time_label":"2:30 PM","image_url":"","lat":14.231,"lng":74.446,"note":"","added_by":"admin"},{"day":1,"position":5,"title":"Murdeshwar Beach","category":"beach","description":"A wide beach in front of the temple. Good for a walk and for the sunset behind the statue.","time_label":"5:30 PM","image_url":"","lat":14.0912,"lng":74.4838,"note":"","added_by":"admin"}]$json$::jsonb, 10),
  ('Murdeshwar to Gokarna', 2, '2 days, 1 night on the north coast.', $json$[{"day":1,"position":1,"title":"Murdeshwar Temple and Shiva Statue","category":"temple","description":"The Raja Gopura and the giant Lord Shiva statue stand right beside the Arabian Sea. Take the lift up the gopura for the view.","time_label":"7:30 AM","image_url":"","lat":14.0942,"lng":74.4849,"note":"","added_by":"admin"},{"day":1,"position":2,"title":"Gokarna Mahabaleshwar Temple","category":"temple","description":"One of the most sacred Shiva temples on this coast, in the middle of Gokarna town, a few minutes from the main beach.","time_label":"11:30 AM","image_url":"","lat":14.542,"lng":74.3196,"note":"","added_by":"admin"},{"day":1,"position":3,"title":"Lunch break","category":"food","description":"Lunch at a clean, well-reviewed local restaurant on the way. Your driver will suggest the best one.","time_label":"1:30 PM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":1,"position":4,"title":"Kudle Beach, Gokarna","category":"beach","description":"A calm, curved beach with small cafes. Good for an evening walk.","time_label":"3:30 PM","image_url":"","lat":14.5282,"lng":74.3166,"note":"","added_by":"admin"},{"day":1,"position":5,"title":"Om Beach, Gokarna","category":"beach","description":"Two bays shaped like the sacred Om symbol. Swimming, boat rides and sunset.","time_label":"5:45 PM","image_url":"","lat":14.5333,"lng":74.3167,"note":"","added_by":"admin"},{"day":1,"position":6,"title":"Overnight stay in Gokarna","category":"stay","description":"Room booked in Gokarna town or near the beach, as you prefer.","time_label":"7:30 PM","image_url":"","lat":14.5479,"lng":74.3188,"note":"","added_by":"admin"},{"day":2,"position":7,"title":"Breakfast stop","category":"food","description":"Idli, dosa and filter coffee at a local favourite before the day starts.","time_label":"8:00 AM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":2,"position":8,"title":"Apsarakonda Falls and Beach","category":"waterfall","description":"A small forest waterfall behind a temple, a quiet beach and the Kelginoor lagoon, close to Honnavar. There are few shops, so carry water.","time_label":"10:00 AM","image_url":"","lat":14.231,"lng":74.446,"note":"","added_by":"admin"},{"day":2,"position":9,"title":"Lunch break","category":"food","description":"Lunch at a clean, well-reviewed local restaurant on the way. Your driver will suggest the best one.","time_label":"12:30 PM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":2,"position":10,"title":"Return to Murdeshwar","category":"drive","description":"Drive back and drop at your hotel or the railway station.","time_label":"3:00 PM","image_url":"","lat":14.0985,"lng":74.4755,"note":"","added_by":"admin"}]$json$::jsonb, 20),
  ('Murdeshwar to Mangaluru', 2, '2 days, 1 night. Udupi, Kundapura and the Western Ghats foothills.', $json$[{"day":1,"position":1,"title":"Murdeshwar Temple and Shiva Statue","category":"temple","description":"The Raja Gopura and the giant Lord Shiva statue stand right beside the Arabian Sea. Take the lift up the gopura for the view.","time_label":"7:00 AM","image_url":"","lat":14.0942,"lng":74.4849,"note":"","added_by":"admin"},{"day":1,"position":2,"title":"Maravanthe Beach","category":"beach","description":"A scenic stretch where the highway runs between the sea on one side and the Souparnika river on the other.","time_label":"9:30 AM","image_url":"","lat":13.7143,"lng":74.6414,"note":"","added_by":"admin"},{"day":1,"position":3,"title":"Kollur Mookambika Temple","category":"temple","description":"The temple of Goddess Mookambika at the foot of the Kodachadri hills.","time_label":"11:30 AM","image_url":"","lat":13.8625,"lng":74.8147,"note":"","added_by":"admin"},{"day":1,"position":4,"title":"Lunch break","category":"food","description":"Lunch at a clean, well-reviewed local restaurant on the way. Your driver will suggest the best one.","time_label":"2:00 PM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":1,"position":5,"title":"Udupi Sri Krishna Matha","category":"temple","description":"The famous Krishna temple, and the home of Udupi cooking. Try the local meals.","time_label":"4:30 PM","image_url":"","lat":13.3409,"lng":74.7421,"note":"","added_by":"admin"},{"day":1,"position":6,"title":"Malpe Beach","category":"beach","description":"A wide beach and the boat point for St Mary's Island.","time_label":"6:00 PM","image_url":"","lat":13.3549,"lng":74.704,"note":"","added_by":"admin"},{"day":2,"position":7,"title":"Breakfast stop","category":"food","description":"Idli, dosa and filter coffee at a local favourite before the day starts.","time_label":"8:00 AM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":2,"position":8,"title":"St Mary's Island","category":"island","description":"A small island of tall six-sided rock columns, reached by a short boat ride from Malpe.","time_label":"10:00 AM","image_url":"","lat":13.379,"lng":74.676,"note":"","added_by":"admin"},{"day":2,"position":9,"title":"Lunch break","category":"food","description":"Lunch at a clean, well-reviewed local restaurant on the way. Your driver will suggest the best one.","time_label":"12:30 PM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":2,"position":10,"title":"Mangaluru","category":"town","description":"The port city, with beaches, old temples and churches, and a lot of good seafood.","time_label":"2:00 PM","image_url":"","lat":12.9141,"lng":74.856,"note":"","added_by":"admin"},{"day":2,"position":11,"title":"Mangaluru Airport pickup","category":"drive","description":"Your driver waits at arrivals with a name board.","time_label":"4:30 PM","image_url":"","lat":12.9613,"lng":74.8901,"note":"","added_by":"admin"}]$json$::jsonb, 30),
  ('Uttara Kannada Falls', 3, '3 days, 2 nights. Jog Falls, Sirsi and Yana.', $json$[{"day":1,"position":1,"title":"Murdeshwar Temple and Shiva Statue","category":"temple","description":"The Raja Gopura and the giant Lord Shiva statue stand right beside the Arabian Sea. Take the lift up the gopura for the view.","time_label":"7:00 AM","image_url":"","lat":14.0942,"lng":74.4849,"note":"","added_by":"admin"},{"day":1,"position":2,"title":"Jog Falls","category":"waterfall","description":"One of the highest waterfalls in India. Best seen during and after the monsoon, when the river is full.","time_label":"11:30 AM","image_url":"","lat":14.2292,"lng":74.8125,"note":"","added_by":"admin"},{"day":1,"position":3,"title":"Lunch break","category":"food","description":"Lunch at a clean, well-reviewed local restaurant on the way. Your driver will suggest the best one.","time_label":"2:00 PM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":1,"position":4,"title":"Sirsi Marikamba Temple","category":"temple","description":"The famous temple of Goddess Marikamba in the hill town of Sirsi.","time_label":"4:30 PM","image_url":"","lat":14.618,"lng":74.835,"note":"","added_by":"admin"},{"day":2,"position":5,"title":"Breakfast stop","category":"food","description":"Idli, dosa and filter coffee at a local favourite before the day starts.","time_label":"7:30 AM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":2,"position":6,"title":"Yana Rocks","category":"hills","description":"Tall black limestone rock towers inside Western Ghats forest. Short walk from the parking area. Wear shoes with a good grip.","time_label":"9:00 AM","image_url":"","lat":14.5897,"lng":74.5663,"note":"","added_by":"admin"},{"day":2,"position":7,"title":"Lunch break","category":"food","description":"Lunch at a clean, well-reviewed local restaurant on the way. Your driver will suggest the best one.","time_label":"1:00 PM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":2,"position":8,"title":"Om Beach, Gokarna","category":"beach","description":"Two bays shaped like the sacred Om symbol. Swimming, boat rides and sunset.","time_label":"5:15 PM","image_url":"","lat":14.5333,"lng":74.3167,"note":"","added_by":"admin"},{"day":2,"position":9,"title":"Overnight stay in Gokarna","category":"stay","description":"Room booked in Gokarna town or near the beach, as you prefer.","time_label":"7:30 PM","image_url":"","lat":14.5479,"lng":74.3188,"note":"","added_by":"admin"},{"day":3,"position":10,"title":"Breakfast stop","category":"food","description":"Idli, dosa and filter coffee at a local favourite before the day starts.","time_label":"8:00 AM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":3,"position":11,"title":"Apsarakonda Falls and Beach","category":"waterfall","description":"A small forest waterfall behind a temple, a quiet beach and the Kelginoor lagoon, close to Honnavar. There are few shops, so carry water.","time_label":"10:30 AM","image_url":"","lat":14.231,"lng":74.446,"note":"","added_by":"admin"},{"day":3,"position":12,"title":"Lunch break","category":"food","description":"Lunch at a clean, well-reviewed local restaurant on the way. Your driver will suggest the best one.","time_label":"12:30 PM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":3,"position":13,"title":"Return to Murdeshwar","category":"drive","description":"Drive back and drop at your hotel or the railway station.","time_label":"3:00 PM","image_url":"","lat":14.0985,"lng":74.4755,"note":"","added_by":"admin"}]$json$::jsonb, 40),
  ('Murdeshwar to Sakleshpur', 3, '3 days. Dharmasthala, Shiradi Ghat and Kukke.', $json$[{"day":1,"position":1,"title":"Murdeshwar Temple and Shiva Statue","category":"temple","description":"The Raja Gopura and the giant Lord Shiva statue stand right beside the Arabian Sea. Take the lift up the gopura for the view.","time_label":"6:30 AM","image_url":"","lat":14.0942,"lng":74.4849,"note":"","added_by":"admin"},{"day":1,"position":2,"title":"Lunch break","category":"food","description":"Lunch at a clean, well-reviewed local restaurant on the way. Your driver will suggest the best one.","time_label":"12:30 PM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":1,"position":3,"title":"Dharmasthala Manjunatha Temple","category":"temple","description":"A famous Shiva temple on the banks of the Netravati river, known for the free meals served to every visitor.","time_label":"2:30 PM","image_url":"","lat":12.9526,"lng":75.379,"note":"","added_by":"admin"},{"day":2,"position":4,"title":"Kukke Subramanya Temple","category":"temple","description":"The temple of Lord Subramanya at the foot of the Kumara Parvatha hills.","time_label":"7:30 AM","image_url":"","lat":12.6643,"lng":75.6078,"note":"","added_by":"admin"},{"day":2,"position":5,"title":"Lunch break","category":"food","description":"Lunch at a clean, well-reviewed local restaurant on the way. Your driver will suggest the best one.","time_label":"1:00 PM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":2,"position":6,"title":"Shiradi Ghat","category":"hills","description":"A winding mountain road through the Western Ghats, with forest, mist and many viewpoints.","time_label":"2:30 PM","image_url":"","lat":12.88,"lng":75.62,"note":"","added_by":"admin"},{"day":2,"position":7,"title":"Sakleshpur","category":"hills","description":"A hill town of coffee estates and misty valleys.","time_label":"5:00 PM","image_url":"","lat":12.945,"lng":75.785,"note":"","added_by":"admin"},{"day":3,"position":8,"title":"Breakfast stop","category":"food","description":"Idli, dosa and filter coffee at a local favourite before the day starts.","time_label":"8:00 AM","image_url":"","lat":null,"lng":null,"note":"","added_by":"admin"},{"day":3,"position":9,"title":"Coffee estate and viewpoint walk","category":"hills","description":"A slow morning among the coffee estates and misty viewpoints before the drive back.","time_label":"9:30 AM","image_url":"","lat":12.945,"lng":75.785,"note":"","added_by":"admin"},{"day":3,"position":10,"title":"Return to Murdeshwar","category":"drive","description":"Drive back and drop at your hotel or the railway station.","time_label":"4:00 PM","image_url":"","lat":14.0985,"lng":74.4755,"note":"","added_by":"admin"}]$json$::jsonb, 50);
  end if;
end
$seed$;
