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
  if (!token) return { ok: false, error: 'Missing auth token', status: 401 };
  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    return { ok: true, uid: decoded.uid };
  } catch {
    return { ok: false, error: 'Invalid or expired auth token', status: 401 };
  }
}
