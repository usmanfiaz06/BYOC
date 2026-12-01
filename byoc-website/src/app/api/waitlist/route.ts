import { after } from 'next/server';
import { db, isEmail, upsertContact } from '@/lib/db';
import { bad, clean, isBot, ok, rateLimited, readBody } from '@/lib/forms';
import { continueDrain, journeys } from '@/lib/email/queue';

/**
 * Platform waitlist (kind=waitlist) and "one email when there's a coffee near you"
 * (kind=newsletter). Both save the contact and send a confirmation.
 */
export async function POST(req: Request) {
  const b = await readBody(req);
  if (isBot(b)) return ok();
  if (rateLimited(req)) return bad('Too many requests. Please try again in a few minutes.', 429);

  const email = clean(b.email, 254);
  if (!isEmail(email)) return bad('Please enter a valid email.');
  const kind = b.kind === 'newsletter' ? 'newsletter' : 'waitlist';
  if (kind === 'waitlist' && clean(b.name).length < 2) return bad('Please tell us your name.');
  if (!db()) return bad('Sign-ups are paused for a moment. Please try again shortly.', 503);

  const { contact } = await upsertContact({
    email,
    name: clean(b.name, 120),
    city: clean(b.city, 80),
    source: kind,
    on_waitlist: kind === 'waitlist',
    tags: [kind],
  });
  if (kind === 'waitlist') await journeys.waitlist(contact.id);
  else await journeys.subscribed(contact.id);
  after(() => continueDrain(new URL(req.url).origin));
  return ok();
}
