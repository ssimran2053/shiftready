-- 0001_lean_schema.sql — ticket L1.1 (F017, F072, F114, N036)
-- Copied verbatim from docs/04_SDD_and_Architecture.md §12.2 (schema) and §12.3 (functions).
-- Lean subset per PROJECT_STATE.md L1.1. Omitted: `create extension vector` (L962),
-- policies, policy_versions, policy_chunks, competency_frameworks, escalation_rules,
-- learner_skill_snapshots, qa_answers, voice_leases, content_revisions, and all §12.4 RLS.
-- Exception approved by Sim (Nov 12): action_reservations (L1235-1241) is kept because the
-- §12.3 rate-limit function reserve_action (L1385-1395) writes to it.
-- Known gap: the SDD audit trigger blocks UPDATE and DELETE only, not TRUNCATE.

-- §12.2 L964-970: enum types
create type user_role as enum ('learner','educator','clinical_reviewer','admin');
create type content_status as enum ('draft','approved','retired');
create type verdict as enum ('covered','partial','missed','blocked_by_unrecognized_cue');
create type triage_tier as enum ('auto_approved','standard_sample','priority_review');
create type cue_family as enum ('deterioration_recognition','handoff_completeness','fall_safety','medication_safety');
create type incident_category as enum ('delayed_escalation','missed_lab_followup','handoff_omission','fall','medication_event');
create type warning_level as enum ('none','watch','alert');

-- §12.2 L972-986: units, profiles
create table units (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  timezone text not null default 'America/Los_Angeles',
  is_demo boolean not null default true
);

create table profiles (
  id uuid primary key,
  display_name text not null,
  role user_role not null,
  unit_id uuid references units(id),
  notice_accepted_at timestamptz,
  is_synthetic boolean not null default true
);

-- §12.2 L1022-1060: patients, chart_lines, scenarios, scenario_secrets
create table patients (
  id uuid primary key default gen_random_uuid(),
  synthea_id text not null unique,
  display_name text not null,
  fhir_bundle_json jsonb not null,
  chart_json jsonb not null,
  is_synthetic boolean not null default true check (is_synthetic)
);

create table chart_lines (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references patients(id),
  line_no int not null,
  section text not null,
  label text not null,
  value text not null,
  fhir_resource_ref text,
  loinc_code text,
  is_abnormal boolean not null default false,
  unique (patient_id, line_no)
);

create table scenarios (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('handoff','escalation')),
  title text not null,
  patient_id uuid not null references patients(id),
  unit_id uuid not null references units(id),
  version text not null,
  status content_status not null default 'draft',
  scenario_json jsonb not null default '{}'
);

create table scenario_secrets (
  scenario_id uuid primary key references scenarios(id),
  cue_json jsonb not null,
  script_json jsonb not null,
  allowed_numbers text[] not null default '{}'
);

-- §12.2 L1069-1092: scoring_keys, scoring_key_items
create table scoring_keys (
  id uuid primary key default gen_random_uuid(),
  scenario_id uuid not null references scenarios(id),
  purpose text not null check (purpose in ('handoff','escalation_call')),
  version text not null,
  status content_status not null default 'draft'
);

create table scoring_key_items (
  id uuid primary key default gen_random_uuid(),
  key_id uuid not null references scoring_keys(id),
  label text not null,
  sbar_section text not null check (sbar_section in ('S','B','A','R','READBACK')),
  chart_line_id uuid references chart_lines(id),
  critical boolean not null default false,
  urgency_class text not null default 'routine' check (urgency_class in ('intro','routine','urgent')),
  weight numeric not null default 1,
  ncjmm_step text not null check (ncjmm_step in ('recognize_cues','analyze_cues','prioritize_hypotheses','generate_solutions','take_action','evaluate_outcomes')),
  cex_domain text not null check (cex_domain in ('setting','organization','communication','content','clinical_judgment','professionalism')),
  aacn_code text not null,
  cue_family cue_family not null,
  parent_cue_item_id uuid references scoring_key_items(id),
  keywords text[] not null default '{}'
);

-- §12.2 L1102-1169: attempts, feedback, feedback_items, educator_reviews
create table attempts (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references profiles(id),
  scenario_id uuid not null references scenarios(id),
  kind text not null check (kind in ('handoff','escalation')),
  status text not null default 'in_progress' check (status in ('in_progress','submitted')),
  scoring_status text not null default 'not_started'
    check (scoring_status in ('not_started','pending','running','succeeded','failed')),
  parent_attempt_id uuid references attempts(id),
  scenario_version text not null default '1.0',
  config_version text not null default '1',
  route_option text,
  call_session_id uuid,
  scenario_hash text,
  key_hash text,
  config_hash text,
  call_started_at timestamptz,
  call_ended_at timestamptz,
  transcript text,
  decisions_json jsonb not null default '{}',
  call_log_json jsonb,
  call_result_json jsonb,
  stt_source text,
  is_synthetic_seed boolean not null default false,
  created_at timestamptz not null default now(),
  submitted_at timestamptz
);
create index attempts_scenario_time on attempts (scenario_id, submitted_at);

create table feedback (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references attempts(id),
  model text not null,
  prompt_version text not null,
  key_version text not null,
  coverage_json jsonb not null,
  run_metadata jsonb not null default '{}',
  cex_comments_json jsonb not null default '[]',
  acuity_inversion_flagged boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index one_feedback_per_attempt on feedback (attempt_id);

create table feedback_items (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references feedback(id),
  key_item_id uuid not null references scoring_key_items(id),
  verdict verdict not null,
  evidence text,
  evidence_char_start int,
  chart_line_id uuid references chart_lines(id),
  comment text,
  confidence numeric not null check (confidence between 0 and 1),
  triage_tier triage_tier not null,
  analysis_omitted boolean not null default false,
  needs_review boolean not null default false,
  reviewed_at timestamptz
);

create table educator_reviews (
  id uuid primary key default gen_random_uuid(),
  feedback_item_id uuid not null references feedback_items(id),
  educator_id uuid not null references profiles(id),
  override_verdict verdict,
  note text,
  created_at timestamptz not null default now()
);

-- §12.2 L1192-1241: audit_log, incident_reports, action_reservations
create table audit_log (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null default gen_random_uuid(),
  actor_id uuid,
  flow text not null,
  model text,
  prompt_version text,
  input_ref text,
  retrieved_chunk_ids uuid[] not null default '{}',
  policy_version_ids uuid[] not null default '{}',
  key_version text,
  verification_method text,
  request_config jsonb not null default '{}',
  output_json jsonb,
  input_tokens int,
  output_tokens int,
  latency_ms int,
  created_at timestamptz not null default now()
);
create index audit_rate on audit_log (actor_id, created_at);

create table incident_reports (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references units(id),
  occurred_at timestamptz not null,
  reported_at timestamptz not null,
  category incident_category not null,
  cue_family cue_family not null,
  severity text not null check (severity in ('no_harm','minor','moderate','severe')),
  shift text not null check (shift in ('day','night')),
  is_synthetic boolean not null default true check (is_synthetic),
  generator_seed int not null,
  source text not null check (source in ('seed','backtest')),
  check (reported_at >= occurred_at),
  check (
    (category in ('delayed_escalation','missed_lab_followup') and cue_family = 'deterioration_recognition')
    or (category = 'handoff_omission' and cue_family = 'handoff_completeness')
    or (category = 'fall' and cue_family = 'fall_safety')
    or (category = 'medication_event' and cue_family = 'medication_safety')
  )
);
create index incidents_unit_time on incident_reports (unit_id, reported_at);

create table action_reservations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  kind text not null,
  created_at timestamptz not null default now()
);
create index reservations_user_time on action_reservations (user_id, created_at);

-- §12.2 L1260-1317: incident_feed_status, unit_warnings, preceptor_weekly_digests, backtest_runs, reviewer_signoffs
create table incident_feed_status (
  unit_id uuid primary key references units(id),
  coverage_start timestamptz not null,
  last_heartbeat_at timestamptz not null
);

create table unit_warnings (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references units(id),
  cue_family cue_family not null,
  level warning_level not null,
  as_of timestamptz not null,
  rule_version text not null,
  summary_json jsonb not null,
  signal_a text not null default 'quiet',
  signal_b text not null default 'quiet',
  banner_shown_at timestamptz,
  responsible_role text not null default 'unit educator',
  created_at timestamptz not null default now(),
  unique (unit_id, cue_family, as_of, rule_version)
);

create table preceptor_weekly_digests (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references units(id),
  warning_id uuid references unit_warnings(id),
  kind text not null default 'huddle' check (kind in ('huddle','weekly_digest')),
  status text not null default 'draft' check (status in ('draft','approved_published')),
  summary_json jsonb not null,
  content_hash text,
  policy_version_ids uuid[] not null default '{}',
  reviewed_needed boolean not null default false,
  created_by uuid references profiles(id),
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  check (status = 'draft' or (approved_by is not null and approved_at is not null))
);

create table backtest_runs (
  id uuid primary key default gen_random_uuid(),
  seed int not null,
  rule_version text not null,
  config_json jsonb not null,
  metrics_json jsonb not null,
  report_md text not null,
  created_at timestamptz not null default now()
);

create table reviewer_signoffs (
  id uuid primary key default gen_random_uuid(),
  reviewer_id uuid not null references profiles(id),
  license_state text not null,
  item_type text not null,
  item_id uuid not null,
  item_version text not null,
  signed_at timestamptz not null default now()
);

-- §12.3 L1385-1395: rate limit
create or replace function reserve_action(p_user uuid, p_kind text)
returns uuid language plpgsql as $$
declare n int; rid uuid;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text));
  select count(*) into n from action_reservations
   where user_id = p_user and created_at > now() - interval '1 hour';
  if n >= 60 then raise exception 'rate_limited'; end if;
  insert into action_reservations (user_id, kind) values (p_user, p_kind) returning id into rid;
  return rid;
end $$;

-- §12.3 L1455-1458: audit_log is append-only
create or replace function deny_audit_change() returns trigger language plpgsql as $$
begin raise exception 'audit_log is append-only'; end $$;
create trigger audit_no_change before update or delete on audit_log
  for each row execute function deny_audit_change();
