-- 0003_scoring_runs.sql — ticket B4 (REQ-FUNC-025, 026, 027, 129, 131; REQ-NONFUNC-005)
-- Scoring run identity and lease, stored run record, end offsets and hold reasons.
-- Approved by Sim on Nov 17, 2026 (B4 plan, Part A). All additive and nullable; no backfill, no deletion.

-- One feedback per attempt. 0001 already created the unique index one_feedback_per_attempt; this guard
-- refuses (and changes nothing) if duplicates exist, for example on a database where that index was dropped.
do $$
declare dup int;
begin
  select count(*) into dup from (select attempt_id from feedback group by attempt_id having count(*) > 1) d;
  if dup > 0 then
    raise exception '0003_scoring_runs refused: % attempt(s) have more than one feedback row; nothing was changed', dup;
  end if;
end $$;
create unique index if not exists one_feedback_per_attempt on feedback (attempt_id);

-- The execution identifier of the current scoring run and the start of its lease.
alter table attempts add column scoring_run_id uuid;
alter table attempts add column scoring_claimed_at timestamptz;

-- The run that wrote this feedback, and its run record (server-only: never selected by a reply builder).
alter table feedback add column scoring_run_id uuid unique;
alter table feedback add column scoring_json jsonb;

-- End offset of the evidence in the submitted text (UTF-16, exclusive), and the code-generated hold reasons.
alter table feedback_items add column evidence_char_end int;
alter table feedback_items add constraint feedback_items_evidence_end_check
  check (evidence_char_end is null or (evidence_char_start is not null and evidence_char_end > evidence_char_start));
alter table feedback_items add column hold_json jsonb;
