'use client';
// No ticket (UI only, ported from the Nov 13 frontend preview). Shown when a page fails to render.
// It shows no error detail, and says that a failed page is not an empty result.
import Link from 'next/link';

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="page-shell narrow-shell">
      <section className="surface detail-section" role="alert">
        <p className="eyebrow">Temporarily unavailable</p>
        <h1>This page couldn&apos;t load.</h1>
        <p className="muted-text">The requested information is unavailable right now. This does not mean there are no warnings.</p>
        <p className="page-actions button-row">
          <button className="button button--primary" type="button" onClick={reset}>
            Try again
          </button>
          <Link href="/login" className="button button--secondary">
            Back to sign-in
          </Link>
        </p>
      </section>
    </main>
  );
}
