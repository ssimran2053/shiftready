-- 0004_guest_huddle_cleanup.sql — ticket E6 (REQ-FUNC-097, 098; D11, C04). Approved by Sim, Nov 18, 2026 (local).
-- A guest educator's huddle is private to that guest (lib/huddle.ts: summary_json.audience = 'private',
-- set when the row is first inserted). Until now cleanup skipped every guest that any digest pointed to,
-- so a guest with a private huddle was never removed.
--
-- Change: an expired guest's own private huddles are deleted with the guest. A private huddle is a row
-- with kind 'huddle', created by that guest, approved by nobody else, and audience 'private'.
-- Unchanged: a guest referenced by any other digest (another profile's row, a weekly digest, a row with
-- no private audience), by reviewer_signoffs, or by seeded attempts is still skipped, not forced.
-- The audience test uses coalesce: a row with no audience must count as shared, not as unknown (NULL).
-- No table or column changes. The function body is otherwise the one from 0002_guest_access.sql.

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
  delete from guest_profiles where profile_id = any(ids);
  delete from profiles where id = any(ids);
  return coalesce(array_length(ids, 1), 0);
end $$;
