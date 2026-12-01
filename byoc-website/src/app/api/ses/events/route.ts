import { NextResponse } from 'next/server';
import { db, normEmail } from '@/lib/db';

/**
 * Amazon SES → SNS → here. Marks hard bounces and spam complaints so we never
 * email those addresses again (this protects BYOC's sending reputation).
 * Protected by a shared secret in the URL: /api/ses/events?key=$SES_WEBHOOK_SECRET
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  if (!process.env.SES_WEBHOOK_SECRET || url.searchParams.get('key') !== process.env.SES_WEBHOOK_SECRET) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const msg = await req.json().catch(() => null);
  if (!msg) return NextResponse.json({ ok: false }, { status: 400 });

  if (msg.Type === 'SubscriptionConfirmation' && typeof msg.SubscribeURL === 'string') {
    const sub = new URL(msg.SubscribeURL);
    if (sub.protocol === 'https:' && /^sns\.[a-z0-9-]+\.amazonaws\.com$/.test(sub.hostname)) await fetch(sub);
    return NextResponse.json({ ok: true, confirmed: true });
  }

  if (msg.Type === 'Notification') {
    const event = JSON.parse(msg.Message || '{}');
    const type = event.eventType || event.notificationType;
    const d = db();
    if (d && (type === 'Bounce' || type === 'Complaint')) {
      const hard = type === 'Complaint' || event.bounce?.bounceType === 'Permanent';
      if (hard) {
        const list: string[] =
          type === 'Bounce'
            ? (event.bounce?.bouncedRecipients ?? []).map((r: { emailAddress: string }) => r.emailAddress)
            : (event.complaint?.complainedRecipients ?? []).map((r: { emailAddress: string }) => r.emailAddress);
        for (const e of list) {
          await d
            .from('contacts')
            .update({ status: type === 'Bounce' ? 'bounced' : 'complained', updated_at: new Date().toISOString() })
            .eq('email', normEmail(e));
        }
      }
    }
  }
  return NextResponse.json({ ok: true });
}
