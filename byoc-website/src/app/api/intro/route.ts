import { NextResponse, after } from 'next/server';
import { answer } from '@/lib/intros';
import { continueDrain } from '@/lib/email/queue';
import { rateLimited } from '@/lib/forms';

/** A member answers an introduction request from the confirm page. */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const f = await req.formData().catch(() => null);
  const token = String(f?.get('t') ?? '');
  const reply = f?.get('reply') === 'yes' ? 'yes' : 'no';
  if (rateLimited(req)) return NextResponse.redirect(new URL(`/intro/${encodeURIComponent(token)}`, url.origin), 303);
  const result = await answer(token, reply);
  if (result === 'introduced') after(() => continueDrain(url.origin));
  return NextResponse.redirect(new URL(`/intro/${encodeURIComponent(token)}?r=${result}`, url.origin), 303);
}
