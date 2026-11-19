-- 0006_app_role.sql — ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial; KNOWN_ISSUES C34).
-- Approved by Sim on Nov 18, 2026. Separates the running app from the operator by database role.
--
-- Until now the app and the operator scripts connected as one role, the owner of everything, so the
-- revoke on provision_demo_account in 0005 separated nothing. This creates `shiftready_app`, a role that
-- owns nothing and can only do what the application does. The operator keeps the owner role (migrations,
-- seed, cleanup, pnpm demo:accounts).
--
-- The role is created WITHOUT login. An operator enables it by hand, outside Git:
--   alter role shiftready_app with login password '<chosen by the operator>';
-- and then points the app's DATABASE_URL at it. Rolling back is pointing DATABASE_URL at the owner again.
--
-- What shiftready_app cannot do:
--   - execute provision_demo_account, demo_account_insert or demo_account_lock;
--   - insert or update demo_accounts directly: credentials are written only by the four functions below,
--     which run as the owner (SECURITY DEFINER) and keep their own checks (open signup, row lock, hash recheck);
--   - change access_limits or model_prices (limits, budgets, the signup switch), or schema_migrations;
--   - update or delete audit_log (the trigger already refuses; now the privilege does too);
--   - create, alter or drop anything.
-- EVERY LATER MIGRATION THAT ADDS A TABLE OR A FUNCTION MUST GRANT IT HERE-STYLE, or the app cannot use it
-- (tests/db/app-role.test.ts fails on a table with no decision).

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'shiftready_app') then
    create role shiftready_app nologin;
  end if;
end $$;

do $$
declare s text := current_schema(); t text; r text;
begin
  execute format('grant usage on schema %I to shiftready_app', s);
  for t in select tablename from pg_tables where schemaname = s loop
    execute format('revoke all on table %I.%I from shiftready_app', s, t);
    if t = 'audit_log' then
      execute format('grant select, insert on table %I.%I to shiftready_app', s, t);
    elsif t in ('schema_migrations', 'access_limits', 'model_prices') then
      execute format('grant select on table %I.%I to shiftready_app', s, t);
    elsif t = 'demo_accounts' then
      execute format('grant select, delete on table %I.%I to shiftready_app', s, t);   -- delete: cleanup_expired_guests
    else
      execute format('grant select, insert, update, delete on table %I.%I to shiftready_app', s, t);
    end if;
  end loop;
  -- Credentials and sessions are never for a hosted data API. Other tables are left as they are here.
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on table %I.demo_accounts, %I.user_sessions, %I.login_attempts from %I', s, s, s, r);
    end if;
  end loop;
end $$;

-- The four credential writers run as the owner, with the search path fixed at this moment.
alter function create_demo_account(user_role, text, text, text) security definer set search_path from current;
alter function issue_account_session(uuid, text, text, int) security definer set search_path from current;
alter function change_demo_password(uuid, text, text, text, int) security definer set search_path from current;
alter function rename_demo_account(uuid, text, text) security definer set search_path from current;

-- Only the app role (and the owner) may call them; nobody else through PUBLIC.
revoke execute on function create_demo_account(user_role, text, text, text) from public;
revoke execute on function issue_account_session(uuid, text, text, int) from public;
revoke execute on function change_demo_password(uuid, text, text, text, int) from public;
revoke execute on function rename_demo_account(uuid, text, text) from public;
grant execute on function create_demo_account(user_role, text, text, text) to shiftready_app;
grant execute on function issue_account_session(uuid, text, text, int) to shiftready_app;
grant execute on function change_demo_password(uuid, text, text, text, int) to shiftready_app;
grant execute on function rename_demo_account(uuid, text, text) to shiftready_app;

-- Helpers of those functions and the operator entry point: the owner only.
revoke execute on function demo_account_insert(uuid, text, text) from public;
revoke execute on function demo_account_lock(uuid, text) from public;
revoke execute on function provision_demo_account(user_role, text, text) from public;
revoke execute on function demo_account_insert(uuid, text, text) from shiftready_app;
revoke execute on function demo_account_lock(uuid, text) from shiftready_app;
revoke execute on function provision_demo_account(user_role, text, text) from shiftready_app;
