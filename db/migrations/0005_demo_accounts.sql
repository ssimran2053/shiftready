-- 0005_demo_accounts.sql — ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial).
-- Approved by Sim on Nov 18, 2026 for a local build (docs/CHANGELOG.md). Not from the SDD.
--
-- A demo account is a private guest profile with a username and a password: it has a guest_profiles row,
-- so everything that is private for a guest stays private for it (huddle audience, reviews, attempts,
-- hourly limits, cleanup). No email is verified and there is no password recovery.
-- Ships CLOSED: account_signup_open is false. Closing signup blocks new public registrations only;
-- existing accounts still sign in and provision_demo_account still works.
-- 0001 to 0004 are unchanged except cleanup_expired_guests, replaced below with 0004's checks kept first.

alter table access_limits add column account_signup_open boolean not null default false;
-- The notice and the sign-up form say "60 days" as fixed text (lib/account-rules.ts ACCOUNT_TERMS):
-- if account_days changes, change that text and bump ACCOUNT_NOTICE_VERSION.
alter table access_limits add column account_days int not null default 60 check (account_days >= 1);

create table demo_accounts (
  profile_id uuid primary key references profiles(id),
  username text not null check (username ~ '^[A-Za-z0-9._@-]{3,20}$'),
  username_key text not null unique check (username_key = lower(username)),   -- case-insensitive uniqueness
  password_hash text not null check (password_hash <> ''),                    -- salted scrypt, never the password
  created_at timestamptz not null default now(),
  password_changed_at timestamptz not null default now()
);

-- Server-side account sessions. The cookie holds a random token; only its SHA-256 is stored.
create table user_sessions (
  token_hash text primary key check (token_hash <> ''),
  profile_id uuid not null references demo_accounts(profile_id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index user_sessions_profile on user_sessions (profile_id);
create index user_sessions_expires on user_sessions (expires_at);

-- One row per sign-in attempt that has started and has not succeeded. Written BEFORE the password is
-- checked, so a burst of simultaneous attempts counts against the limit; removed on success.
create table login_attempts (
  id uuid primary key default gen_random_uuid(),
  username_key text not null,
  addr_hash text not null,                     -- keyed HMAC, never the address
  at timestamptz not null default now()
);
create index login_attempts_user on login_attempts (username_key, at);
create index login_attempts_addr on login_attempts (addr_hash, at);

-- Admits one sign-in attempt or raises login_throttled. Lock order is always username, then address.
create or replace function begin_login_attempt(p_username_key text, p_addr_hash text,
                                               p_user_limit int, p_addr_limit int, p_window_seconds int)
returns uuid language plpgsql as $$
declare n int; rid uuid; since timestamptz;
begin
  if p_username_key is null or p_addr_hash is null or p_addr_hash = ''
     or p_user_limit is null or p_addr_limit is null or p_window_seconds is null
     or p_user_limit < 1 or p_addr_limit < 1 or p_window_seconds < 1 then
    raise exception 'invalid_login';
  end if;
  perform pg_advisory_xact_lock(7101, hashtext(p_username_key));
  perform pg_advisory_xact_lock(7102, hashtext(p_addr_hash));
  since := now() - make_interval(secs => p_window_seconds);
  -- Prune: this caller's old rows, and a bounded batch of anyone's rows older than a day, so names and
  -- addresses that never return do not stay in the table. Old rows are never counted, so this changes no limit.
  delete from login_attempts where at <= since and (username_key = p_username_key or addr_hash = p_addr_hash);
  delete from login_attempts where id in (
    select l.id from login_attempts l where l.at <= now() - interval '1 day' order by l.at limit 200 for update skip locked);
  select count(*) into n from login_attempts where username_key = p_username_key and at > since;
  if n >= p_user_limit then raise exception 'login_throttled'; end if;
  select count(*) into n from login_attempts where addr_hash = p_addr_hash and at > since;
  if n >= p_addr_limit then raise exception 'login_throttled'; end if;
  insert into login_attempts (username_key, addr_hash) values (p_username_key, p_addr_hash) returning id into rid;
  return rid;
end $$;

-- A successful sign-in does not count as a failure.
create or replace function clear_login_attempt(p_id uuid)
returns void language sql as $$ delete from login_attempts where id = p_id $$;

-- Shared by the two entry points below. Never called by the application.
create or replace function demo_account_insert(p_profile uuid, p_username text, p_password_hash text)
returns void language plpgsql as $$
declare ndays int;
begin
  select account_days into ndays from access_limits;
  if not found then raise exception 'signup_closed'; end if;
  update guest_profiles set expires_at = now() + make_interval(days => ndays) where profile_id = p_profile;
  update profiles set display_name = p_username where id = p_profile;
  begin
    insert into demo_accounts (profile_id, username, username_key, password_hash)
    values (p_profile, p_username, lower(p_username), p_password_hash);
  exception when unique_violation then
    raise exception 'username_taken';
  end;
end $$;

-- Public registration: needs open signup, and counts against the guest creation limits in create_guest.
-- Raises signup_closed, username_taken, invalid_account, guest_closed, guest_limit.
create or replace function create_demo_account(p_role user_role, p_addr_hash text, p_username text, p_password_hash text)
returns table (profile_id uuid, expires_at timestamptz) language plpgsql as $$
declare is_open boolean; pid uuid;
begin
  if p_username is null or p_username !~ '^[A-Za-z0-9._@-]{3,20}$' or p_password_hash is null or p_password_hash = '' then
    raise exception 'invalid_account';
  end if;
  select l.account_signup_open into is_open from access_limits l;
  if not found or not is_open then raise exception 'signup_closed'; end if;
  if exists (select 1 from demo_accounts a where a.username_key = lower(p_username)) then
    raise exception 'username_taken';
  end if;
  select g.profile_id into pid from create_guest(p_role, p_addr_hash) g;
  perform demo_account_insert(pid, p_username, p_password_hash);
  return query select g.profile_id, g.expires_at from guest_profiles g where g.profile_id = pid;
end $$;

-- Operator provisioning (scripts/demo-accounts.ts): works while signup is closed and skips the creation
-- limits. It takes no flag from a caller. EXECUTE is revoked from PUBLIC below; the owner keeps it.
-- OPEN HOSTED DECISION: the app and the scripts share one database role today, so this revoke does not
-- yet separate them. Before rollout the app's role must be shown unable to execute this function.
create or replace function provision_demo_account(p_role user_role, p_username text, p_password_hash text)
returns table (profile_id uuid, expires_at timestamptz) language plpgsql as $$
declare uid uuid; pid uuid;
begin
  if p_role is null or p_role not in ('learner', 'educator')
     or p_username is null or p_username !~ '^[A-Za-z0-9._@-]{3,20}$' or p_password_hash is null or p_password_hash = '' then
    raise exception 'invalid_account';
  end if;
  if exists (select 1 from demo_accounts a where a.username_key = lower(p_username)) then
    raise exception 'username_taken';
  end if;
  select u.id into uid from units u where u.name = '4-West Med-Surg' and u.is_demo;
  if not found then raise exception 'guest_closed'; end if;
  pid := gen_random_uuid();
  insert into profiles (id, display_name, role, unit_id, is_synthetic) values (pid, p_username, p_role, uid, true);
  insert into guest_profiles (profile_id, expires_at, addr_hash) values (pid, now() + interval '1 day', 'operator');
  perform demo_account_insert(pid, p_username, p_password_hash);
  return query select g.profile_id, g.expires_at from guest_profiles g where g.profile_id = pid;
end $$;
revoke execute on function provision_demo_account(user_role, text, text) from public;

-- Locks the account (the same locks a password change takes), then rechecks the hash that was just
-- verified and the expiry. Raises account_gone, password_changed, account_expired.
-- Lock order is guest_profiles, then demo_accounts: the order cleanup_expired_guests uses (it locks the
-- guest row, then deletes the credentials). One order everywhere, so sign-in and cleanup cannot deadlock.
create or replace function demo_account_lock(p_profile uuid, p_verified_hash text)
returns void language plpgsql as $$
declare h text; exp timestamptz;
begin
  select g.expires_at into exp from guest_profiles g where g.profile_id = p_profile for update;
  if not found then raise exception 'account_gone'; end if;
  select a.password_hash into h from demo_accounts a where a.profile_id = p_profile for update;
  if not found then raise exception 'account_gone'; end if;
  if p_verified_hash is null or h <> p_verified_hash then raise exception 'password_changed'; end if;
  if exp <= now() then raise exception 'account_expired'; end if;
end $$;

-- Sign-in: issues one session and extends the account lifetime, in the caller's transaction.
create or replace function issue_account_session(p_profile uuid, p_verified_hash text, p_token_hash text, p_session_seconds int)
returns timestamptz language plpgsql as $$
declare ndays int; exp timestamptz;
begin
  if p_token_hash is null or p_token_hash = '' or p_session_seconds is null or p_session_seconds < 1 then
    raise exception 'invalid_account';
  end if;
  perform demo_account_lock(p_profile, p_verified_hash);
  select account_days into ndays from access_limits;
  update guest_profiles set expires_at = now() + make_interval(days => ndays) where profile_id = p_profile;
  exp := now() + make_interval(secs => p_session_seconds);
  delete from user_sessions where profile_id = p_profile and expires_at <= now();
  insert into user_sessions (token_hash, profile_id, expires_at) values (p_token_hash, p_profile, exp);
  return exp;
end $$;

-- Password change: every session of the account is revoked and one new session replaces the caller's.
create or replace function change_demo_password(p_profile uuid, p_verified_hash text, p_new_hash text,
                                                p_token_hash text, p_session_seconds int)
returns timestamptz language plpgsql as $$
declare exp timestamptz;
begin
  if p_new_hash is null or p_new_hash = '' or p_token_hash is null or p_token_hash = ''
     or p_session_seconds is null or p_session_seconds < 1 then
    raise exception 'invalid_account';
  end if;
  perform demo_account_lock(p_profile, p_verified_hash);
  update demo_accounts set password_hash = p_new_hash, password_changed_at = now() where profile_id = p_profile;
  delete from user_sessions where profile_id = p_profile;
  exp := now() + make_interval(secs => p_session_seconds);
  insert into user_sessions (token_hash, profile_id, expires_at) values (p_token_hash, p_profile, exp);
  return exp;
end $$;

-- Rename. Raises username_taken (the unique key decides, also under a race) or invalid_account.
create or replace function rename_demo_account(p_profile uuid, p_verified_hash text, p_username text)
returns void language plpgsql as $$
begin
  if p_username is null or p_username !~ '^[A-Za-z0-9._@-]{3,20}$' then raise exception 'invalid_account'; end if;
  perform demo_account_lock(p_profile, p_verified_hash);
  begin
    update demo_accounts set username = p_username, username_key = lower(p_username) where profile_id = p_profile;
  exception when unique_violation then
    raise exception 'username_taken';
  end;
  update profiles set display_name = p_username where id = p_profile;
end $$;

-- cleanup_expired_guests: the selection and every protected-record check are 0004's, unchanged and first.
-- New: for the profiles that passed them, the account's sessions and credentials are deleted before the
-- guest row. A skipped profile keeps its credentials. Ordinary guests are handled exactly as before.
create or replace function cleanup_expired_guests(p_batch int)
returns int language plpgsql as $$
declare ids uuid[];
begin
  if p_batch is null or p_batch < 1 then return 0; end if;
  select array_agg(profile_id) into ids from (
    select g.profile_id from guest_profiles g
     where g.expires_at <= now()
       and not exists (select 1 from preceptor_weekly_digests d
                        where (d.created_by = g.profile_id or d.approved_by = g.profile_id)
                          and not (d.kind = 'huddle'
                                   and d.created_by = g.profile_id
                                   and (d.approved_by is null or d.approved_by = g.profile_id)
                                   and coalesce(d.summary_json->>'audience', '') = 'private'))
       and not exists (select 1 from reviewer_signoffs r where r.reviewer_id = g.profile_id)
       and not exists (select 1 from attempts a where a.learner_id = g.profile_id and a.is_synthetic_seed)
       and not exists (select 1 from attempts c join attempts p on p.id = c.parent_attempt_id
                        where p.learner_id = g.profile_id and c.learner_id <> g.profile_id)
     order by g.expires_at
     limit p_batch
     for update of g skip locked
  ) v;
  if ids is null then return 0; end if;

  -- Only rows the selection above allowed: each guest's own private huddles.
  delete from preceptor_weekly_digests d
   where d.kind = 'huddle'
     and d.created_by = any(ids)
     and (d.approved_by is null or d.approved_by = d.created_by)
     and coalesce(d.summary_json->>'audience', '') = 'private';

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
  delete from user_sessions where profile_id = any(ids);
  delete from demo_accounts where profile_id = any(ids);
  delete from guest_profiles where profile_id = any(ids);
  delete from profiles where id = any(ids);
  return coalesce(array_length(ids, 1), 0);
end $$;
