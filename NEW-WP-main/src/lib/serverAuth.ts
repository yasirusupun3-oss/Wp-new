import { getAdminAuth } from '@/lib/firebase-admin';

/**
 * Verifies the Firebase ID token sent as `Authorization: Bearer <token>` and
 * returns the real uid of the caller. API routes that move coins must use this
 * instead of trusting a `userId` sent in the request body (anyone could
 * otherwise spend or grant coins for any account).
 */
export async function verifyUser(
  request: Request,
): Promise<{ ok: true; uid: string } | { ok: false; error: string; status: number }> {
  const header = request.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    console.error('[verifyUser] No Authorization header sent by client');
    return { ok: false, error: 'Missing auth token', status: 401 };
  }
  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    return { ok: true, uid: decoded.uid };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // getAdminAuth() throws synchronously (inside this try) if the server is
    // missing FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY.
    // Log the real reason every time — the logs panel showed nothing before
    // because only the config-missing case was logged.
    console.error('[verifyUser] Token verification failed:', msg);
    if (msg.includes('Firebase Admin is not configured')) {
      return { ok: false, error: 'SERVER_MISCONFIGURED: Firebase Admin env vars are missing', status: 500 };
    }
    return { ok: false, error: `Invalid or expired auth token: ${msg}`, status: 401 };
  }
}
