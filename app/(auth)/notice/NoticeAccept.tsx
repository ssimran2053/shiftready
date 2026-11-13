'use client';
// Ticket L1.2 (F008). Sends only the role; the server takes the profile from that role's cookie.
import { useState } from 'react';

export function NoticeAccept({ as, next }: { as: 'learner' | 'educator'; next: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/notice/accept', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ as }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        setError(body?.error?.message ?? 'Something went wrong. Try again later.');
        setBusy(false);
        return;
      }
      window.location.assign(next);
    } catch {
      setError('Something went wrong. Try again later.');
      setBusy(false);
    }
  }

  return (
    <div className="notice-actions">
      {error ? <p className="message message--error status-with-icon" role="alert">{error}</p> : null}
      <button className="button button--primary" type="button" onClick={accept} disabled={busy}>
        I understand, continue
      </button>
    </div>
  );
}
