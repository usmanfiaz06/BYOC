import { NextResponse, after } from 'next/server';
import { isAdmin } from '@/lib/admin';
import { db } from '@/lib/db';
import { continueDrain } from '@/lib/email/queue';
import { askBoth } from '@/lib/intros';

/** Find new matches, ask both sides of one, or dismiss one. */
export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  const back = (m: string) => NextResponse.redirect(new URL(`/admin/matches?msg=${encodeURIComponent(m)}`, origin), 303);
  if (!(await isAdmin())) return NextResponse.redirect(new URL('/admin', origin), 303);
  const d = db();
  if (!d) return back('No database.');
  const f = await req.formData();
  const action = String(f.get('action') || '');
  const id = String(f.get('id') || '');

  if (action === 'suggest') {
    const { data, error } = await d.rpc('suggest_matches', { per_person: 3, min_score: 0.05 });
    return back(error ? `Couldn’t match: ${error.message}` : `${data ?? 0} new ${data === 1 ? 'match' : 'matches'} found.`);
  }
  if (action === 'dismiss' && id) {
    await d.from('introductions').update({ status: 'dismissed' }).eq('id', id).eq('status', 'suggested');
    return back('Dismissed.');
  }
  if (action === 'ask' && id) {
    const m = await askBoth(id);
    after(() => continueDrain(origin));
    return back(m);
  }
  return back('Nothing changed.');
}
