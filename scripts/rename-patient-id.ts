/**
 * Renames a patient's external identifier in place (KNOWN_ISSUES C21; Sim, Nov 15, 2026).
 *
 * Why: "synthea-bed12" reads as if the Bed 12 data came from Synthea. It is a hand-built synthetic
 * bundle. The identifier becomes "synthetic-bed12" without deleting or recreating anything.
 *
 * What it changes, in ONE transaction, for the one patient whose patients.synthea_id equals --from:
 *   patients.synthea_id            the identifier itself
 *   patients.fhir_bundle_json      the Patient id and every "Patient/<id>" reference
 *   patients.chart_json            the stored overlay copy
 *   chart_lines.fhir_resource_ref  lines of that patient that name it
 * What it never touches: patients.id (the internal uuid), chart line ids, scenarios, the scoring key,
 * attempts, feedback. Those point at the uuid, so they keep working. It deletes nothing.
 *
 * Outcomes:
 *   only --from exists  -> renamed
 *   only --to exists    -> already_renamed (no write), unless that row still holds the old id: error
 *   neither exists      -> nothing_to_rename (a fresh database; the seed will create --to)
 *   both exist          -> error, nothing changed. Decide by hand which row is real.
 *
 * Default is a dry run: everything is done and measured inside the transaction, then rolled back.
 * Pass --apply to keep it.
 *
 *   pnpm tsx scripts/rename-patient-id.ts --from synthea-bed12 --to synthetic-bed12            (dry run, local)
 *   pnpm tsx scripts/rename-patient-id.ts --from synthea-bed12 --to synthetic-bed12 --apply
 *
 * Order matters: rename first, then `pnpm seed` with content that already uses the new id. Seeding
 * new-id content onto a database that still has the old id would create a second patient.
 * A hosted database is a separately reviewed step: run the dry run with --env-file=.env.hosted, read
 * the report, and only then --apply.
 */
import { pathToFileURL } from 'node:url';
import postgres from 'postgres';
import { loadLocalEnv } from './migrate';

type Sql = ReturnType<typeof postgres>;

export class PatientRenameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PatientRenameError';
  }
}

export type RenameReport = {
  status: 'renamed' | 'already_renamed' | 'nothing_to_rename';
  applied: boolean;
  from: string;
  to: string;
  /** The internal uuid. Unchanged by a rename. Null when no patient was found. */
  patientId: string | null;
  replaced: { bundleOccurrences: number; chartJsonOccurrences: number; chartLineRefs: number };
  /** Rows that point at the patient and were deliberately left alone. */
  untouched: { chartLines: number; scenarios: number };
  /** Any other table.column still holding --from after the rename. Expected to be empty. */
  otherReferences: string[];
};

const ID = /^[a-z0-9][a-z0-9-]{2,63}$/;
const ID_CHAR = '[A-Za-z0-9_-]';

class DryRunRollback extends Error {}

function check(from: string, to: string): void {
  if (!ID.test(from) || !ID.test(to)) {
    throw new PatientRenameError('Both identifiers must be 3 to 64 characters of a-z, 0-9 and "-", starting with a letter or digit.');
  }
  if (from === to) throw new PatientRenameError('--from and --to are the same identifier.');
  if (to.includes(from) || from.includes(to)) {
    throw new PatientRenameError('One identifier contains the other, so a text replacement would not be exact. Nothing was changed.');
  }
}

/** Every text-like column of the current schema that still holds `needle`, as "table.column (n)". */
async function columnsHolding(tx: Sql, needle: string): Promise<string[]> {
  const cols = await tx<{ table_name: string; column_name: string }[]>`
    select c.table_name, c.column_name
      from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
     where c.table_schema = current_schema() and t.table_type = 'BASE TABLE'
       and c.data_type in ('text', 'character varying', 'jsonb', 'json', 'ARRAY')
     order by c.table_name, c.ordinal_position`;
  const found: string[] = [];
  for (const c of cols) {
    const [r] = await tx.unsafe<{ n: number }[]>(
      `select count(*)::int as n from "${c.table_name}" where "${c.column_name}"::text like $1`,
      [`%${needle}%`],
    );
    if (r!.n > 0) found.push(`${c.table_name}.${c.column_name} (${r!.n})`);
  }
  return found;
}

const EMPTY = { bundleOccurrences: 0, chartJsonOccurrences: 0, chartLineRefs: 0 };

export async function renamePatientId(sql: Sql, from: string, to: string, opts: { apply: boolean }): Promise<RenameReport> {
  check(from, to);
  let report: RenameReport | undefined;
  try {
    await sql.begin(async (tx0) => {
      const tx = tx0 as unknown as Sql;
      const rows = await tx<{ id: string; synthea_id: string }[]>`
        select id, synthea_id from patients where synthea_id in (${from}, ${to}) order by synthea_id for update`;
      const oldRow = rows.find((r) => r.synthea_id === from);
      const newRow = rows.find((r) => r.synthea_id === to);
      const base = { applied: false, from, to, replaced: EMPTY, untouched: { chartLines: 0, scenarios: 0 }, otherReferences: [] as string[] };

      if (oldRow && newRow) {
        throw new PatientRenameError(
          `Both "${from}" (patient ${oldRow.id}) and "${to}" (patient ${newRow.id}) exist. Nothing was changed. ` +
            'This script will not merge or delete either one: decide by hand which row is real.',
        );
      }
      if (!oldRow && !newRow) {
        report = { ...base, status: 'nothing_to_rename', patientId: null };
        return;
      }
      if (!oldRow) {
        const leftovers = await columnsHolding(tx, from);
        if (leftovers.length > 0) {
          throw new PatientRenameError(
            `"${to}" exists and "${from}" does not, but "${from}" is still stored in: ${leftovers.join(', ')}. Nothing was changed.`,
          );
        }
        report = { ...base, status: 'already_renamed', patientId: newRow!.id };
        return;
      }

      const id = oldRow.id;
      // Refuse if the old id is part of a longer identifier anywhere it would be replaced.
      const [ambiguous] = await tx<{ n: number }[]>`
        select (
          (select count(*) from patients where id = ${id}
             and (fhir_bundle_json::text || ' ' || chart_json::text) ~ ${`(${ID_CHAR}${from})|(${from}${ID_CHAR})`}) +
          (select count(*) from chart_lines where patient_id = ${id} and fhir_resource_ref ~ ${`(${ID_CHAR}${from})|(${from}${ID_CHAR})`})
        )::int as n`;
      if (ambiguous!.n > 0) {
        throw new PatientRenameError(`"${from}" appears inside a longer identifier in this patient's stored data. Nothing was changed.`);
      }

      const [counts] = await tx<{ bundle: number; chart: number; lines: number; all_lines: number; scenarios: number }[]>`
        select
          ((length(p.fhir_bundle_json::text) - length(replace(p.fhir_bundle_json::text, ${from}, ''))) / ${from.length})::int as bundle,
          ((length(p.chart_json::text) - length(replace(p.chart_json::text, ${from}, ''))) / ${from.length})::int as chart,
          (select count(*)::int from chart_lines l where l.patient_id = p.id and l.fhir_resource_ref like ${`%${from}%`}) as lines,
          (select count(*)::int from chart_lines l where l.patient_id = p.id) as all_lines,
          (select count(*)::int from scenarios s where s.patient_id = p.id) as scenarios
        from patients p where p.id = ${id}`;

      await tx`
        update patients
           set synthea_id = ${to},
               fhir_bundle_json = replace(fhir_bundle_json::text, ${from}, ${to})::jsonb,
               chart_json = replace(chart_json::text, ${from}, ${to})::jsonb
         where id = ${id}`;
      await tx`
        update chart_lines set fhir_resource_ref = replace(fhir_resource_ref, ${from}, ${to})
         where patient_id = ${id} and fhir_resource_ref like ${`%${from}%`}`;

      report = {
        status: 'renamed',
        applied: opts.apply,
        from,
        to,
        patientId: id,
        replaced: { bundleOccurrences: counts!.bundle, chartJsonOccurrences: counts!.chart, chartLineRefs: counts!.lines },
        untouched: { chartLines: counts!.all_lines, scenarios: counts!.scenarios },
        otherReferences: await columnsHolding(tx, from),
      };
      if (!opts.apply) throw new DryRunRollback();
    });
  } catch (e) {
    if (!(e instanceof DryRunRollback)) throw e;
  }
  return report!;
}

/** Host, port and database of the target, never the credentials. */
export function describeTarget(url: string): string {
  const u = new URL(url);
  return `${u.hostname}:${u.port || '5432'}${u.pathname}`;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const value = (flag: string) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const from = value('--from');
  const to = value('--to');
  const apply = args.includes('--apply');
  if (!from || !to) {
    console.error('Usage: pnpm tsx scripts/rename-patient-id.ts --from <old-id> --to <new-id> [--apply]');
    process.exit(2);
  }
  loadLocalEnv();
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set.');
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    console.log(`Target database: ${describeTarget(url)}`);
    const r = await renamePatientId(sql, from, to, { apply });
    if (r.status !== 'renamed') {
      // Nothing was written, with or without --apply.
      console.log(`NO CHANGE: ${r.status}`);
      console.log(`  patient (internal id): ${r.patientId ?? 'none'}`);
      return;
    }
    console.log(`${r.applied ? 'APPLIED' : 'DRY RUN (rolled back; pass --apply to keep it)'}: ${r.status}`);
    console.log(`  patient (internal id, unchanged): ${r.patientId ?? 'none'}`);
    console.log(`  replaced: ${r.replaced.bundleOccurrences} in the FHIR bundle, ${r.replaced.chartJsonOccurrences} in chart_json, ${r.replaced.chartLineRefs} chart line reference(s)`);
    console.log(`  left alone: ${r.untouched.chartLines} chart lines, ${r.untouched.scenarios} scenario(s), and everything that points at them`);
    console.log(`  "${from}" still stored elsewhere: ${r.otherReferences.length ? r.otherReferences.join(', ') : 'nowhere'}`);
  } catch (e) {
    if (e instanceof PatientRenameError) {
      console.error(`Refused: ${e.message}`);
      process.exitCode = 1;
    } else {
      throw e;
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
