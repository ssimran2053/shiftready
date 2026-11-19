'use client';
// Ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial). Sign in to, or create, a demo account.
// Imports only the client-safe rules. The server applies the same rules again and decides everything.
// Nothing typed here is stored in the browser.
import { useState } from 'react';
import {
  ACCOUNT_TERMS,
  PASSWORD_HELP,
  PASSWORD_MAX,
  PASSWORD_MESSAGE,
  PILOT_NOTE,
  ROLE_PICKER_NOTE,
  SWITCH_WARNING,
  USERNAME_HELP,
  USERNAME_MAX,
  USERNAME_MESSAGE,
  passwordProblems,
  passwordTypes,
  usernameProblems,
} from '@/lib/account-rules';

type Mode = 'signin' | 'create';
const FALLBACK = 'Something went wrong. Try again later.';

export function AccountForm() {
  const [mode, setMode] = useState<Mode>('signin');
  const [role, setRole] = useState<'learner' | 'educator'>('learner');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const creating = mode === 'create';
  const types = passwordTypes(password).length;

  function pick(next: Mode) {
    setMode(next);
    setError(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (creating) {
      const u = usernameProblems(username);
      if (u.length > 0) return setError(USERNAME_MESSAGE[u[0]!]);
      const p = passwordProblems(password, username);
      if (p.length > 0) return setError(PASSWORD_MESSAGE[p[0]!]);
    }
    setBusy(true);
    try {
      const res = await fetch(creating ? '/api/account/signup' : '/api/account/signin', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(creating ? { role, username, password } : { username, password }),
      });
      const body = (await res.json().catch(() => null)) as { next?: string; error?: { message?: string } } | null;
      if (!res.ok || !body?.next) {
        setError(body?.error?.message ?? FALLBACK);
        setBusy(false);
        return;
      }
      window.location.assign(body.next);
    } catch {
      setError(FALLBACK);
      setBusy(false);
    }
  }

  return (
    <section className="account-form" aria-labelledby="account-title">
      <h3 id="account-title">Demo account</h3>
      <div className="segmented" role="group" aria-label="Demo account">
        <button type="button" className="segmented__item" aria-pressed={!creating} onClick={() => pick('signin')}>
          Sign in
        </button>
        <button type="button" className="segmented__item" aria-pressed={creating} onClick={() => pick('create')}>
          Create account
        </button>
      </div>
      <form onSubmit={submit} noValidate>
        {error ? <p className="message message--error status-with-icon" role="alert">{error}</p> : null}
        {creating ? (
          <fieldset className="field">
            <legend>Workspace</legend>
            <label className="choice">
              <input type="radio" name="role" checked={role === 'learner'} onChange={() => setRole('learner')} /> Learner
            </label>
            <label className="choice">
              <input type="radio" name="role" checked={role === 'educator'} onChange={() => setRole('educator')} /> Educator
            </label>
            <p className="field__help">{ROLE_PICKER_NOTE}</p>
          </fieldset>
        ) : null}
        <div className="field">
          <label htmlFor="account-username">Username</label>
          <input
            id="account-username"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={creating ? USERNAME_MAX : 64}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            aria-describedby={creating ? 'account-username-help' : undefined}
            required
          />
          {creating ? <p className="field__help" id="account-username-help">{USERNAME_HELP}. A made-up email works.</p> : null}
        </div>
        <div className="field">
          <label htmlFor="account-password">Password</label>
          <input
            id="account-password"
            name="password"
            type="password"
            autoComplete={creating ? 'new-password' : 'current-password'}
            maxLength={PASSWORD_MAX}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby={creating ? 'account-password-help' : undefined}
            required
          />
          {creating ? (
            <p className="field__help" id="account-password-help">
              {PASSWORD_HELP}
              {password ? ` This one has ${types} of 4.` : ''}
            </p>
          ) : null}
        </div>
        {creating ? (
          <ul className="fineprint-list">
            {ACCOUNT_TERMS.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        ) : null}
        <p className="fineprint">{SWITCH_WARNING}</p>
        <button className="button button--secondary button--full" type="submit" disabled={busy}>
          {creating ? 'Create demo account' : 'Sign in'}
        </button>
      </form>
      <p className="fineprint">{PILOT_NOTE}</p>
    </section>
  );
}
