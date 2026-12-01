import { NextResponse } from 'next/server';
import { processOutbox } from '@/lib/email/queue';

export const maxDuration = 60;

/**
 * Sends due emails (follow-ups, reminders, broadcasts). Vercel Cron calls this
 * with "Authorization: Bearer $CRON_SECRET". The admin "Send now" button calls it too.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  let total = { sent: 0, skipped: 0, failed: 0 };
  // Work through the queue for up to ~45 seconds.
  const until = Date.now() + 45_000;
  while (Date.now() < until) {
    const r = await processOutbox(40);
    if (!r.ok) return NextResponse.json(r);
    total = { sent: total.sent + r.sent, skipped: total.skipped + r.skipped, failed: total.failed + r.failed };
    if (r.sent + r.skipped + r.failed === 0) break;
  }
  return NextResponse.json({ ok: true, ...total });
}
