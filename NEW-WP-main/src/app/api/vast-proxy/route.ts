import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/serverAuth';

// Fetches a VAST (video ad) XML document on the server so the browser doesn't
// hit CORS errors from the ad network. Only public https URLs are allowed.
function isSafeUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return null;
    const h = u.hostname.toLowerCase();
    if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return null;
    // block raw IP literals (covers 127.x, 10.x, 192.168.x, 169.254.x, [::1] …)
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':')) return null;
    return u;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const auth = await verifyUser(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const target = isSafeUrl(request.nextUrl.searchParams.get('url') || '');
  if (!target) return NextResponse.json({ error: 'Invalid url' }, { status: 400 });

  try {
    const res = await fetch(target.toString(), {
      headers: {
        'User-Agent': request.headers.get('user-agent') || 'Mozilla/5.0',
        Accept: 'application/xml,text/xml,*/*',
      },
      signal: AbortSignal.timeout(10_000),
      redirect: 'follow',
    });
    if (!res.ok) return NextResponse.json({ error: `Ad server returned ${res.status}` }, { status: 502 });
    const text = await res.text();
    return new NextResponse(text, {
      status: 200,
      headers: { 'Content-Type': 'text/xml; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json({ error: 'Ad request failed' }, { status: 502 });
  }
}
