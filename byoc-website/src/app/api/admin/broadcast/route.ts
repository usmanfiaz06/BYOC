import { NextResponse, after } from 'next/server';
import { isAdmin } from '@/lib/admin';
import { db, isEmail, normEmail } from '@/lib/db';
import { continueDrain, enqueue } from '@/lib/email/queue';
import { emailConfigured, sendEmail } from '@/lib/email/send';
import { render } from '@/lib/email/templates';

/**
 * Compose → test or send. Audiences: everyone, members, waitlist. Optional city filter.
 * "test" sends one copy to the given address straight away (nothing is queued).
 */
export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  const back = (m: string) => NextResponse.redirect(new URL(`/admin/broadcast?msg=${encodeURIComponent(m)}`, origin), 303);
  if (!(await isAdmin())) return NextResponse.redirect(new URL('/admin', origin), 303);
  const d = db();
  if (!d) return back('Database not configured.');

  const f = await req.formData();
  const g = (k: string) => String(f.get(k) || '').trim();
  const data = { subject: g('subject'), preheader: g('preheader'), headline: g('headline'), body: g('body'), ctaLabel: g('ctaLabel'), ctaHref: g('ctaHref') };
  if (!data.subject || !data.body) return back('Add a subject and a message.');
  if (data.ctaHref && !/^https:\/\//.test(data.ctaHref)) return back('Button link must start with https://');

  if (g('mode') === 'test') {
    const to = g('testEmail');
    if (!isEmail(to)) return back('Enter an email for the test.');
    if (!emailConfigured()) return back('Sending is not switched on yet (Amazon SES keys missing). The preview below is what people will see.');
    const fake = { email: normEmail(to), name: 'First name', city: g('city') || null, unsubscribe_token: '00000000-0000-0000-0000-000000000000' };
    try {
      await sendEmail(fake, render('broadcast', fake, data));
      return back(`Test sent to ${to}.`);
    } catch (e) {
      return back(`Test failed: ${e instanceof Error ? e.message : e}`);
    }
  }

  if (g('confirm') !== 'SEND') return back('Type SEND to confirm.');
  // Optional schedule: the composer sends an ISO time converted from your local clock.
  const sendAt = g('sendAt') ? new Date(g('sendAt')) : null;
  if (sendAt && (isNaN(sendAt.getTime()) || sendAt.getTime() < Date.now() - 60_000)) return back('Pick a send time in the future.');
  const delayMs = sendAt ? Math.max(0, sendAt.getTime() - Date.now()) : 0;
  let q = d.from('contacts').select('id').eq('status', 'subscribed');
  const audience = g('audience');
  if (audience === 'members') q = q.eq('member', true);
  if (audience === 'waitlist') q = q.eq('on_waitlist', true);
  if (g('city')) q = q.ilike('city', g('city'));
  const ids: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data: page, error } = await q.range(from, from + 999);
    if (error) return back(`Could not load recipients: ${error.message}`);
    ids.push(...(page ?? []).map((r) => r.id));
    if (!page || page.length < 1000) break;
  }
  if (!ids.length) return back('No one matches that audience.');

  const { data: bc, error } = await d
    .from('broadcasts')
    .insert({ subject: data.subject, body: data.body, segment: { audience, city: g('city') || null, send_at: sendAt?.toISOString() ?? null }, recipients: ids.length })
    .select('id')
    .single();
  if (error) return back(`Could not save: ${error.message}`);
  await enqueue(ids.map((contactId) => ({ contactId, template: 'broadcast' as const, data, broadcastId: bc.id, delayMs, dedupeKey: `broadcast:${bc.id}:${contactId}` })));
  if (!sendAt) after(() => continueDrain(new URL(req.url).origin));
  return back(
    sendAt
      ? `Scheduled for ${ids.length} people at ${sendAt.toUTCString().replace(' GMT', ' UTC')}.`
      : `Sending to ${ids.length} people now. Progress shows below.`,
  );
}
