import 'server-only';
import { GetAccountCommand, SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { SITE_URL } from '@/lib/site';
import { unsubscribeUrl, type Recipient, type Rendered } from './templates';

let ses: SESv2Client | null | undefined;

/** True when Amazon SES credentials are present. Until then, emails wait in the outbox. */
export function emailConfigured() {
  return !!(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && process.env.AWS_REGION && process.env.EMAIL_FROM);
}

function client() {
  if (ses !== undefined) return ses;
  ses = emailConfigured()
    ? new SESv2Client({
        region: process.env.AWS_REGION,
        credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID!, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY! },
      })
    : null;
  return ses;
}

/** Send one email through Amazon SES, with one-click unsubscribe headers. Returns the SES message id. */
export async function sendEmail(to: Recipient, mail: Rendered): Promise<string> {
  const c = client();
  if (!c) throw new Error('Email provider not configured');
  const unsub = unsubscribeUrl(to);
  const oneClick = `${SITE_URL}/api/unsubscribe?t=${to.unsubscribe_token}`;
  const out = await c.send(
    new SendEmailCommand({
      FromEmailAddress: process.env.EMAIL_FROM, // e.g. "BYOC <hello@mail.byoc.global>"
      ReplyToAddresses: process.env.EMAIL_REPLY_TO ? [process.env.EMAIL_REPLY_TO] : undefined,
      Destination: { ToAddresses: [to.email] },
      ConfigurationSetName: process.env.SES_CONFIGURATION_SET || undefined,
      Content: {
        Simple: {
          Subject: { Data: mail.subject, Charset: 'UTF-8' },
          Body: { Html: { Data: mail.html, Charset: 'UTF-8' }, Text: { Data: mail.text, Charset: 'UTF-8' } },
          Headers: [
            { Name: 'List-Unsubscribe', Value: `<${oneClick}>, <${unsub}>` },
            { Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click' },
          ],
        },
      },
    }),
  );
  return out.MessageId ?? '';
}

export interface Quota {
  maxPerSecond: number;
  remaining24h: number;
}

let quotaCache: { at: number; q: Quota } | null = null;

/**
 * Amazon's current limits for this account: emails per second and how many are
 * left in the rolling 24 hours. Checked at most once a minute.
 */
export async function getQuota(): Promise<Quota> {
  if (quotaCache && Date.now() - quotaCache.at < 60_000) return quotaCache.q;
  const c = client();
  if (!c) return { maxPerSecond: 1, remaining24h: 0 };
  const a = await c.send(new GetAccountCommand({}));
  const sq = a.SendQuota ?? {};
  let remaining = Math.max(0, (sq.Max24HourSend ?? 200) - (sq.SentLast24Hours ?? 0));
  // Optional warm-up cap for a new domain (e.g. 500, then raise week by week).
  const cap = Number(process.env.EMAIL_DAILY_CAP || 0);
  if (cap > 0) remaining = Math.min(remaining, Math.max(0, cap - (sq.SentLast24Hours ?? 0)));
  const q = { maxPerSecond: Math.max(1, sq.MaxSendRate ?? 1), remaining24h: remaining };
  quotaCache = { at: Date.now(), q };
  return q;
}

/** Amazon asked us to slow down. Not a failure: try again shortly. */
export function isThrottle(e: unknown) {
  const n = (e as { name?: string })?.name ?? '';
  return /Throttl|TooManyRequests|LimitExceeded|SendingPaused/i.test(n) || /Maximum sending rate/i.test(String((e as Error)?.message));
}
