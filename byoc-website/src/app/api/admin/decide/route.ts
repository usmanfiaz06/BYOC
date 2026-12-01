import { NextResponse, after } from 'next/server';
import { isAdmin } from '@/lib/admin';
import { db } from '@/lib/db';
import { continueDrain, journeys } from '@/lib/email/queue';

/** Approve or decline an invite request. Approve sends the invitation; decline sends a kind "not this round" (optional). */
export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  if (!(await isAdmin())) return NextResponse.redirect(new URL('/admin', origin), 303);
  const f = await req.formData();
  const id = String(f.get('id') || '');
  const action = String(f.get('action') || '');
  const notify = f.get('notify') !== 'no';
  const d = db();
  if (!d || !id || !['approve', 'decline'].includes(action)) return NextResponse.redirect(new URL('/admin?msg=Nothing+changed.', origin), 303);

  const { data: app, error } = await d
    .from('applications')
    .update({ status: action === 'approve' ? 'approved' : 'declined', reviewed_at: new Date().toISOString() })
    .eq('id', id)
    .eq('status', 'pending')
    .select('id, contact_id')
    .maybeSingle();
  if (error || !app) return NextResponse.redirect(new URL('/admin?msg=Already+reviewed.', origin), 303);

  if (action === 'approve') {
    await d.from('contacts').update({ member: true, updated_at: new Date().toISOString() }).eq('id', app.contact_id);
    await journeys.approved(app.contact_id, app.id);
    // New member: look for people they should meet (shown on Matches; nothing is sent).
    await d.rpc('suggest_matches', { per_person: 3, min_score: 0.05 });
  } else if (notify) {
    await journeys.declined(app.contact_id, app.id);
  }
  after(() => continueDrain(new URL(req.url).origin));
  return NextResponse.redirect(new URL(`/admin?msg=${action === 'approve' ? 'Approved.+Invitation+sent.' : 'Declined.'}`, origin), 303);
}
