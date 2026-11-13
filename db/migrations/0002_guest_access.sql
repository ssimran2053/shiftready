-- 0002_guest_access.sql — ticket L1.2 (F001, F008, F113, N026)
-- Private guest profiles, guest-creation limits, model budget estimate, and guest cleanup.
-- Not from the SDD: these objects were approved by Sim on Nov 13, 2026 (docs/CHANGELOG.md).
-- 0001 and reserve_action are unchanged.
--
-- Everything ships CLOSED: kill switch on, budgets 0, creation limits 0, no session lifetime,
-- no model prices. Values are set by an explicit `update access_limits ...` after Sim approves them.

alter table profiles add column notice_version text;

-- A profile is a guest if and only if it has a row here.
create table guest_profiles (
  profile_id uuid primary key references profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  addr_hash text not null check (addr_hash <> ''),   -- keyed HMAC, never the address
  check (expires_at > created_at)
);
create index guest_profiles_created on guest_profiles (created_at);
create index guest_profiles_expires on guest_profiles (expires_at);

create table access_limits (
  id boolean primary key default true check (id),     -- one row
  kill_switch boolean not null default true,
  daily_budget_microusd bigint not null default 0 check (daily_budget_microusd >= 0),
  total_budget_microusd bigint not null default 0 check (total_budget_microusd >= 0),
  guest_creates_per_hour int not null default 0 check (guest_creates_per_hour >= 0),
  guest_creates_per_addr_per_hour int not null default 0 check (guest_creates_per_addr_per_hour >= 0),
  guest_session_hours int check (guest_session_hours is null or guest_session_hours >= 1),
  updated_at timestamptz not null default now()
);
insert into access_limits default values;

-- Prices per million tokens, in micro-USD. Empty: no model can be reserved.
create table model_prices (
  model text primary key,
  input_microusd_per_mtok bigint not null check (input_microusd_per_mtok > 0),
  output_microusd_per_mtok bigint not null check (output_microusd_per_mtok > 0)
);

-- One row per admitted model action. Never deleted: guest cleanup does not refund budget.
create table model_usage (
  action_id uuid primary key,                           -- action_reservations.id
  actor_id uuid not null,                               -- no FK: outlives the guest profile
  flow text not null,
  model text not null,
  reserved_microusd bigint not null check (reserved_microusd > 0),
  actual_microusd bigint check (actual_microusd is null or actual_microusd >= 0),
  attempts_reserved int not null check (attempts_reserved >= 1),
  attempts_started int not null default 0 check (attempts_started >= 0 and attempts_started <= attempts_reserved),
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  check ((actual_microusd is null) = (settled_at is null))
);
create index model_usage_time on model_usage (created_at);

-- ceil(attempts * (in_tokens * in_price + out_tokens * out_price) / 1,000,000), exact integer arithmetic.
create or replace function microusd_for_tokens(p_in_price bigint, p_out_price bigint,
                                               p_in_tokens bigint, p_out_tokens bigint, p_attempts int)
returns bigint language plpgsql immutable as $$
declare num numeric; res numeric;
begin
  if p_in_price is null or p_out_price is null or p_in_tokens is null or p_out_tokens is null or p_attempts is null
     or p_in_price <= 0 or p_out_price <= 0 or p_in_tokens < 0 or p_out_tokens < 0 or p_attempts < 1 then
    raise exception 'invalid_amount';
  end if;
  num := p_attempts::numeric * (p_in_tokens::numeric * p_in_price::numeric + p_out_tokens::numeric * p_out_price::numeric);
  res := div(num + 999999, 1000000);
  if res > 9223372036854775807 then raise exception 'invalid_amount'; end if;
  return res::bigint;
end $$;

-- Cost of one finished provider attempt at the configured prices.
create or replace function model_cost_microusd(p_model text, p_in_tokens bigint, p_out_tokens bigint)
returns bigint language plpgsql stable as $$
declare pr model_prices;
begin
  select * into pr from model_prices where model = p_model;
  if not found then raise exception 'model_paused'; end if;
  return microusd_for_tokens(pr.input_microusd_per_mtok, pr.output_microusd_per_mtok, p_in_tokens, p_out_tokens, 1);
end $$;

-- Admits one model action or raises model_paused, budget_exhausted, rate_limited, invalid_amount.
-- Lock order: global budget lock, then the per-user lock inside reserve_action.
-- The budgets are estimates from configured prices, not a guaranteed dollar cap.
create or replace function reserve_model_action(p_user uuid, p_kind text, p_model text,
                                                p_max_input_tokens bigint, p_max_output_tokens bigint, p_attempts int)
returns uuid language plpgsql as $$
declare lim access_limits; pr model_prices; res bigint; day_sum numeric; all_sum numeric; rid uuid;
begin
  if p_user is null or p_kind is null or p_kind = '' or p_model is null
     or p_max_input_tokens is null or p_max_output_tokens is null
     or p_max_input_tokens <= 0 or p_max_output_tokens <= 0 then
    raise exception 'invalid_amount';
  end if;
  perform pg_advisory_xact_lock(hashtext('shiftready:model_budget'));
  select * into lim from access_limits;
  if not found or lim.kill_switch then raise exception 'model_paused'; end if;
  select * into pr from model_prices where model = p_model;
  if not found then raise exception 'model_paused'; end if;
  res := microusd_for_tokens(pr.input_microusd_per_mtok, pr.output_microusd_per_mtok,
                             p_max_input_tokens, p_max_output_tokens, p_attempts);
  if res <= 0 then raise exception 'invalid_amount'; end if;
  select coalesce(sum(coalesce(actual_microusd, reserved_microusd)), 0) into all_sum from model_usage;
  select coalesce(sum(coalesce(actual_microusd, reserved_microusd)), 0) into day_sum from model_usage
   where created_at > now() - interval '24 hours';
  if day_sum + res > lim.daily_budget_microusd or all_sum + res > lim.total_budget_microusd then
    raise exception 'budget_exhausted';
  end if;
  rid := reserve_action(p_user, p_kind);
  insert into model_usage (action_id, actor_id, flow, model, reserved_microusd, attempts_reserved)
  values (rid, p_user, p_kind, p_model, res, p_attempts);
  return rid;
end $$;

-- Durable marker written before each provider attempt. Refuses more attempts than were reserved.
create or replace function start_model_attempt(p_action uuid)
returns int language plpgsql as $$
declare u model_usage;
begin
  select * into u from model_usage where action_id = p_action for update;
  if not found then raise exception 'unknown_action'; end if;
  if u.settled_at is not null or u.attempts_started >= u.attempts_reserved then
    raise exception 'attempts_exhausted';
  end if;
  update model_usage set attempts_started = attempts_started + 1 where action_id = p_action;
  return u.attempts_started + 1;
end $$;

-- First settlement wins. Same value again: 'unchanged'. Different value: settlement_conflict.
create or replace function settle_model_action(p_action uuid, p_actual_microusd bigint)
returns text language plpgsql as $$
declare u model_usage;
begin
  if p_action is null or p_actual_microusd is null or p_actual_microusd < 0 then
    raise exception 'invalid_amount';
  end if;
  perform pg_advisory_xact_lock(hashtext('shiftready:model_budget'));
  select * into u from model_usage where action_id = p_action for update;
  if not found then raise exception 'unknown_action'; end if;
  if u.settled_at is null then
    update model_usage set actual_microusd = p_actual_microusd, settled_at = now() where action_id = p_action;
    if p_actual_microusd > u.reserved_microusd then return 'settled_over_reservation'; end if;
    return 'settled';
  elsif u.actual_microusd = p_actual_microusd then
    return 'unchanged';
  end if;
  raise exception 'settlement_conflict';
end $$;

-- Deletes expired guests and their private rows, in foreign-key order. Returns the number of guests removed.
-- Never touches audit_log, model_usage, seeded attempts, or any profile without a guest_profiles row.
-- A guest that other shared rows point to is skipped, not forced.
create or replace function cleanup_expired_guests(p_batch int)
returns int language plpgsql as $$
declare ids uuid[];
begin
  if p_batch is null or p_batch < 1 then return 0; end if;
  select array_agg(profile_id) into ids from (
    select g.profile_id from guest_profiles g
     where g.expires_at <= now()
       and not exists (select 1 from preceptor_weekly_digests d
                        where d.created_by = g.profile_id or d.approved_by = g.profile_id)
       and not exists (select 1 from reviewer_signoffs r where r.reviewer_id = g.profile_id)
       and not exists (select 1 from attempts a where a.learner_id = g.profile_id and a.is_synthetic_seed)
       and not exists (select 1 from attempts c join attempts p on p.id = c.parent_attempt_id
                        where p.learner_id = g.profile_id and c.learner_id <> g.profile_id)
     order by g.expires_at
     limit p_batch
     for update of g skip locked
  ) v;
  if ids is null then return 0; end if;

  delete from educator_reviews
   where educator_id = any(ids)
      or feedback_item_id in (
        select fi.id from feedback_items fi
          join feedback f on f.id = fi.feedback_id
          join attempts a on a.id = f.attempt_id
         where a.learner_id = any(ids));
  delete from feedback_items where feedback_id in (
    select f.id from feedback f join attempts a on a.id = f.attempt_id where a.learner_id = any(ids));
  delete from feedback where attempt_id in (select id from attempts where learner_id = any(ids));
  delete from attempts where learner_id = any(ids);
  delete from action_reservations where user_id = any(ids);
  delete from guest_profiles where profile_id = any(ids);
  delete from profiles where id = any(ids);
  return coalesce(array_length(ids, 1), 0);
end $$;

-- Creates one private synthetic guest on the 4-West demo unit, or raises guest_closed, guest_limit, invalid_guest.
-- The caller chooses only the role; the unit is fixed here.
create or replace function create_guest(p_role user_role, p_addr_hash text)
returns table (profile_id uuid, expires_at timestamptz) language plpgsql as $$
declare lim access_limits; uid uuid; pid uuid; exp timestamptz; n int;
begin
  if p_role is null or p_role not in ('learner', 'educator') or p_addr_hash is null or p_addr_hash = '' then
    raise exception 'invalid_guest';
  end if;
  perform pg_advisory_xact_lock(hashtext('shiftready:guest_create'));
  select * into lim from access_limits;
  if not found or lim.guest_session_hours is null
     or lim.guest_creates_per_hour <= 0 or lim.guest_creates_per_addr_per_hour <= 0 then
    raise exception 'guest_closed';
  end if;
  select u.id into uid from units u where u.name = '4-West Med-Surg' and u.is_demo;
  if not found then raise exception 'guest_closed'; end if;

  perform cleanup_expired_guests(50);

  select count(*) into n from guest_profiles g where g.created_at > now() - interval '1 hour';
  if n >= lim.guest_creates_per_hour then raise exception 'guest_limit'; end if;
  select count(*) into n from guest_profiles g
   where g.created_at > now() - interval '1 hour' and g.addr_hash = p_addr_hash;
  if n >= lim.guest_creates_per_addr_per_hour then raise exception 'guest_limit'; end if;

  pid := gen_random_uuid();
  exp := now() + make_interval(hours => lim.guest_session_hours);
  insert into profiles (id, display_name, role, unit_id, is_synthetic)
  values (pid,
          case p_role when 'learner' then 'Guest Learner ' else 'Guest Educator ' end || upper(substr(pid::text, 1, 6)),
          p_role, uid, true);
  insert into guest_profiles (profile_id, expires_at, addr_hash) values (pid, exp, p_addr_hash);
  return query select pid, exp;
end $$;
