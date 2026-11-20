'use client';

// L1.2 follow-up. A refused guest sign-in lands on /login?error=…, and the page draws its message from that
// address. Without this, a refresh repeats the message although nothing was tried again. Once the page has
// loaded, the address becomes plain /login; the message stays on screen until the next load.
import { useEffect } from 'react';

export function ClearLoginError() {
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('error')) window.history.replaceState(null, '', window.location.pathname);
  }, []);
  return null;
}
