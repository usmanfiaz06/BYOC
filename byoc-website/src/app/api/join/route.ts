import { after } from 'next/server';
import { db, isEmail, upsertContact } from '@/lib/db';
import { bad, clean, isBot, ok, rateLimited, readBody } from '@/lib/forms';
import { continueDrain, journeys } from '@/lib/email/queue';

/** "Request an invitation": saves the person and their answers, sends the confirmation. */
export async function POST(req: Request) {
  const b = await readBody(req);
  if (isBot(b)) return ok();
  if (rateLimited(req)) return bad('Too many requests. Please try again in a few minutes.', 429);

  const email = clean(b.email, 254);
  const name = clean(b.name, 120);
  const linkedin = clean(b.linkedin, 300);
  if (!isEmail(email)) return bad('Please enter a valid email.');
  if (name.length < 2) return bad('Please tell us your name.');
  if (!/linkedin\.com\/in\//i.test(linkedin)) return bad('Please add your LinkedIn profile link.');

  const d = db();
  if (!d) return bad('Requests are paused for a moment. Please try again shortly.', 503);

  const { contact } = await upsertContact({
    email,
    name,
    linkedin,
    whatsapp: clean(b.whatsapp, 40),
    city: clean(b.city, 80),
    source: clean(b.source, 40) || 'join',
    tags: ['requested-invite'],
  });
  const { data: app, error } = await d
    .from('applications')
    .insert({
      contact_id: contact.id,
      meet: clean(b.meet, 1000),
      building: clean(b.building, 1000),
      give: clean(b.give, 1000),
      city: clean(b.city, 80),
      heard_from: clean(b.heard_from, 80),
    })
    .select('id')
    .single();
  if (error) return bad('Something went wrong saving your request. Please try again.', 500);

  await journeys.requestReceived(contact.id, app.id);
  after(() => continueDrain(new URL(req.url).origin));
  return ok();
}
