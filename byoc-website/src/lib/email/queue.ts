import 'server-only';
import { db } from '@/lib/db';
import { render, type TemplateName } from './templates';
import { emailConfigured, getQuota, isThrottle, sendEmail } from './send';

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
export type OutboxResult =
  | { ok: true; sent: number; skipped: number; failed: number; bulkPaused?: string; stop?: boolean }
  | { ok: false; reason: string };

// Amazon reviews accounts with bounces over ~5% or complaints over ~0.1%. Pause bulk well before.
const MAX_BOUNCE_RATE = 0.03;
const MAX_COMPLAINT_RATE = 0.001;
// Keep part of the daily allowance for personal emails (confirmations, invitations).
const RESERVE_FOR_PERSONAL = 50;

async function bulkAllowed(remaining24h: number): Promise<string | null> {
  const d = db();
  if (!d) return 'no database';
  if (remaining24h <= RESERVE_FOR_PERSONAL) return 'daily sending limit nearly reached; bulk resumes as the limit resets';
  const { data } = await d.rpc('sending_health');
  const h = Array.isArray(data) ? data[0] : data;
  const sent = Number(h?.sent_24h ?? 0);
  if (sent >= 50) {
    if (Number(h?.bounced_24h ?? 0) / sent > MAX_BOUNCE_RATE) return 'bounce rate above 3% in the last 24 hours; clean the list before sending more';
    if (Number(h?.complained_24h ?? 0) / sent > MAX_COMPLAINT_RATE) return 'spam complaints above 0.1% in the last 24 hours';
  }
  return null;
}

/**
 * Send what's due, safely:
 * - personal emails always go first; bulk is held back if bounces/complaints spike
 *   or the daily allowance runs low
 * - paced to Amazon's per-second limit, with a margin
 * - if Amazon says "slow down", the email waits a minute and the run stops (not a failure)
 * - anyone unsubscribed or bounced since queuing is skipped
 * Nothing is sent until SES is configured; queued emails wait.
 */
export async function processOutbox(batch = 40): Promise<OutboxResult> {
  const d = db();
  if (!d) return { ok: false, reason: 'database not configured' };
  if (!emailConfigured()) return { ok: false, reason: 'email provider not configured; emails stay queued' };

  const quota = await getQuota();
  if (quota.remaining24h <= 0) return { ok: true, sent: 0, skipped: 0, failed: 0, bulkPaused: 'daily limit reached', stop: true };
  const pause = await bulkAllowed(quota.remaining24h);
  const gapMs = Math.ceil(1000 / (quota.maxPerSecond * 0.8));
  const size = Math.min(batch, quota.remaining24h);

  const { data: jobs, error } = await d.rpc('claim_outbox', { batch: size, include_bulk: !pause });
  if (error) throw error;
  let sent = 0, skipped = 0, failed = 0;

  for (const job of jobs ?? []) {
    const { data: c } = await d.from('contacts').select('email,name,city,status,unsubscribe_token').eq('id', job.contact_id).single();
    if (!c || c.status !== 'subscribed') {
      await d.from('outbox').update({ status: 'skipped', error: c ? `contact ${c.status}` : 'contact missing' }).eq('id', job.id);
      skipped++;
      continue;
    }
    const started = Date.now();
    try {
      const mail = render(job.template as TemplateName, c, job.data ?? {});
      const id = await sendEmail(c, mail);
      await d.from('outbox').update({ status: 'sent', sent_at: new Date().toISOString(), provider_id: id, error: null }).eq('id', job.id);
      sent++;
    } catch (e) {
      if (isThrottle(e)) {
        // Put this and the rest of the batch back; the next run picks them up.
        const rest = (jobs ?? []).slice((jobs ?? []).indexOf(job)).map((j: { id: string }) => j.id);
        await d.from('outbox').update({ status: 'queued', send_after: new Date(Date.now() + 60_000).toISOString() }).in('id', rest);
        return { ok: true, sent, skipped, failed, stop: true, bulkPaused: pause ?? undefined };
      }
      const msg = e instanceof Error ? e.message : String(e);
      const retry = job.attempts < 3;
      await d
        .from('outbox')
        .update({ status: retry ? 'queued' : 'failed', error: msg.slice(0, 300), send_after: new Date(Date.now() + 15 * 60_000 * job.attempts).toISOString() })
        .eq('id', job.id);
      failed++;
    }
    const wait = gapMs - (Date.now() - started);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  }
  return { ok: true, sent, skipped, failed, bulkPaused: pause ?? undefined };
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
    if (r.stop) return { ...total, more: false, reason: r.bulkPaused };
    if (r.sent + r.skipped + r.failed === 0) return { ...total, more: false, reason: r.bulkPaused };
  }
  return { ...total, more: true };
}

/** Start another sending run in a fresh function call (used for big sends). */
export async function continueDrain(origin: string) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return;
  await fetch(`${origin}/api/cron/outbox`, { headers: { authorization: `Bearer ${secret}` }, cache: 'no-store' }).catch(() => {});
}
