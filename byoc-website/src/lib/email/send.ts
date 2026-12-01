import 'server-only';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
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
