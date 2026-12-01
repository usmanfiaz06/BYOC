import { NextResponse } from 'next/server';
import { isAdmin } from '@/lib/admin';
import { processOutbox } from '@/lib/email/queue';

export const maxDuration = 60;

/** Admin button: send whatever is due right now instead of waiting for the schedule. */
export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  if (!(await isAdmin())) return NextResponse.redirect(new URL('/admin', origin), 303);
  const r = await processOutbox(100);
  const m = r.ok ? `Sent ${r.sent}, skipped ${r.skipped}, failed ${r.failed}.${r.bulkPaused ? ` Bulk paused: ${r.bulkPaused}.` : ''}` : `Not sent: ${r.reason}`;
  return NextResponse.redirect(new URL(`/admin?msg=${encodeURIComponent(m)}`, origin), 303);
}
