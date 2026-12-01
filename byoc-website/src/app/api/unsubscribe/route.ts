import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

const UUID = /^[0-9a-f-]{36}$/i;

async function unsubscribe(token: string | null) {
  const d = db();
  if (!d || !token || !UUID.test(token)) return false;
  const { error } = await d.from('contacts').update({ status: 'unsubscribed', updated_at: new Date().toISOString() }).eq('unsubscribe_token', token).eq('status', 'subscribed');
  return !error;
}

/**
 * POST: one-click unsubscribe (used by Gmail/Apple Mail's built-in button and by
 * the confirm button on /unsubscribe). Token comes from the query or form.
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  let token = url.searchParams.get('t');
  if (!token && (req.headers.get('content-type') || '').includes('form')) {
    const f = await req.formData().catch(() => null);
    token = (f?.get('t') as string) || null;
  }
  await unsubscribe(token);
  if (url.searchParams.get('redirect') === '1' || !url.searchParams.get('t')) {
    return NextResponse.redirect(new URL(`/unsubscribe?done=1`, url.origin), 303);
  }
  return new NextResponse('Unsubscribed', { status: 200 });
}

/** GET never unsubscribes (link scanners would trigger it); it shows the confirm page. */
export function GET(req: Request) {
  const url = new URL(req.url);
  return NextResponse.redirect(new URL(`/unsubscribe?t=${encodeURIComponent(url.searchParams.get('t') ?? '')}`, url.origin), 303);
}
