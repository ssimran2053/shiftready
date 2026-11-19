// Ticket L1.3 (N041, N042). Limits and assumptions. Copy is a draft for Sim's review; every number carries a label.
import Link from 'next/link';
import { NOT_REVIEWED_TEXT } from '@/components/shared/NotReviewedBadge';

export const metadata = { title: 'Limits and assumptions — ShiftReady' };

export default function LimitationsPage() {
  return (
    <main className="page-shell content-shell">
      <header className="page-heading page-heading--wide">
        <h1>Limits and assumptions</h1>
        <p>ShiftReady is a training prototype built for a challenge submission. Read this page before relying on anything it shows.</p>
      </header>

      <div className="section-grid">
        <section className="surface content-section">
          <h2>Not a clinical tool</h2>
          <ul>
            <li>ShiftReady is for practice only. It must not be used to make decisions about real patients.</li>
            <li>No licensed clinician has reviewed the scenarios, the scoring key, or the feedback. Content without sign-off is labeled &ldquo;{NOT_REVIEWED_TEXT}&rdquo;.</li>
            <li>Clinical accuracy is unconfirmed. Clinical content here is simulation content only.</li>
          </ul>
        </section>

        <section className="surface content-section">
          <h2>Synthetic data</h2>
          <ul>
            <li>Every patient, chart, learner record and incident report in the demo is synthetic.</li>
            <li>The Bed 12 chart comes from a hand-built synthetic record written for this prototype.</li>
            <li>The demo unit&rsquo;s practice attempts and their feedback are seeded placeholders. No learner typed them and no AI model scored them.</li>
            <li>Do not enter real patient information, real names, or details from a real workplace. The system cannot detect real information if someone types it.</li>
          </ul>
        </section>

        <section className="surface content-section">
          <h2>AI scoring</h2>
          <ul>
            <li>Hand-off scoring by an AI model can be wrong, and the same text can be scored differently on another run.</li>
            <li>Results are counts for practice. They are never a pass, a fail, or a single score.</li>
          </ul>
        </section>

        <section className="surface content-section">
          <h2>AI huddle drafts</h2>
          <ul>
            <li>A huddle draft is written by an AI model from a synthetic chart line and mock policy text. It can be wrong, and another draft can read differently.</li>
            <li>Code checks the length and that each citation is an approved mock policy excerpt. It does not check that the script or the answers follow from the excerpt.</li>
            <li>An educator must read the excerpts, edit the draft and approve it. Nothing is published without that step.</li>
            <li>A guest educator&rsquo;s huddle is private to that guest. No learner sees it. The same holds for an educator on a demo account.</li>
          </ul>
        </section>

        <section className="surface content-section content-section--wide">
          <h2>Unit Early Warning</h2>
          <ul>
            <li>The warning shown for the demo unit is computed from synthetic practice results and synthetic incident reports, evaluated at a fixed demo date.</li>
            <li>Warnings describe groups, not people. No individual results appear, and groups under 10 learners are hidden.</li>
            <li>
              Back-test on synthetic timelines, mean of 10 seeds (measured): sensitivity 33%, positive predictive value 25%, 0.07 false Alerts per 26 control
              unit-weeks. The design targets were 80% sensitivity and 60% positive predictive value. The rule was not tuned after these results.
            </li>
            <li>The rule has never been tested on real unit data. It must not be used for discipline, hiring, or any decision about an individual.</li>
          </ul>
        </section>

        <section className="surface content-section">
          <h2>Not built in this version</h2>
          <ul>
            <li>Voice escalation call, policy question answering, and additional patient scenarios are planned and not included.</li>
            <li>Sign-in is guest access or a demo account. A demo account is not verified: any username works, no email is checked, and a forgotten password cannot be recovered.</li>
            <li>Google sign-in, verified email addresses and educator accounts set up by an administrator are planned and not included.</li>
          </ul>
        </section>
      </div>

      <p className="page-actions">
        <Link href="/login">Back to sign-in</Link>
      </p>
    </main>
  );
}
