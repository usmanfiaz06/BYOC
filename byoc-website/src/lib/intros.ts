import 'server-only';
import { db } from '@/lib/db';
import { enqueue } from '@/lib/email/queue';

const short = (t: string | null | undefined, n = 240) => {
  const s = (t ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
};

interface Person {
  id: string;
  name: string | null;
  email: string;
  linkedin: string | null;
  city: string | null;
  status: string;
}
interface Answers {
  meet: string | null;
  give: string | null;
  building: string | null;
  city: string | null;
}

async function load(introId: string) {
  const d = db()!;
  const { data: i } = await d.from('introductions').select('*').eq('id', introId).maybeSingle();
  if (!i) return null;
  const people = await d.from('contacts').select('id,name,email,linkedin,city,status').in('id', [i.a_contact, i.b_contact]);
  const apps = await d
    .from('applications')
    .select('contact_id,meet,give,building,city,created_at')
    .in('contact_id', [i.a_contact, i.b_contact])
    .order('created_at', { ascending: false });
  const person = (id: string) => (people.data ?? []).find((p) => p.id === id) as Person | undefined;
  const answers = (id: string) => (apps.data ?? []).find((a) => a.contact_id === id) as Answers | undefined;
  return { i, a: person(i.a_contact), b: person(i.b_contact), aa: answers(i.a_contact), ba: answers(i.b_contact) };
}

/** Ask both people, separately, if they'd like the introduction. No names are shared yet. */
export async function askBoth(introId: string): Promise<string> {
  const d = db();
  if (!d) return 'No database.';
  const { data: claimed } = await d
    .from('introductions')
    .update({ status: 'asked', asked_at: new Date().toISOString() })
    .eq('id', introId)
    .eq('status', 'suggested')
    .select('id')
    .maybeSingle();
  if (!claimed) return 'Already handled.';
  const x = await load(introId);
  if (!x?.a || !x.b || x.a.status !== 'subscribed' || x.b.status !== 'subscribed') {
    await d.from('introductions').update({ status: 'dismissed' }).eq('id', introId);
    return 'One of them is no longer subscribed.';
  }
  await enqueue([
    {
      contactId: x.a.id,
      template: 'intro_ask',
      data: { side: 'a', token: x.i.a_token, about: short(x.ba?.give || x.ba?.building), city: x.b.city ?? x.ba?.city ?? '' },
      dedupeKey: `intro_ask:${introId}:a`,
    },
    {
      contactId: x.b.id,
      template: 'intro_ask',
      data: { side: 'b', token: x.i.b_token, about: short(x.aa?.meet), city: x.a.city ?? x.aa?.city ?? '' },
      dedupeKey: `intro_ask:${introId}:b`,
    },
  ]);
  return 'Asked both. The introduction is made only if both say yes.';
}

export type Answer = 'yes' | 'no';

/** Record one side's answer. When both say yes, each gets the other's details. */
export async function answer(token: string, reply: Answer): Promise<'introduced' | 'waiting' | 'declined' | 'closed' | 'invalid'> {
  const d = db();
  if (!d || !/^[0-9a-f-]{36}$/i.test(token)) return 'invalid';
  const { data: i } = await d.from('introductions').select('id,status,a_token,b_token').or(`a_token.eq.${token},b_token.eq.${token}`).maybeSingle();
  if (!i) return 'invalid';
  if (i.status === 'introduced') return 'introduced';
  if (i.status !== 'asked') return 'closed';
  const side = i.a_token === token ? 'a_yes' : 'b_yes';

  if (reply === 'no') {
    // Nobody is told; the other person simply never hears more.
    await d.from('introductions').update({ [side]: false, status: 'declined' }).eq('id', i.id).eq('status', 'asked');
    return 'declined';
  }
  await d.from('introductions').update({ [side]: true }).eq('id', i.id).eq('status', 'asked');
  // Only one request can flip it to introduced, so the details go out once.
  const { data: done } = await d
    .from('introductions')
    .update({ status: 'introduced', introduced_at: new Date().toISOString() })
    .eq('id', i.id)
    .eq('status', 'asked')
    .eq('a_yes', true)
    .eq('b_yes', true)
    .select('id')
    .maybeSingle();
  if (!done) return 'waiting';

  const x = await load(i.id);
  if (!x?.a || !x.b) return 'introduced';
  const card = (p: Person, ans?: Answers) => ({ name: p.name ?? '', email: p.email, linkedin: p.linkedin ?? '', city: p.city ?? ans?.city ?? '' });
  await enqueue([
    { contactId: x.a.id, template: 'intro_made', data: { ...card(x.b, x.ba), why: short(x.ba?.give || x.ba?.building) }, dedupeKey: `intro_made:${i.id}:a` },
    { contactId: x.b.id, template: 'intro_made', data: { ...card(x.a, x.aa), why: short(x.aa?.meet) }, dedupeKey: `intro_made:${i.id}:b` },
  ]);
  return 'introduced';
}
