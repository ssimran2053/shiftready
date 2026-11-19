// No ticket (UI only, ported from the Nov 13 frontend preview). Shown for any unknown address, to either role.
import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="page-shell narrow-shell">
      <section className="surface detail-section">
        <p className="eyebrow">Page not available</p>
        <h1>We couldn&apos;t find that page.</h1>
        <p className="muted-text">The link may be unavailable or outside your workspace.</p>
        <p className="page-actions">
          <Link href="/login" className="button button--primary">
            Back to sign-in
          </Link>
        </p>
      </section>
    </main>
  );
}
