import { NextResponse } from 'next/server';
import { isAdmin } from '@/lib/admin';
import { db } from '@/lib/db';

/** How many subscribed people a broadcast would reach (shown live in the composer). */
export async function GET(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ ok: false }, { status: 401 });
  const d = db();
  if (!d) return NextResponse.json({ ok: false, count: 0 });
  const u = new URL(req.url);
  let q = d.from('contacts').select('id', { count: 'exact', head: true }).eq('status', 'subscribed');
  const audience = u.searchParams.get('audience');
  if (audience === 'members') q = q.eq('member', true);
  if (audience === 'waitlist') q = q.eq('on_waitlist', true);
  const city = u.searchParams.get('city');
  if (city) q = q.ilike('city', city);
  const { count } = await q;
  return NextResponse.json({ ok: true, count: count ?? 0 });
}
