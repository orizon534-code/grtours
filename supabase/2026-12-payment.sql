-- GR Tours trip planner: payment details for each trip (run ONCE in Supabase > SQL Editor)
-- Needs 2026-12-pickup-time.sql to have been run first. Safe to run again.
-- Adds total amount, amount received so far and a short payment note to trips.
-- Only the admin can change them (through admin_save_trip). Customers can only read them
-- on their own trip link; the customer save function never touches these columns.

alter table public.trips add column if not exists total_amount    numeric(12,2);
alter table public.trips add column if not exists amount_received numeric(12,2);
alter table public.trips add column if not exists payment_note    text;

do $$ begin
  alter table public.trips add constraint trips_money_not_negative
    check (coalesce(total_amount, 0) >= 0 and coalesce(amount_received, 0) >= 0);
exception when duplicate_object then null; end $$;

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
      'pickup_time', t.pickup_time, 'pickup_place', t.pickup_place,
      'total_amount', t.total_amount, 'amount_received', t.amount_received, 'payment_note', t.payment_note,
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
                              welcome_note, cover_image, allow_customer_edit, is_active,
                              pickup_time, pickup_place, total_amount, amount_received, payment_note)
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
      coalesce((p_trip ->> 'is_active')::boolean, true),
      nullif(left(trim(coalesce(p_trip ->> 'pickup_time', '')), 20), ''),
      nullif(left(trim(coalesce(p_trip ->> 'pickup_place', '')), 120), ''),
      (select case when x is null then null else round(least(greatest(x, 0), 99999999)::numeric, 2) end from (select public._num(p_trip, 'total_amount') as x) m),
      (select case when x is null then null else round(least(greatest(x, 0), 99999999)::numeric, 2) end from (select public._num(p_trip, 'amount_received') as x) m),
      nullif(left(trim(coalesce(p_trip ->> 'payment_note', '')), 300), ''))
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
      pickup_time    = case when p_trip ? 'pickup_time'
                            then nullif(left(trim(coalesce(p_trip ->> 'pickup_time', '')), 20), '') else pickup_time end,
      pickup_place   = case when p_trip ? 'pickup_place'
                            then nullif(left(trim(coalesce(p_trip ->> 'pickup_place', '')), 120), '') else pickup_place end,
      total_amount   = case when p_trip ? 'total_amount' then (select case when x is null then null else round(least(greatest(x, 0), 99999999)::numeric, 2) end from (select public._num(p_trip, 'total_amount') as x) m) else total_amount end,
      amount_received = case when p_trip ? 'amount_received' then (select case when x is null then null else round(least(greatest(x, 0), 99999999)::numeric, 2) end from (select public._num(p_trip, 'amount_received') as x) m) else amount_received end,
      payment_note   = case when p_trip ? 'payment_note'
                            then nullif(left(trim(coalesce(p_trip ->> 'payment_note', '')), 300), '') else payment_note end,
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
      insert into public.stops (id, trip_id, day, position, title, category, description,
                                time_label, image_url, lat, lng, note, added_by)
      values (
        sid, t.id,
        greatest(1, least(60, coalesce(public._num(e, 'day'), 1)::int)), i,
        left(coalesce(nullif(trim(e ->> 'title'), ''), 'Untitled stop'), 120),
        public._category(e ->> 'category'),
        nullif(left(coalesce(e ->> 'description', ''), 1500), ''),
        nullif(left(coalesce(e ->> 'time_label', ''), 40), ''),
        nullif(e ->> 'image_url', ''),
        public._num(e, 'lat'), public._num(e, 'lng'),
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
