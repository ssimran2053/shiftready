// Ticket E6 (REQ-FUNC-098, 132). Huddles an educator of the learner's unit approved and published.
// It takes only LearnerHuddle fields: the script, the questions without their answers, and citation
// metadata. A draft, a guest educator's private huddle and one waiting for re-review never reach here.
import { citationLine, HUDDLE_CONTENT_LABEL, QUESTION_STEP_LABEL, type LearnerHuddle, type LearnerHuddleContent } from '@/lib/huddle-shared';

export const UNIT_HUDDLES_HEADING = 'Unit huddle';
export const UNIT_HUDDLES_INTRO = 'Approved by your unit educator. The questions are for discussion at the huddle; they are not scored.';

/** One huddle as a learner reads it. Also used for the educator's private preview (HuddleEditor). */
export function LearnerHuddleCard({ huddle: h }: { huddle: LearnerHuddleContent }) {
  return (
    <>
      <p className="huddle-script">{h.script}</p>
      <ol className="huddle-questions">
        {h.questions.map((q) => (
          <li key={q.step}>
            <p className="eyebrow">{QUESTION_STEP_LABEL[q.step]}</p>
            <p>{q.stem}</p>
            <ul>
              {q.options.map((o, i) => (
                <li key={i}>{o}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <p className="muted-text">Cites: {h.citations.map((c) => citationLine(c)).join('; ')}.</p>
    </>
  );
}

export function UnitHuddles({ huddles }: { huddles: readonly LearnerHuddle[] }) {
  if (huddles.length === 0) return null;
  return (
    <section className="surface detail-section" aria-labelledby="unit-huddles-title">
      <h2 id="unit-huddles-title">{UNIT_HUDDLES_HEADING}</h2>
      <p>{UNIT_HUDDLES_INTRO}</p>
      <p className="group-label status-with-icon huddle-label" role="note">
        {HUDDLE_CONTENT_LABEL}
      </p>
      <ul className="huddle-list">
        {huddles.map((h) => (
          <li key={h.huddleId} className="huddle-readonly">
            <LearnerHuddleCard huddle={h} />
          </li>
        ))}
      </ul>
    </section>
  );
}
