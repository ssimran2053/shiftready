// Tickets E4 (F125; reads F077, F078, F083, F087, F089) and E5 (readWarningDetail: F085, F086, F087, F089). Needs a reachable Postgres at DATABASE_URL (.env.local).
// Everything runs in a throwaway schema: migrate, seed, then the loader, the stored snapshots and the route.
// Tests that change data restore it before they end (the seed is idempotent).

import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApi, type ApiDeps } from '@/lib/api';
import { COOKIE_NAMES, loadSession, NOTICE_VERSION, signSession, type Role, type Session } from '@/lib/auth';
import { C } from '@/lib/config/constants';
import { unitWarningsHandler, unitWarningsOptions } from '@/lib/warning/api';
import { GROUP_TOO_SMALL } from '@/lib/warning/display';
import {
  buildWarningInputs,
  canonicalJson,
  COMPUTE_LOCK,
  computeAndStoreUnitWarnings,
  DEMO_SUPPRESSED_UNIT,
  demoAsOf,
  evidenceHash,
  readSuppressedDemoCard,
  readUnitWarnings,
  readWarningDetail,
  snapshotsFor,
  WarningAccessError,
  WarningSnapshotConflict,
  WARNINGS_UNAVAILABLE,
  type WarningSnapshot,
} from '@/lib/warning/load';
import { loadLocalEnv, migrate } from '@/scripts/migrate';
import { seed, UNIT_NORTH, UNIT_WEST } from '@/scripts/seed';

loadLocalEnv();
const url = process.env.DATABASE_URL;
if (!url) console.warn('tests/db/warning-load.test.ts skipped: DATABASE_URL is not set (.env.local).');

type Sql = ReturnType<typeof postgres>;
const SCHEMA = `e4_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
const TAG = `e4-${SCHEMA}`;
const AS_OF = new Date('2026-11-19T18:00:00-08:00'); // DEMO_AS_OF (CHANGELOG 2026-11-12)
const ENV = { DEMO_AS_OF: '2026-11-19T18:00:00-08:00' };
const SECRET = 'e4-test-secret-0123456789abcdef0123456789abcdef';
const ORIGIN = 'https://app.example';
const WAIT_MS = 10_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('demoAsOf (F125)', () => {
  it('needs a configured, valid timestamp and has no default', () => {
    expect(demoAsOf(ENV).getTime()).toBe(AS_OF.getTime());
    expect(() => demoAsOf({})).toThrow(/not set/);
    expect(() => demoAsOf({ DEMO_AS_OF: '  ' })).toThrow(/not set/);
    expect(() => demoAsOf({ DEMO_AS_OF: 'next Thursday' })).toThrow(/not a valid/);
  });

  it('the evidence hash ignores key order', () => {
    expect(canonicalJson({ b: 1, a: [{ d: null, c: 2 }] })).toBe('{"a":[{"c":2,"d":null}],"b":1}');
    expect(canonicalJson({ a: 1, b: undefined })).toBe('{"a":1}');
  });
});

describe.skipIf(!url)('E4 loader, stored snapshots and warning API', () => {
  let admin: Sql;
  let sql: Sql;
  let westId = '';
  let northId = '';
  let educator: Session;
  let educatorToken = '';
  let savedEnv: string | undefined;

  const conn = (name = TAG) =>
    postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA, application_name: name, statement_timeout: 30_000 } });

  type Row = { id: string; unit_id: string; cue_family: string; level: string; xmin: string; banner_shown_at: Date | null; body: string; summary_json: WarningSnapshot };
  const rows = () =>
    sql<Row[]>`select id, unit_id, cue_family, level, xmin::text as xmin, banner_shown_at, summary_json::text as body, summary_json
                 from unit_warnings order by id`;
  const frozen = (r: Row[]) => r.map((x) => ({ id: x.id, xmin: x.xmin, body: x.body, level: x.level }));
  const westRow = async (family: string) => (await rows()).find((r) => r.unit_id === westId && r.cue_family === family)!;
  const compute = (c: Sql = sql) => computeAndStoreUnitWarnings(c, [westId, northId], AS_OF);

  /** Moves this week's deterioration and fall reports out of every window, so two families' evidence changes. */
  const changeInputs = () => sql`
    update incident_reports
       set occurred_at = occurred_at - interval '70 days', reported_at = reported_at - interval '70 days'
     where unit_id = ${westId} and reported_at >= '2026-11-16T00:00:00-08:00'
       and cue_family in ('deterioration_recognition', 'fall_safety')`;
  const restore = () => seed(sql, { asOf: AS_OF });
  const addHuddle = (c: Sql, warningId: string, approved = false) =>
    c<{ id: string }[]>`
      insert into preceptor_weekly_digests (unit_id, warning_id, kind, status, summary_json, approved_by, approved_at)
      values (${westId}, ${warningId}, 'huddle', ${approved ? 'approved_published' : 'draft'}, '{}'::jsonb,
              ${approved ? educator.profileId : null}, ${approved ? new Date() : null})
      returning id`;
  const notGranted = async (n: number) => {
    const deadline = Date.now() + WAIT_MS;
    let w = 0;
    while (Date.now() < deadline) {
      w = (await admin<{ w: number }[]>`
        select count(distinct a.pid)::int as w from pg_locks l join pg_stat_activity a on a.pid = l.pid
         where not l.granted and a.application_name = ${TAG}`)[0]!.w;
      if (w >= n) return;
      await sleep(25);
    }
    throw new Error(`Only ${w} of ${n} connections were blocked within ${WAIT_MS} ms; the test did not overlap.`);
  };
  const token = (profileId: string, role: Role) => signSession({ profileId, role, expiresAt: new Date(Date.now() + 3_600_000) }, SECRET);
  const profileId = async (name: string) => (await sql<{ id: string }[]>`select id from profiles where display_name = ${name}`)[0]!.id;
  const route = () => {
    const d: ApiDeps = { sql: () => sql, secret: () => SECRET, now: () => new Date(), loadSession, log: () => {} };
    return createApi(d)(unitWarningsOptions, unitWarningsHandler);
  };
  const get = (query: string, cookie?: string) =>
    new Request(`${ORIGIN}/api/educator/unit-warnings${query}`, { headers: { host: 'app.example', ...(cookie ? { cookie } : {}) } });

  beforeAll(async () => {
    savedEnv = process.env.DEMO_AS_OF;
    process.env.DEMO_AS_OF = ENV.DEMO_AS_OF;
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create schema ${SCHEMA}`);
    sql = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: SCHEMA } });
    await migrate(sql);
    await seed(sql, { asOf: AS_OF });
    westId = (await sql<{ id: string }[]>`select id from units where name = ${UNIT_WEST}`)[0]!.id;
    northId = (await sql<{ id: string }[]>`select id from units where name = ${UNIT_NORTH}`)[0]!.id;
    const id = await profileId('Demo Educator (4-West)');
    await sql`update profiles set notice_accepted_at = now(), notice_version = ${NOTICE_VERSION} where id = ${id}`;
    educatorToken = token(id, 'educator');
    educator = (await loadSession(sql, educatorToken, 'educator', SECRET))!;
  }, 60_000);

  afterAll(async () => {
    if (savedEnv === undefined) delete process.env.DEMO_AS_OF;
    else process.env.DEMO_AS_OF = savedEnv;
    await sql?.end({ timeout: 5 });
    await admin?.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await admin?.end({ timeout: 5 });
  });

  describe('stored snapshots after the seed', () => {
    it('stores one snapshot per unit and family with the 06a §7.3 levels', async () => {
      const r = await rows();
      expect(r).toHaveLength(8);
      const level = (unit: string, family: string) => r.find((x) => x.unit_id === unit && x.cue_family === family)!.level;
      expect(level(westId, 'deterioration_recognition')).toBe('alert');
      expect(level(westId, 'fall_safety')).toBe('watch');
      expect(level(westId, 'handoff_completeness')).toBe('none');
      expect(level(westId, 'medication_safety')).toBe('none');
      for (const x of r) {
        expect(x.summary_json.evidenceHash).toBe(evidenceHash(x.summary_json));
        expect(x.summary_json.thresholds.MIN_GROUP_SIZE).toBe(C.MIN_GROUP_SIZE);
      }
    });

    it('never records a banner as shown, and a reseed keeps ids and the Alert banner (R4)', async () => {
      const before = await rows();
      expect(before.every((x) => x.banner_shown_at === null)).toBe(true);
      const again = await seed(sql, { asOf: AS_OF });
      const after = await rows();
      expect(frozen(after)).toEqual(frozen(before)); // unchanged evidence: rows not even rewritten
      expect(after.every((x) => x.banner_shown_at === null)).toBe(true);
      expect(again.warnings[UNIT_WEST]!.map((w) => w.id).sort()).toEqual(before.filter((x) => x.unit_id === westId).map((x) => x.id).sort());
      const det = await westRow('deterioration_recognition');
      expect(det.summary_json.family.banner).toBe(true);
    });

    it('holds no learner id or name (F089)', async () => {
      const people = await sql<{ id: string; display_name: string }[]>`select id, display_name from profiles`;
      const text = (await rows()).map((x) => x.body).join('\n');
      for (const p of people) {
        expect(text).not.toContain(p.id);
        expect(text).not.toContain(p.display_name);
      }
    });
  });

  describe('inputs (R1, R3)', () => {
    it('4-West: 12 active learners on the seeded attempts, feed as stored', async () => {
      const b = await buildWarningInputs(sql, westId, AS_OF);
      expect(b.rosterLearners).toBe(17); // 12 synthetic + 5 judge learner fixtures; guests are not counted
      expect(b.inputs.cues.length).toBeGreaterThan(0);
      expect(b.inputs.cues.every((c) => c.latestByLearner.length === 12)).toBe(true);
      expect(b.inputs.feeds.incident.lastHeartbeatAt).toBe(AS_OF.toISOString());
      expect(b.inputs.feeds.simulationLastAt).toBe(new Date('2026-11-18T15:00:00-08:00').toISOString());
      expect(b.inputs.priorSignals).toEqual([]);
      expect(b.inputs.priorBanners).toEqual([]);
    });

    it('3 North has no applicable key: it does not borrow Bed 12', async () => {
      const b = await buildWarningInputs(sql, northId, AS_OF);
      expect(b.inputs.cues).toEqual([]);
      expect(b.rosterLearners).toBe(6);
      const { snapshots } = snapshotsFor(b, AS_OF);
      expect(snapshots[0]!.unit).toMatchObject({ rosterLearners: 6, applicableCues: 0, suppression: 'group_below_minimum' });
    });

    it("another unit's approved key never enters a unit's inputs", async () => {
      const [patient] = await sql<{ id: string }[]>`select id from patients limit 1`;
      const [sc] = await sql<{ id: string }[]>`
        insert into scenarios (type, title, patient_id, unit_id, version, status)
        values ('handoff', 'E4 test scenario', ${patient!.id}, ${northId}, '1.0', 'approved') returning id`;
      const [key] = await sql<{ id: string }[]>`
        insert into scoring_keys (scenario_id, purpose, version, status) values (${sc!.id}, 'handoff', '1.0', 'approved') returning id`;
      const [item] = await sql<{ id: string }[]>`
        insert into scoring_key_items (key_id, label, sbar_section, critical, ncjmm_step, cex_domain, aacn_code, cue_family)
        values (${key!.id}, 'E4 test item', 'A', true, 'recognize_cues', 'content', 'X', 'deterioration_recognition') returning id`;
      try {
        const west = await buildWarningInputs(sql, westId, AS_OF);
        const north = await buildWarningInputs(sql, northId, AS_OF);
        expect(west.inputs.cues.map((c) => c.cueItemId)).not.toContain(item!.id);
        expect(north.inputs.cues.map((c) => c.cueItemId)).toEqual([item!.id]);
        expect(north.inputs.cues[0]!.latestByLearner).toEqual([]);
        // A draft key does not count either.
        await sql`update scoring_keys set status = 'draft' where id = ${key!.id}`;
        expect((await buildWarningInputs(sql, northId, AS_OF)).inputs.cues).toEqual([]);
      } finally {
        await sql`delete from scoring_key_items where id = ${item!.id}`;
        await sql`delete from scoring_keys where id = ${key!.id}`;
        await sql`delete from scenarios where id = ${sc!.id}`;
      }
    });

    it('a roster of 10 with no key is "no applicable key", not "group too small", and gets no card', async () => {
      const ids = Array.from({ length: 4 }, () => randomUUID());
      for (const id of ids) await sql`insert into profiles (id, display_name, role, unit_id) values (${id}, 'E4 Test Learner', 'learner', ${northId})`;
      try {
        const { snapshots } = snapshotsFor(await buildWarningInputs(sql, northId, AS_OF), AS_OF);
        expect(snapshots[0]!.unit).toMatchObject({ rosterLearners: 10, applicableCues: 0, suppression: 'no_applicable_key' });
        await compute();
        expect(await readSuppressedDemoCard(sql, educator, ENV)).toBeNull();
      } finally {
        await sql`delete from profiles where id in ${sql(ids)}`;
        await compute();
      }
      expect(await readSuppressedDemoCard(sql, educator, ENV)).not.toBeNull();
    });

    it('guest practice and later attempts do not reach a demo unit (SDD §9.3, C01)', async () => {
      const learner = await profileId('Judge Learner 1');
      const [seeded] = await sql<{ scenario_id: string }[]>`select scenario_id from attempts where is_synthetic_seed limit 1`;
      const items = await sql<{ id: string }[]>`select id from scoring_key_items where critical`;
      const made: string[] = [];
      for (const at of ['2026-11-18T12:00:00-08:00', '2026-11-20T09:00:00-08:00']) {
        const [a] = await sql<{ id: string }[]>`
          insert into attempts (learner_id, scenario_id, kind, status, scoring_status, is_synthetic_seed, submitted_at)
          values (${learner}, ${seeded!.scenario_id}, 'handoff', 'submitted', 'succeeded', false, ${at}) returning id`;
        const [f] = await sql<{ id: string }[]>`
          insert into feedback (attempt_id, model, prompt_version, key_version, coverage_json) values (${a!.id}, 'test', 'none', '1.0', '{}'::jsonb) returning id`;
        for (const i of items) {
          await sql`insert into feedback_items (feedback_id, key_item_id, verdict, confidence, triage_tier) values (${f!.id}, ${i.id}, 'covered', 0.9, 'standard_sample')`;
        }
        made.push(a!.id);
      }
      try {
        const b = await buildWarningInputs(sql, westId, AS_OF);
        expect(b.inputs.cues.every((c) => c.latestByLearner.length === 12)).toBe(true);
        expect(b.inputs.feeds.simulationLastAt).toBe(new Date('2026-11-18T15:00:00-08:00').toISOString());
        const before = frozen(await rows());
        await compute();
        expect(frozen(await rows())).toEqual(before);
      } finally {
        await sql`delete from feedback_items where feedback_id in (select id from feedback where attempt_id in ${sql(made)})`;
        await sql`delete from feedback where attempt_id in ${sql(made)}`;
        await sql`delete from attempts where id in ${sql(made)}`;
      }
    });

    it('a future or missing heartbeat is not turned into valid history (R1)', async () => {
      const det = async () => {
        const { result } = snapshotsFor(await buildWarningInputs(sql, westId, AS_OF), AS_OF);
        return { missing: result.missingFeeds, level: result.families.find((f) => f.cueFamily === 'deterioration_recognition')!.level };
      };
      expect(await det()).toEqual({ missing: [], level: 'alert' }); // exactly at asOf is fresh
      try {
        await sql`update incident_feed_status set last_heartbeat_at = ${new Date(AS_OF.getTime() + 1)} where unit_id = ${westId}`;
        const b = await buildWarningInputs(sql, westId, AS_OF);
        expect(b.inputs.feeds.incident.lastHeartbeatAt).toBe(new Date(AS_OF.getTime() + 1).toISOString()); // passed through, not clamped
        expect(await det()).toEqual({ missing: ['incident'], level: 'watch' });
        await sql`delete from incident_feed_status where unit_id = ${westId}`;
        const none = await buildWarningInputs(sql, westId, AS_OF);
        expect(none.inputs.feeds.incident).toEqual({ coverageStart: null, lastHeartbeatAt: null });
        expect(await det()).toEqual({ missing: ['incident'], level: 'watch' });
      } finally {
        await restore();
      }
      expect(await det()).toEqual({ missing: [], level: 'alert' });
    });
  });

  describe('reads (stored snapshot only)', () => {
    it('4-West: the Alert with the combined banner, fall safety Watch, the rest quiet', async () => {
      const r = await readUnitWarnings(sql, educator, ENV);
      if (r.status !== 'ok') throw new Error('unavailable');
      const det = await westRow('deterioration_recognition');
      expect(r.res.asOf).toBe(AS_OF.toISOString());
      expect(r.res.isDemoDate).toBe(true);
      expect(r.res.suppressed).toBe(false);
      expect(r.res.banners).toEqual([
        {
          id: det.id,
          cueFamily: 'deterioration_recognition',
          level: 'alert',
          displayPercent: 'about 75%',
          incidentTrend: { current: 4, baselineMean: 0.875 },
          limitedBy: [],
        },
      ]);
      expect(r.res.others.map((o) => [o.cueFamily, o.level])).toEqual([
        ['fall_safety', 'watch'],
        ['handoff_completeness', 'none'],
        ['medication_safety', 'none'],
      ]);
      const fall = r.res.others[0]!;
      expect(fall).toMatchObject({ id: (await westRow('fall_safety')).id, displayPercent: null, incidentTrend: { current: 3, baselineMean: 0.375 } });
      expect(r.view.banners).toEqual([
        {
          cueFamily: 'deterioration_recognition',
          text: 'Unit Alert (4-West Med-Surg, synthetic data): about 75% of new nurses missed a critical recognizing deterioration cue this week, and delayed-escalation and missed-lab reports are above baseline.',
        },
      ]);
      expect(r.warningIds.deterioration_recognition).toBe(det.id);
    });

    it('the response carries no learner id or name (F089)', async () => {
      const r = await readUnitWarnings(sql, educator, ENV);
      const text = JSON.stringify(r);
      for (const p of await sql<{ id: string; display_name: string }[]>`select id, display_name from profiles`) {
        expect(text).not.toContain(p.id);
        expect(text).not.toContain(p.display_name);
      }
    });

    it('3 North: the card is the unit name and the fixed note, nothing else', async () => {
      expect(DEMO_SUPPRESSED_UNIT).toBe(UNIT_NORTH);
      expect(await readSuppressedDemoCard(sql, educator, ENV)).toEqual({ unitName: UNIT_NORTH, note: GROUP_TOO_SMALL });
      expect(await readSuppressedDemoCard(sql, educator, {})).toBeNull();
      await sql`update units set is_demo = false where id = ${northId}`;
      try {
        expect(await readSuppressedDemoCard(sql, educator, ENV)).toBeNull();
      } finally {
        await sql`update units set is_demo = true where id = ${northId}`;
      }
    });

    it('reads refuse anything but an educator who accepted the notice', async () => {
      const learner: Session = { ...educator, role: 'learner' };
      const noNotice: Session = { ...educator, noticeAccepted: false };
      const noUnit: Session = { ...educator, unitId: null };
      for (const s of [learner, noNotice, noUnit]) {
        await expect(readUnitWarnings(sql, s, ENV)).rejects.toBeInstanceOf(WarningAccessError);
        await expect(readSuppressedDemoCard(sql, s, ENV)).rejects.toBeInstanceOf(WarningAccessError);
      }
    });

    it('reads write nothing: they run in a read-only transaction and leave every row as it was', async () => {
      const before = frozen(await rows());
      await sql.begin('read only', async (tx) => {
        const q = tx as unknown as Sql;
        expect((await readUnitWarnings(q, educator, ENV)).status).toBe('ok');
        expect(await readSuppressedDemoCard(q, educator, ENV)).not.toBeNull();
      });
      const res = await route()(get(`?unitId=${westId}`, `${COOKIE_NAMES.educator}=${educatorToken}`));
      expect(res.status).toBe(200);
      expect(frozen(await rows())).toEqual(before);
      expect(Number((await sql<{ n: string }[]>`select count(*) as n from preceptor_weekly_digests`)[0]!.n)).toBe(0);
    });

    it('answers "unavailable" instead of computing when the snapshot is missing, unconfigured or altered', async () => {
      const before = frozen(await rows());
      expect(await readUnitWarnings(sql, educator, {})).toEqual({ status: 'unavailable', reason: 'not_configured' });
      expect(await readUnitWarnings(sql, educator, { DEMO_AS_OF: '2026-11-18T23:59:00-08:00' })).toEqual({ status: 'unavailable', reason: 'not_computed' });
      expect(frozen(await rows())).toEqual(before); // nothing was created for the other instant

      const det = await westRow('deterioration_recognition');
      await sql`update unit_warnings set summary_json = jsonb_set(summary_json, '{family,signalB,count}', '9') where id = ${det.id}`;
      try {
        expect(await readUnitWarnings(sql, educator, ENV)).toEqual({ status: 'unavailable', reason: 'not_computed' });
      } finally {
        await compute(); // hash differs, no huddle: repaired in place
      }
      expect((await westRow('deterioration_recognition')).id).toBe(det.id);
      expect((await readUnitWarnings(sql, educator, ENV)).status).toBe('ok');

      await sql`update units set is_demo = false where id = ${westId}`;
      try {
        expect(await readUnitWarnings(sql, educator, ENV)).toEqual({ status: 'unavailable', reason: 'not_demo_unit' });
      } finally {
        await sql`update units set is_demo = true where id = ${westId}`;
      }
    });
  });

  describe('drill-down read by id (E5, stored snapshot only)', () => {
    /** Rewrites one stored snapshot with a valid hash of its new body, as an older or damaged computation would leave it. */
    const rewrite = async (id: string, change: (s: WarningSnapshot) => void) => {
      const [r] = await sql<{ summary_json: WarningSnapshot }[]>`select summary_json from unit_warnings where id = ${id}`;
      const snap = structuredClone(r!.summary_json);
      change(snap);
      snap.evidenceHash = evidenceHash(snap);
      await sql`update unit_warnings set summary_json = ${sql.json(snap as unknown as Parameters<Sql['json']>[0])} where id = ${id}`;
    };
    const detail = async (id: string, s: Session = educator) => {
      const r = await readWarningDetail(sql, s, id, ENV);
      if (r.status !== 'ok') throw new Error(`expected ok, got ${JSON.stringify(r)}`);
      return r.detail;
    };

    it('returns the stored figures of the Alert: eight weekly counts, mean, SD, threshold, constants, date, rule', async () => {
      const det = await westRow('deterioration_recognition');
      const d = await detail(det.id);
      expect(d).toMatchObject({
        id: det.id,
        cueFamily: 'deterioration_recognition',
        unitName: UNIT_WEST,
        asOf: AS_OF.toISOString(),
        isDemoDate: true,
        ruleVersion: 'uew-1.0',
        timezone: 'America/Los_Angeles',
        suppression: null,
        missingFeedsNotice: null,
        disclaimer: 'Not for employment, evaluation, or disciplinary use.',
      });
      const b = d.evidence!.signalB;
      expect(b.state).toBe('fires');
      expect(b.count).toBe(4);
      expect(b.baselineWeeklyCounts).toEqual([1, 0, 1, 2, 1, 1, 0, 1]);
      expect(b.baselineMean).toBe(0.875);
      expect(b.baselineSd).toBeCloseTo(0.599, 3);
      expect(b.threshold).toBe(2.875);
      expect(b).toEqual(det.summary_json.family.signalB); // exactly what is stored
      expect(d.thresholds).toEqual(det.summary_json.thresholds);
      const f = d.evidence!.family;
      expect(f.level).toBe('alert');
      expect(f.recommendation).toEqual({ role: 'Unit nurse educator', action: 'Review the evidence, then run a pre-shift huddle on this cue.' });
      const firing = f.signalA.cues.filter((c) => c.shown && c.fires);
      expect(firing.length).toBeGreaterThan(0);
      expect(firing[0]).toMatchObject({ activeLearners: 12, missedPercent: '75%', cvi: 1.5 });
      expect(d.evidence!.bannerText).toMatch(/^Unit Alert \(4-West Med-Surg, synthetic data\): about 75% /);
    });

    it('a Watch family has its evidence and no banner text', async () => {
      const d = await detail((await westRow('fall_safety')).id);
      expect(d.evidence!.family.level).toBe('watch');
      expect(d.evidence!.bannerText).toBeNull();
      expect(d.evidence!.signalB).toMatchObject({ count: 3, baselineMean: 0.375, threshold: 2.375 });
    });

    it('unknown, malformed and other-unit ids all answer the same not_found', async () => {
      const north = (await rows()).find((r) => r.unit_id === northId)!;
      const answers = [];
      for (const id of [north.id, randomUUID(), 'not-a-uuid', '']) answers.push(await readWarningDetail(sql, educator, id, ENV));
      for (const a of answers) expect(a).toEqual({ status: 'not_found' });
      // Still not_found when nothing is configured: the answer never tells an existing foreign id from a missing one.
      expect(await readWarningDetail(sql, educator, north.id, {})).toEqual(await readWarningDetail(sql, educator, randomUUID(), {}));
    });

    it('refuses anything but an educator who accepted the notice', async () => {
      const det = await westRow('deterioration_recognition');
      const learner: Session = { ...educator, role: 'learner' };
      const noNotice: Session = { ...educator, noticeAccepted: false };
      const noUnit: Session = { ...educator, unitId: null };
      for (const s of [learner, noNotice, noUnit]) {
        await expect(readWarningDetail(sql, s, det.id, ENV)).rejects.toBeInstanceOf(WarningAccessError);
      }
    });

    it('a suppressed unit gets no evidence anywhere in the response (F087)', async () => {
      const north = (await rows()).find((r) => r.unit_id === northId && r.cue_family === 'fall_safety')!;
      const d = await detail(north.id, { ...educator, unitId: northId });
      expect(d.suppression).toBe('group_below_minimum');
      expect(d.evidence).toBeNull();
      expect(d.missingFeedsNotice).toBeNull();
      const allowed = ['asOf', 'cueFamily', 'disclaimer', 'evidence', 'id', 'isDemoDate', 'missingFeedsNotice', 'ruleVersion', 'suppression', 'syntheticLabel', 'thresholds', 'timezone', 'unitName'];
      expect(Object.keys(d).sort()).toEqual(allowed);
      const text = JSON.stringify(d);
      for (const word of ['level', 'count', 'baseline', 'signalA', 'signalB', 'cvi', 'Percent', 'rosterLearners']) expect(text).not.toContain(word);
    });

    it('a cue under the minimum group carries no counts in the detail', async () => {
      const det = await westRow('deterioration_recognition');
      await rewrite(det.id, (s) => {
        for (const c of s.family.signalA.cues) Object.assign(c, { active: 9, misses: 9, excludedPendingReview: 3, belowMinGroup: true, fires: false });
      });
      try {
        const d = await detail(det.id);
        expect(d.evidence!.family.signalA.cues.length).toBeGreaterThan(0);
        for (const c of d.evidence!.family.signalA.cues) {
          expect(c).toEqual({ cueItemId: c.cueItemId, shown: false, note: GROUP_TOO_SMALL });
        }
        expect(JSON.stringify(d.evidence!.family.signalA)).not.toMatch(/misses|activeLearners|missedPercent|"cvi"|excludedPendingReview/);
      } finally {
        await compute();
      }
    });

    it('returns the constants stored with the snapshot, not the current ones', async () => {
      const det = await westRow('deterioration_recognition');
      await rewrite(det.id, (s) => {
        s.thresholds.CVI_THRESHOLD = 1.1;
        s.thresholds.FEED_STALE_DAYS = 21;
      });
      try {
        const d = await detail(det.id);
        expect(d.thresholds.CVI_THRESHOLD).toBe(1.1);
        expect(d.thresholds.FEED_STALE_DAYS).toBe(21);
        expect(C.CVI_THRESHOLD).toBe(1.2); // the current constant is untouched and not substituted
        expect(d.evidence!.signalB.threshold).toBe(2.875); // stored, not recomputed
      } finally {
        await compute();
      }
    });

    it('answers unavailable when a field the stored state requires is missing', async () => {
      const det = await westRow('deterioration_recognition');
      const incomplete = { status: 'unavailable', reason: 'incomplete_snapshot' };
      const cases: Array<(s: WarningSnapshot) => void> = [
        (s) => void (s.family.signalB.baselineWeeklyCounts = s.family.signalB.baselineWeeklyCounts.slice(1)), // 7 weeks while "fires"
        (s) => void (s.family.signalB.baselineSd = null),
        (s) => void (s.family.signalB.threshold = null),
        (s) => void delete (s.family.signalB as Partial<typeof s.family.signalB>).baselineMean,
        (s) => void delete s.thresholds.INCIDENT_SD_MULTIPLIER,
        // No baseline computed, yet a figure is present: half a state is not accepted either.
        (s) => void Object.assign(s.family.signalB, { state: 'insufficient_baseline', baselineWeeklyCounts: [], baselineSd: null, threshold: null }),
      ];
      try {
        for (const change of cases) {
          await rewrite(det.id, change);
          expect(await readWarningDetail(sql, educator, det.id, ENV)).toEqual(incomplete);
          await compute();
        }
        // Unit facts that no longer match the unit's other three snapshots fail the E4 consistency check first.
        await rewrite(det.id, (s) => void delete (s.unit as Partial<typeof s.unit>).timezone);
        expect(await readWarningDetail(sql, educator, det.id, ENV)).toEqual({ status: 'unavailable', reason: 'not_computed' });
        await compute();
        // A complete "insufficient baseline" snapshot is valid and shows no baseline figures.
        await rewrite(det.id, (s) =>
          void Object.assign(s.family.signalB, { state: 'insufficient_baseline', baselineWeeklyCounts: [], baselineMean: null, baselineSd: null, threshold: null }),
        );
        const d = await detail(det.id);
        expect(d.evidence!.signalB).toMatchObject({ state: 'insufficient_baseline', baselineWeeklyCounts: [], baselineMean: null });
      } finally {
        await compute();
      }
      // Altered without a matching hash, not configured, or another instant: unavailable, as for the dashboard.
      await sql`update unit_warnings set summary_json = jsonb_set(summary_json, '{family,signalB,count}', '9') where id = ${det.id}`;
      try {
        expect(await readWarningDetail(sql, educator, det.id, ENV)).toEqual({ status: 'unavailable', reason: 'not_computed' });
      } finally {
        await compute();
      }
      expect(await readWarningDetail(sql, educator, det.id, {})).toEqual({ status: 'unavailable', reason: 'not_configured' });
      expect((await readWarningDetail(sql, educator, det.id, ENV)).status).toBe('ok');
    });

    it('names the cues from the scoring key, with the parent of a dependent cue (K12, F085)', async () => {
      const det = await westRow('deterioration_recognition');
      const before = frozen(await rows());
      const d = await detail(det.id);
      const ids = d.evidence!.family.signalA.cues.map((c) => c.cueItemId);
      expect(ids.length).toBeGreaterThan(0);
      const key = await sql<{ id: string; label: string; parent: string | null }[]>`
        select i.id, i.label, p.label as parent from scoring_key_items i
          left join scoring_key_items p on p.id = i.parent_cue_item_id where i.id in ${sql(ids)}`;
      expect(Object.keys(d.cueNames!).sort()).toEqual([...ids].sort());
      for (const k of key) expect(d.cueNames![k.id]).toEqual({ label: k.label, dependsOn: k.parent });
      // The seeded Bed 12 key: the potassium cue, and a cue that depends on it.
      const potassium = key.find((k) => /potassium 3\.1/i.test(k.label))!;
      expect(potassium.parent).toBeNull();
      expect(key.some((k) => k.parent === potassium.label)).toBe(true);
      // Reading the names changes no stored snapshot and no evidence hash.
      expect(frozen(await rows())).toEqual(before);
    });

    it('gives no cue name to a learner, to another unit\'s educator, or for a suppressed unit (K12)', async () => {
      const det = await westRow('deterioration_recognition');
      const labels = (await sql<{ label: string }[]>`select label from scoring_key_items`).map((r) => r.label);
      expect(labels.length).toBeGreaterThan(0);
      const none = (v: unknown) => {
        const text = JSON.stringify(v);
        for (const l of labels) expect(text).not.toContain(l);
        expect(text).not.toContain('cueNames');
      };
      // A learner is refused before any read.
      const refused = await readWarningDetail(sql, { ...educator, role: 'learner' }, det.id, ENV).catch((e: unknown) => e);
      expect(refused).toBeInstanceOf(WarningAccessError);
      none(String((refused as Error).message));
      // An educator of another unit gets the same not_found as for an unknown id.
      const other = await readWarningDetail(sql, { ...educator, unitId: northId }, det.id, ENV);
      expect(other).toEqual({ status: 'not_found' });
      none(other);
      // A suppressed unit view carries no names.
      const north = (await rows()).find((r) => r.unit_id === northId && r.cue_family === 'fall_safety')!;
      none(await detail(north.id, { ...educator, unitId: northId }));
    });

    it('carries no learner id or name, and writes nothing (F089)', async () => {
      const before = frozen(await rows());
      const ids = before.map((r) => r.id);
      const people = await sql<{ id: string; display_name: string }[]>`select id, display_name from profiles`;
      await sql.begin('read only', async (tx) => {
        const q = tx as unknown as Sql;
        for (const id of [...ids, randomUUID(), 'x']) {
          const text = JSON.stringify(await readWarningDetail(q, educator, id, ENV));
          for (const p of people) {
            expect(text).not.toContain(p.id);
            expect(text).not.toContain(p.display_name);
          }
          expect(text).not.toContain('pseudonym');
        }
      });
      expect(frozen(await rows())).toEqual(before);
      expect(Number((await sql<{ n: string }[]>`select count(*) as n from preceptor_weekly_digests`)[0]!.n)).toBe(0);
    });
  });

  describe('GET /api/educator/unit-warnings', () => {
    const cookie = () => `${COOKIE_NAMES.educator}=${educatorToken}`;

    it('returns the SDD §5.6 body for the educator’s own unit', async () => {
      const res = await route()(get(`?unitId=${westId}`, cookie()));
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      const body = await res.json();
      expect(Object.keys(body).sort()).toEqual(['asOf', 'banners', 'isDemoDate', 'others', 'suppressed']);
      expect(body.banners).toHaveLength(1);
      expect(body.banners[0]).toMatchObject({ cueFamily: 'deterioration_recognition', level: 'alert', displayPercent: 'about 75%' });
    });

    it('refuses other units, other roles, bad input and an unaccepted notice', async () => {
      const r = route();
      expect((await r(get(`?unitId=${westId}`))).status).toBe(401);
      const learnerToken = token(await profileId('Synthetic Learner 4W-01'), 'learner');
      expect((await r(get(`?unitId=${westId}`, `${COOKIE_NAMES.learner}=${learnerToken}`))).status).toBe(401);
      expect((await r(get(`?unitId=${westId}`, `${COOKIE_NAMES.educator}=${learnerToken}`))).status).toBe(401);
      expect((await r(get(`?unitId=${northId}`, cookie()))).status).toBe(403);
      expect((await r(get(`?unitId=${randomUUID()}`, cookie()))).status).toBe(403);
      expect((await r(get('', cookie()))).status).toBe(400);
      expect((await r(get('?unitId=4-west', cookie()))).status).toBe(400);
      expect((await r(get(`?unitId=${westId}&as=educator`, cookie()))).status).toBe(400);
      const judge = token(await profileId('Judge Educator'), 'educator'); // notice not accepted
      expect((await r(get(`?unitId=${westId}`, `${COOKIE_NAMES.educator}=${judge}`))).status).toBe(403);
    });

    it('answers 503 with the unavailable message when no snapshot exists for the configured instant', async () => {
      process.env.DEMO_AS_OF = '2026-11-18T23:59:00-08:00';
      try {
        const res = await route()(get(`?unitId=${westId}`, cookie()));
        expect(res.status).toBe(503);
        expect(await res.json()).toEqual({ error: { code: 'upstream', message: WARNINGS_UNAVAILABLE } });
      } finally {
        process.env.DEMO_AS_OF = ENV.DEMO_AS_OF;
      }
    });
  });

  describe('changed evidence and huddles (R2)', () => {
    it('with no huddle, changed evidence is replaced in place and every id stays', async () => {
      const before = await rows();
      await changeInputs();
      try {
        const out = await compute();
        const change = (family: string) => out.find((w) => w.unitId === westId && w.cueFamily === family)!.change;
        expect(change('deterioration_recognition')).toBe('updated');
        expect(change('fall_safety')).toBe('updated');
        expect(change('handoff_completeness')).toBe('unchanged');
        expect(out.filter((w) => w.unitId === northId).every((w) => w.change === 'unchanged')).toBe(true);
        const after = await rows();
        expect(after.map((x) => x.id)).toEqual(before.map((x) => x.id));
        expect((await westRow('deterioration_recognition')).level).toBe('watch'); // Signal A alone
        expect((await westRow('fall_safety')).level).toBe('none');
      } finally {
        await restore();
      }
      expect(frozen(await rows()).map((x) => x.body)).toEqual(frozen(before).map((x) => x.body));
    });

    for (const approved of [false, true]) {
      it(`a ${approved ? 'approved' : 'draft'} huddle on one changed family leaves ALL snapshots unchanged`, async () => {
        const before = frozen(await rows());
        const fall = await westRow('fall_safety');
        const [h] = await addHuddle(sql, fall.id, approved);
        await changeInputs();
        try {
          const err = await compute().then(
            () => null,
            (e: unknown) => e,
          );
          expect(err).toBeInstanceOf(WarningSnapshotConflict);
          expect((err as WarningSnapshotConflict).conflicts).toEqual([
            { warningId: fall.id, huddleId: h!.id, huddleStatus: approved ? 'approved_published' : 'draft' },
          ]);
          expect(frozen(await rows())).toEqual(before); // deterioration changed too, and was not written
          // The seed itself refuses the same way, and still leaves the snapshots alone.
          await sql`delete from incident_feed_status where unit_id = ${northId}`; // makes 3 North's evidence differ as well
          await expect(compute()).rejects.toBeInstanceOf(WarningSnapshotConflict);
          expect(frozen(await rows())).toEqual(before);
        } finally {
          await sql`delete from preceptor_weekly_digests where id = ${h!.id}`;
          await restore();
        }
        expect(frozen(await rows()).map((x) => x.body)).toEqual(before.map((x) => x.body));
      });
    }

    it('a huddle on an unchanged family does not block the others', async () => {
      const handoff = await westRow('handoff_completeness');
      const [h] = await addHuddle(sql, handoff.id);
      await changeInputs();
      try {
        const out = await compute();
        expect(out.find((w) => w.id === handoff.id)!.change).toBe('unchanged');
      } finally {
        await sql`delete from preceptor_weekly_digests where id = ${h!.id}`;
        await restore();
      }
    });
  });

  describe('concurrency (separate connections, overlap confirmed in pg_locks)', () => {
    it('two first-time computations are serialized: one creates the rows, the other finds them', async () => {
      const before = (await rows()).map((x) => x.body).sort();
      await sql`delete from unit_warnings`;
      const holder = conn('e4-holder');
      const a = conn();
      const b = conn();
      let release: () => void = () => {};
      const gate = new Promise<void>((r) => (release = r));
      let markHeld: () => void = () => {};
      const held = new Promise<void>((r) => (markHeld = r));
      const holding = holder.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(hashtextextended(${COMPUTE_LOCK}, 0))`;
        markHeld();
        await gate;
      });
      holding.catch(() => {});
      try {
        await held;
        const both = Promise.all([compute(a), compute(b)]);
        both.catch(() => {});
        await notGranted(2); // both are waiting on the compute lock at the same time
        release();
        await holding;
        const [x, y] = await both;
        const kinds = [x, y].map((o) => [...new Set(o.map((w) => w.change))].join()).sort();
        expect(kinds).toEqual(['inserted', 'unchanged']);
        expect(x.map((w) => w.id).sort()).toEqual(y.map((w) => w.id).sort());
        const after = await rows();
        expect(after).toHaveLength(8);
        expect(after.map((r) => r.body).sort()).toEqual(before);
      } finally {
        release();
        await holding.catch(() => {});
        await Promise.all([holder.end({ timeout: 5 }), a.end({ timeout: 5 }), b.end({ timeout: 5 })]);
      }
    }, 30_000);

    it('a huddle insert that starts while a computation holds the rows waits until it commits', async () => {
      const fall = await westRow('fall_safety');
      await changeInputs();
      const blocker = conn('e4-blocker');
      const computer = conn();
      const huddler = conn();
      let release: () => void = () => {};
      const gate = new Promise<void>((r) => (release = r));
      let markHeld: () => void = () => {};
      const held = new Promise<void>((r) => (markHeld = r));
      // Holds a table the computation reads AFTER it has locked the warning rows, so it stops while holding them.
      const blocking = blocker.begin(async (tx) => {
        await tx`lock table incident_feed_status in access exclusive mode`;
        markHeld();
        await gate;
      });
      blocking.catch(() => {});
      const order: string[] = [];
      let huddleId = '';
      try {
        await held;
        const computing = compute(computer).then((o) => (order.push('compute'), o));
        computing.catch(() => {});
        await notGranted(1); // the computation is stopped, holding its row locks
        const inserting = addHuddle(huddler, fall.id).then((r) => (order.push('huddle'), r));
        inserting.catch(() => {});
        await notGranted(2); // the huddle insert is blocked too
        expect(order).toEqual([]);
        release();
        await blocking;
        const out = await computing;
        huddleId = (await inserting)[0]!.id;
        expect(order).toEqual(['compute', 'huddle']);
        expect(out.find((w) => w.id === fall.id)!.change).toBe('updated');
        // The huddle is now attached to the new evidence; from here on a further change is refused.
        await restore().then(
          () => expect.unreachable('the reseed should refuse'),
          (e: unknown) => expect(e).toBeInstanceOf(WarningSnapshotConflict),
        );
      } finally {
        release();
        await blocking.catch(() => {});
        if (huddleId) await sql`delete from preceptor_weekly_digests where id = ${huddleId}`;
        await Promise.all([blocker.end({ timeout: 5 }), computer.end({ timeout: 5 }), huddler.end({ timeout: 5 })]);
        await restore();
      }
    }, 30_000);

    it('an uncommitted huddle insert that began first makes the computation wait, then refuse', async () => {
      const before = frozen(await rows());
      const fall = await westRow('fall_safety');
      await changeInputs();
      const huddler = conn('e4-huddler');
      const computer = conn();
      let release: () => void = () => {};
      const gate = new Promise<void>((r) => (release = r));
      let markHeld: () => void = () => {};
      const held = new Promise<void>((r) => (markHeld = r));
      let huddleId = '';
      const inserting = huddler.begin(async (tx) => {
        huddleId = (await addHuddle(tx as unknown as Sql, fall.id))[0]!.id;
        markHeld();
        await gate;
      });
      inserting.catch(() => {});
      try {
        await held;
        const computing = compute(computer).then(
          () => null,
          (e: unknown) => e,
        );
        await notGranted(1); // waiting for the row the uncommitted huddle points at
        release();
        await inserting;
        expect(await computing).toBeInstanceOf(WarningSnapshotConflict);
        expect(frozen(await rows())).toEqual(before);
      } finally {
        release();
        await inserting.catch(() => {});
        if (huddleId) await sql`delete from preceptor_weekly_digests where id = ${huddleId}`;
        await Promise.all([huddler.end({ timeout: 5 }), computer.end({ timeout: 5 })]);
        await restore();
      }
    }, 30_000);
  });
});
