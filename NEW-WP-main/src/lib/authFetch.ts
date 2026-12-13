import { auth } from '@/lib/firebase';

/**
 * fetch() that attaches the signed-in user's Firebase ID token.
 *
 * A Firebase ID token expires after ~1 hour. If we send a stale token the
 * server replies 401 ("Invalid or expired auth token") and the request fails
 * — which is why users were seeing message-send failures after the app had
 * been open for a while. To avoid that we:
 *   1. wait for auth state to be restored (important right after a reload),
 *   2. retry once with a force-refreshed token if the first call 401s.
 */
async function getToken(force: boolean): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken(force);
  } catch {
    return null;
  }
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  // Make sure persisted auth has finished loading before reading currentUser.
  try {
    await auth.authStateReady();
  } catch {
    // Older SDKs / unsupported browsers — just continue.
  }

  const doFetch = (token: string | null) => {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(input, { ...init, headers });
  };

  let token = await getToken(false);
  let res = await doFetch(token);

  // Token may have expired (or been revoked) since it was cached — force a
  // refresh and try exactly once more.
  if (res.status === 401) {
    token = await getToken(true);
    if (token) res = await doFetch(token);
  }

  return res;
}
