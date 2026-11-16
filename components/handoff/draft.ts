// Ticket A5 (REQ-FUNC-019). Unsent hand-off text kept in this tab's sessionStorage (Sim, Nov 15).
// Pure: every function takes the storage object, so it is tested without a browser.
//
// Two kinds of entry, both keyed by the learner's profile id so one learner never reads another's:
//   draft     sr:draft:v1:<profileId>:<scenarioId>:<attemptId>   text of an open attempt
//   recovery  sr:recover:v1:<profileId>:<scenarioId>             text left over when its attempt turned
//                                                                out to be locked or gone
// Nothing here is sent anywhere. The text reaches the server only when the learner submits.
// No promise is made about when the browser deletes it: a restored browser session can bring it back.
// Every function returns false (or an unavailable result) when storage is missing or throws.

export type StorageLike = {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type DraftIds = { profileId: string; scenarioId: string };

const DRAFT = 'sr:draft:v1:';
const RECOVERY = 'sr:recover:v1:';

export const draftKey = (ids: DraftIds, attemptId: string): string => `${DRAFT}${ids.profileId}:${ids.scenarioId}:${attemptId}`;
export const recoveryKey = (ids: DraftIds): string => `${RECOVERY}${ids.profileId}:${ids.scenarioId}`;

/** The tab's sessionStorage, or null where the browser refuses access. */
export function browserStorage(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export type OpenedDrafts = { available: boolean; draft: string | null; recovery: string | null };

/**
 * Called once when the panel mounts, with the open attempt the server confirmed for this learner
 * (or null). Returns the draft of exactly that attempt and this learner's recovery text.
 * Deletes what must not come back: any draft of another learner, any recovery text of another
 * learner, and any draft on this scenario whose attempt is not the confirmed open one (it was
 * submitted, or is no longer accessible).
 */
export function openDrafts(storage: StorageLike | null, ids: DraftIds, openAttemptId: string | null): OpenedDrafts {
  if (!storage) return { available: false, draft: null, recovery: null };
  try {
    const stale: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k === null) continue;
      if (k.startsWith(DRAFT)) {
        const [profileId, scenarioId, attemptId] = k.slice(DRAFT.length).split(':');
        if (profileId !== ids.profileId) stale.push(k);
        else if (scenarioId === ids.scenarioId && attemptId !== openAttemptId) stale.push(k);
      } else if (k.startsWith(RECOVERY)) {
        const [profileId] = k.slice(RECOVERY.length).split(':');
        if (profileId !== ids.profileId) stale.push(k);
      }
    }
    for (const k of stale) storage.removeItem(k);
    return {
      available: true,
      draft: openAttemptId ? storage.getItem(draftKey(ids, openAttemptId)) : null,
      recovery: storage.getItem(recoveryKey(ids)),
    };
  } catch {
    return { available: false, draft: null, recovery: null };
  }
}

function attempt(storage: StorageLike | null, action: (s: StorageLike) => void): boolean {
  if (!storage) return false;
  try {
    action(storage);
    return true;
  } catch {
    return false;
  }
}

export const saveDraft = (storage: StorageLike | null, ids: DraftIds, attemptId: string, text: string): boolean =>
  attempt(storage, (s) => (text === '' ? s.removeItem(draftKey(ids, attemptId)) : s.setItem(draftKey(ids, attemptId), text)));

export const clearDraft = (storage: StorageLike | null, ids: DraftIds, attemptId: string): boolean =>
  attempt(storage, (s) => s.removeItem(draftKey(ids, attemptId)));

export const saveRecovery = (storage: StorageLike | null, ids: DraftIds, text: string): boolean =>
  attempt(storage, (s) => s.setItem(recoveryKey(ids), text));

export const clearRecovery = (storage: StorageLike | null, ids: DraftIds): boolean =>
  attempt(storage, (s) => s.removeItem(recoveryKey(ids)));
