import 'server-only';
import { db } from '@/lib/db';
import { render, type TemplateName } from './templates';
import { emailConfigured, sendEmail } from './send';

const HOUR = 3600_000;
const DAY = 24 * HOUR;

interface Enqueue {
  contactId: string;
  template: TemplateName;
  data?: Record<string, string>;
  delayMs?: number;
  /** Prevents duplicates: the same automatic email is only ever queued once per person. */
  dedupeKey?: string;
  broadcastId?: string;
}

export async function enqueue(items: Enqueue[]) {
  const d = db();
  if (!d || items.length === 0) return;
  const rows = items.map((i) => ({
    contact_id: i.contactId,
    template: i.template,
    data: i.data ?? {},
    send_after: new Date(Date.now() + (i.delayMs ?? 0)).toISOString(),
    dedupe_key: i.dedupeKey ?? null,
    broadcast_id: i.broadcastId ?? null,
  }));
  // Insert in chunks; rows whose dedupe_key already exists are skipped.
  for (let k = 0; k < rows.length; k += 500) {
    const { error } = await d.from('outbox').upsert(rows.slice(k, k + 500), { onConflict: 'dedupe_key', ignoreDuplicates: true });
    if (error) throw error;
  }
}

/** The email journeys. Each event queues its emails, now or later. */
export const journeys = {
  requestReceived: (contactId: string, applicationId: string) =>
    enqueue([{ contactId, template: 'request_received', dedupeKey: `request_received:${applicationId}` }]),

  approved: (contactId: string, applicationId: string) =>
    enqueue([{ contactId, template: 'invitation', dedupeKey: `invitation:${applicationId}` }]),

  declined: (contactId: string, applicationId: string) =>
    enqueue([{ contactId, template: 'not_now', delayMs: 2 * HOUR, dedupeKey: `not_now:${applicationId}` }]),

  waitlist: (contactId: string) =>
    enqueue([
      { contactId, template: 'waitlist_confirmed', dedupeKey: `waitlist_confirmed:${contactId}` },
      { contactId, template: 'waitlist_story', delayMs: 5 * DAY, dedupeKey: `waitlist_story:${contactId}` },
    ]),

  subscribed: (contactId: string) => enqueue([{ contactId, template: 'subscribed', dedupeKey: `subscribed:${contactId}` }]),

  /** After someone attends: thank-you the next morning, follow-up nudge six days later. */
  attended: (contactId: string, city: string, date: string) => {
    const base = new Date(`${date}T09:00:00Z`).getTime();
    const now = Date.now();
    const at = (t: number) => Math.max(0, t - now);
    return enqueue([
      { contactId, template: 'after_gathering', data: { city }, delayMs: at(base + DAY), dedupeKey: `after_gathering:${contactId}:${city}:${date}` },
      { contactId, template: 'follow_up_nudge', data: { city }, delayMs: at(base + 6 * DAY), dedupeKey: `follow_up_nudge:${contactId}:${city}:${date}` },
    ]);
  },
};

/**
 * Send what's due. Called by the scheduled job. Skips anyone who unsubscribed or
 * bounced since the email was queued. Does nothing until SES is configured, so
 * emails queued before launch are kept and go out once sending is switched on.
 */
export type OutboxResult = { ok: true; sent: number; skipped: number; failed: number } | { ok: false; reason: string };

export async function processOutbox(batch = 40): Promise<OutboxResult> {
  const d = db();
  if (!d) return { ok: false, reason: 'database not configured' };
  if (!emailConfigured()) return { ok: false, reason: 'email provider not configured; emails stay queued' };

  const { data: jobs, error } = await d.rpc('claim_outbox', { batch });
  if (error) throw error;
  let sent = 0, skipped = 0, failed = 0;

  for (const job of jobs ?? []) {
    const { data: c } = await d.from('contacts').select('email,name,city,status,unsubscribe_token').eq('id', job.contact_id).single();
    if (!c || c.status !== 'subscribed') {
      await d.from('outbox').update({ status: 'skipped', error: c ? `contact ${c.status}` : 'contact missing' }).eq('id', job.id);
      skipped++;
      continue;
    }
    try {
      const mail = render(job.template as TemplateName, c, job.data ?? {});
      const id = await sendEmail(c, mail);
      await d.from('outbox').update({ status: 'sent', sent_at: new Date().toISOString(), provider_id: id, error: null }).eq('id', job.id);
      sent++;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // Retry up to 3 times, backing off 15 minutes each time.
      const retry = job.attempts < 3;
      await d
        .from('outbox')
        .update({ status: retry ? 'queued' : 'failed', error: msg.slice(0, 500), send_after: new Date(Date.now() + 15 * 60_000 * job.attempts).toISOString() })
        .eq('id', job.id);
      failed++;
    }
    // SES allows 14+ emails/second in production; ~10/second leaves headroom.
    await new Promise((r) => setTimeout(r, 90));
  }
  return { ok: true, sent, skipped, failed };
}

/**
 * Keep sending until the queue is empty or the time budget runs out. Returns how
 * many are still due, so the caller can hand off to a fresh run.
 */
export async function drain(budgetMs = 45_000) {
  const until = Date.now() + budgetMs;
  const total = { sent: 0, skipped: 0, failed: 0 };
  while (Date.now() < until) {
    const r = await processOutbox(40);
    if (!r.ok) return { ...total, more: false, reason: r.reason };
    total.sent += r.sent; total.skipped += r.skipped; total.failed += r.failed;
    if (r.sent + r.skipped + r.failed === 0) return { ...total, more: false };
  }
  return { ...total, more: true };
}

/** Start another sending run in a fresh function call (used for big sends). */
export async function continueDrain(origin: string) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return;
  await fetch(`${origin}/api/cron/outbox`, { headers: { authorization: `Bearer ${secret}` }, cache: 'no-store' }).catch(() => {});
}
