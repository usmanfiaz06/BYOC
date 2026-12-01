import { NextResponse, after } from 'next/server';
import { continueDrain, drain } from '@/lib/email/queue';

export const maxDuration = 60;

/**
 * Sends due emails. Vercel Cron calls it daily with "Authorization: Bearer $CRON_SECRET";
 * big sends call it too. If the queue isn't empty after ~45 seconds it hands off to a
 * fresh run, so a send to thousands of people keeps going until it's done.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const r = await drain(45_000);
  if (r.more) after(() => continueDrain(new URL(req.url).origin));
  return NextResponse.json({ ok: true, ...r });
}
