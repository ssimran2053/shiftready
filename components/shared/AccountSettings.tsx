'use client';
// Ticket "L1.2 follow-up — Demo accounts" (REQ-FUNC-001, partial). Settings: username, password, sign out.
// A demo account can change its username and password, each with the current password. A guest has neither,
// and sees sign-out only. The server decides who the session is; `username` here is display text.
import { useState } from 'react';
import {
  PASSWORD_HELP,
  PASSWORD_MAX,
  PASSWORD_MESSAGE,
  USERNAME_HELP,
  USERNAME_MAX,
  USERNAME_MESSAGE,
  passwordProblems,
  usernameProblems,
} from '@/lib/account-rules';

type Role = 'learner' | 'educator';
type Note = { ok: boolean; text: string } | null;
const FALLBACK = 'Something went wrong. Try again later.';
export const GUEST_SETTINGS_NOTE = 'You are using a temporary guest profile. A guest has no username or password to change.';
export const GUEST_SIGN_OUT_NOTE =
  'Signing out clears this browser. A guest profile cannot be opened again afterwards, and its saved work becomes unreachable from this browser.';
export const ACCOUNT_SIGN_OUT_NOTE = 'Signing out ends this session. Your work stays with your demo account.';

async function post(path: string, body: unknown): Promise<{ ok: boolean; body: Record<string, unknown> | null; message: string }> {
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => null)) as (Record<string, unknown> & { error?: { message?: string } }) | null;
    return { ok: res.ok, body: json, message: json?.error?.message ?? FALLBACK };
  } catch {
    return { ok: false, body: null, message: FALLBACK };
  }
}

function Status({ note }: { note: Note }) {
  if (!note) return null;
  return note.ok ? <p className="message message--ok" role="status">{note.text}</p> : <p className="message message--error status-with-icon" role="alert">{note.text}</p>;
}

export function AccountSettings({ as, username }: { as: Role; username: string | null }) {
  const [name, setName] = useState(username);
  const [newName, setNewName] = useState('');
  const [namePw, setNamePw] = useState('');
  const [nameNote, setNameNote] = useState<Note>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [pwNote, setPwNote] = useState<Note>(null);
  const [busy, setBusy] = useState(false);

  async function rename(e: React.FormEvent) {
    e.preventDefault();
    setNameNote(null);
    const u = usernameProblems(newName);
    if (u.length > 0) return setNameNote({ ok: false, text: USERNAME_MESSAGE[u[0]!] });
    setBusy(true);
    const r = await post('/api/account/username', { as, currentPassword: namePw, username: newName });
    setBusy(false);
    if (!r.ok) return setNameNote({ ok: false, text: r.message });
    setName(newName);
    setNewName('');
    setNamePw('');
    setNameNote({ ok: true, text: 'Username changed.' });
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwNote(null);
    if (next !== again) return setPwNote({ ok: false, text: 'The two new passwords do not match.' });
    const p = passwordProblems(next, name ?? '');
    if (p.length > 0) return setPwNote({ ok: false, text: PASSWORD_MESSAGE[p[0]!] });
    setBusy(true);
    const r = await post('/api/account/password', { as, currentPassword: current, newPassword: next });
    setBusy(false);
    if (!r.ok) return setPwNote({ ok: false, text: r.message });
    setCurrent('');
    setNext('');
    setAgain('');
    setPwNote({ ok: true, text: 'Password changed. Other sessions of this account were signed out.' });
  }

  async function signOut() {
    setBusy(true);
    await post('/api/account/signout', {});
    window.location.assign('/login');
  }

  return (
    <div className="settings-stack">
      {name === null ? (
        <section className="surface settings-card" aria-labelledby="settings-guest">
          <h2 id="settings-guest">Guest profile</h2>
          <p>{GUEST_SETTINGS_NOTE}</p>
        </section>
      ) : (
        <>
          <section className="surface settings-card" aria-labelledby="settings-username">
            <h2 id="settings-username">Username</h2>
            <p>
              Signed in as <strong>{name}</strong> (demo account).
            </p>
            <form onSubmit={rename} noValidate>
              <Status note={nameNote} />
              <div className="field">
                <label htmlFor="settings-new-username">New username</label>
                <input id="settings-new-username" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={USERNAME_MAX} value={newName} onChange={(e) => setNewName(e.target.value)} aria-describedby="settings-new-username-help" required />
                <p className="field__help" id="settings-new-username-help">{USERNAME_HELP}</p>
              </div>
              <div className="field">
                <label htmlFor="settings-username-password">Current password</label>
                <input id="settings-username-password" type="password" autoComplete="current-password" maxLength={PASSWORD_MAX} value={namePw} onChange={(e) => setNamePw(e.target.value)} required />
              </div>
              <button className="button button--secondary" type="submit" disabled={busy}>Change username</button>
            </form>
          </section>
          <section className="surface settings-card" aria-labelledby="settings-password">
            <h2 id="settings-password">Password</h2>
            <form onSubmit={changePassword} noValidate>
              <Status note={pwNote} />
              <div className="field">
                <label htmlFor="settings-current-password">Current password</label>
                <input id="settings-current-password" type="password" autoComplete="current-password" maxLength={PASSWORD_MAX} value={current} onChange={(e) => setCurrent(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="settings-next-password">New password</label>
                <input id="settings-next-password" type="password" autoComplete="new-password" maxLength={PASSWORD_MAX} value={next} onChange={(e) => setNext(e.target.value)} aria-describedby="settings-next-password-help" required />
                <p className="field__help" id="settings-next-password-help">{PASSWORD_HELP}</p>
              </div>
              <div className="field">
                <label htmlFor="settings-again-password">New password again</label>
                <input id="settings-again-password" type="password" autoComplete="new-password" maxLength={PASSWORD_MAX} value={again} onChange={(e) => setAgain(e.target.value)} required />
              </div>
              <p className="field__help">There is no email recovery for a forgotten password.</p>
              <button className="button button--secondary" type="submit" disabled={busy}>Change password</button>
            </form>
          </section>
        </>
      )}
      <section className="surface settings-card" aria-labelledby="settings-signout">
        <h2 id="settings-signout">Sign out</h2>
        <p>{name === null ? GUEST_SIGN_OUT_NOTE : ACCOUNT_SIGN_OUT_NOTE}</p>
        <button className="button button--primary" type="button" onClick={signOut} disabled={busy}>Sign out</button>
      </section>
    </div>
  );
}
