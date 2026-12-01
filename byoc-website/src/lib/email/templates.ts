import { SITE_URL } from '@/lib/site';

/**
 * BYOC emails. Table-based HTML with inline styles so they render the same in
 * Gmail, Outlook and Apple Mail. Copy follows the site's voice: short, warm, plain.
 */

export interface Recipient {
  email: string;
  name?: string | null;
  city?: string | null;
  unsubscribe_token: string;
}

export interface Rendered {
  subject: string;
  preheader: string;
  html: string;
  text: string;
}

const C = { ink: '#0B0A09', paper: '#F7F5F0', bg: '#EFECE5', blue: '#2340FF', muted: '#5E5A55', line: '#D9D5CC' };

const first = (r: Recipient) => (r.name?.trim().split(/\s+/)[0] || 'there');
export const unsubscribeUrl = (r: Recipient) => `${SITE_URL}/unsubscribe?t=${r.unsubscribe_token}`;

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Tiny markdown: paragraphs, "- " lists, **bold**, [text](https://…). Input is escaped first. */
export function mdToHtml(src: string) {
  const inline = (t: string) =>
    esc(t)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, `<a href="$2" style="color:${C.blue};text-decoration:underline">$1</a>`);
  return src
    .trim()
    .split(/\n{2,}/)
    .map((block) => {
      // A block may start with text lines and continue with "- " list items.
      const lines = block.split('\n');
      const firstItem = lines.findIndex((l) => /^\s*-\s+/.test(l));
      const text = firstItem === -1 ? lines : lines.slice(0, firstItem);
      const items = firstItem === -1 ? [] : lines.slice(firstItem);
      const p = text.length ? `<p style="margin:0 0 ${items.length ? 8 : 20}px">${text.map(inline).join('<br>')}</p>` : '';
      const ul = items.length
        ? `<ul style="margin:0 0 20px;padding-left:20px">${items.map((l) => `<li style="margin:0 0 6px">${inline(l.replace(/^\s*-\s+/, ''))}</li>`).join('')}</ul>`
        : '';
      return p + ul;
    })
    .join('');
}

export function mdToText(src: string) {
  return src.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 ($2)').trim();
}

function button(label: string, href: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 28px"><tr><td style="background:${C.blue};border-radius:999px">
<a href="${href}" style="display:inline-block;padding:14px 26px;font:600 16px/1 'Inter Tight',Helvetica,Arial,sans-serif;color:${C.paper};text-decoration:none">${esc(label)} &rarr;</a>
</td></tr></table>`;
}

function layout(r: Recipient, opts: { preheader: string; headline: string; bodyHtml: string; cta?: { label: string; href: string } }) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><title>${esc(opts.headline)}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@500;600&family=Inter:wght@400;500&display=swap" rel="stylesheet"></head>
<body style="margin:0;padding:0;background:${C.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(opts.preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${C.paper}">
<tr><td style="padding:0"><a href="${SITE_URL}"><img src="${SITE_URL}/email/header.png" width="600" alt="BYOC · Buy your own coffee." style="display:block;width:100%;max-width:600px;height:auto;border:0"></a></td></tr>
<tr><td style="padding:28px 36px 0;font:500 34px/1.05 'Inter Tight',Helvetica,Arial,sans-serif;letter-spacing:-1.2px;color:${C.ink}">${esc(opts.headline)}</td></tr>
<tr><td style="padding:24px 36px 4px;font:400 16px/1.6 Inter,Helvetica,Arial,sans-serif;color:${C.ink}">
${opts.bodyHtml}
${opts.cta ? button(opts.cta.label, opts.cta.href) : ''}
<p style="margin:0 0 4px">The BYOC team</p>
</td></tr>
<tr><td style="padding:22px 36px 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px dashed ${C.ink};border-bottom:1px dashed ${C.ink};font:400 12px/1.9 'Courier New',Courier,monospace;color:${C.ink}">
<tr><td style="padding:8px 0">Coffee</td><td align="right" style="padding:8px 0">paid by you</td></tr>
<tr><td style="padding:0 0 8px">Owed to anyone</td><td align="right" style="padding:0 0 8px">nothing</td></tr>
</table></td></tr>
<tr><td style="padding:28px 36px 32px"><div style="border-top:1px solid ${C.line};padding-top:18px;font:400 13px/1.6 Inter,Helvetica,Arial,sans-serif;color:${C.muted}">
BYOC · Buy Your Own Coffee · <a href="${SITE_URL}" style="color:${C.muted}">byoc.global</a><br>
You’re receiving this because you connected with BYOC. <a href="${unsubscribeUrl(r)}" style="color:${C.muted}">Unsubscribe</a> in one click.
</div></td></tr>
</table></td></tr></table></body></html>`;
}

function build(r: Recipient, t: { subject: string; preheader: string; headline: string; body: string; cta?: { label: string; href: string } }): Rendered {
  const html = layout(r, { preheader: t.preheader, headline: t.headline, bodyHtml: mdToHtml(t.body), cta: t.cta });
  const text = [
    t.headline,
    '',
    mdToText(t.body),
    t.cta ? `\n${t.cta.label}: ${t.cta.href}` : '',
    '\nThe BYOC team',
    `\n—\nBYOC · Buy Your Own Coffee · ${SITE_URL}\nUnsubscribe: ${unsubscribeUrl(r)}`,
  ].join('\n');
  return { subject: t.subject, preheader: t.preheader, html, text };
}

export type TemplateName =
  | 'request_received'
  | 'invitation'
  | 'not_now'
  | 'waitlist_confirmed'
  | 'waitlist_story'
  | 'subscribed'
  | 'after_gathering'
  | 'follow_up_nudge'
  | 'intro_ask'
  | 'intro_made'
  | 'broadcast';

/** Member-written text goes into emails as plain words: no links, no formatting. */
const plain = (t = '') => t.replace(/[[\]()*<>]/g, '').replace(/\s+/g, ' ').trim();

export function render(name: TemplateName, r: Recipient, data: Record<string, string> = {}): Rendered {
  const f = first(r);
  const city = data.city || r.city || '';
  switch (name) {
    case 'request_received':
      return build(r, {
        subject: 'We got your request',
        preheader: 'A person reads every request, usually within a week.',
        headline: `Thank you, ${f}.`,
        body: `Your request to join BYOC is in. A person reads every one, usually within a week, and invitations go out city by city.

While you wait, one thing helps: think of the question you’d bring to the table. Not a pitch. The thing you’re actually stuck on.

If there’s a fit, your invitation arrives before the next coffee${city ? ` in ${city}` : ' near you'}.`,
      });
    case 'invitation':
      return build(r, {
        subject: `You’re in, ${f}`,
        preheader: 'Your BYOC invitation, and how the hour works.',
        headline: `You’re in, ${f}.`,
        body: `Welcome to BYOC. You’ll hear from us${city ? ` when there’s a coffee in ${city}` : ' when there’s a coffee near you'}, and members always hear first.

How the hour works:
- **Pay for your own.** Everyone buys their own cup.
- **Bring a question, not a pitch.**
- **Ask before you advise.**
- **What’s said over coffee stays there.**
- **Follow up within a week.**

That’s the whole rulebook. See you at the table.`,
        cta: { label: 'See the next coffee', href: `${SITE_URL}/events` },
      });
    case 'not_now':
      return build(r, {
        subject: 'About your BYOC request',
        preheader: 'Not this round, and why that isn’t a no.',
        headline: `Thank you, ${f}.`,
        body: `We read your request properly. We keep each table small on purpose, so we can’t invite everyone at once, and this round we couldn’t make it work${city ? ` in ${city}` : ''}.

It isn’t a no. We’ll keep your details and reach out when there’s a better fit. In the meantime, the opportunities page is open to everyone.`,
        cta: { label: 'See what’s moving', href: `${SITE_URL}/opportunities` },
      });
    case 'waitlist_confirmed':
      return build(r, {
        subject: 'You’re on the list',
        preheader: 'The BYOC platform opens city by city. You’ll hear first.',
        headline: `You’re on the list, ${f}.`,
        body: `The BYOC platform is coming: one home for members around the world, so the conversation keeps going between coffees.

We’re opening it city by city, and the waitlist goes first. We’ll email you once, when your city opens. Nothing before that.`,
      });
    case 'waitlist_story':
      return build(r, {
        subject: 'Why we’re building the BYOC platform',
        preheader: 'It started with one coffee in Islamabad.',
        headline: 'Why we’re building it.',
        body: `BYOC started during the lockdowns because a few of us in Islamabad missed sitting across from someone. Today it happens in cities across the world.

What we kept hearing after each coffee: “Who was that person I met in Dubai?” “Who has hired in Riyadh before?” “Is anyone from BYOC in Dublin this week?”

The platform is the answer to those questions. See who’s in your city this week, ask the people who’ve been there, and pick up where the last coffee left off.

You’re on the list. We’ll tell you the moment your city opens.`,
        cta: { label: 'Read our story', href: `${SITE_URL}/about` },
      });
    case 'subscribed':
      return build(r, {
        subject: 'You’ll hear when there’s a coffee near you',
        preheader: 'One email when there’s a coffee near you. Nothing else.',
        headline: 'Noted.',
        body: `You’ll get one email when there’s a coffee near you. Nothing else.

BYOC is invite-only. If you’d like a seat at the table, request an invitation.`,
        cta: { label: 'Request an invite', href: `${SITE_URL}/join` },
      });
    case 'after_gathering':
      return build(r, {
        subject: `Thanks for coming to BYOC${city ? ` ${city}` : ''}`,
        preheader: 'The best part of the hour happens after it.',
        headline: `Thanks for coming${city ? ` to BYOC ${city}` : ''}, ${f}.`,
        body: `You paid for your own coffee and gave an hour of your time. That’s the whole price of entry, and it’s why the table works.

The best part of BYOC usually happens after the hour. If someone said something that stuck with you, tell them this week. A one-line message is enough.

Rule five: **follow up within a week.**`,
        cta: { label: 'See the next coffee', href: `${SITE_URL}/events` },
      });
    case 'follow_up_nudge':
      return build(r, {
        subject: 'Did you follow up?',
        preheader: 'A week since the coffee. One message is enough.',
        headline: 'A week since the coffee.',
        body: `Quick nudge, ${f}: did you follow up with the person you meant to?

One line is enough. “Good to meet you over coffee. Here’s the link I mentioned.” That message is where most BYOC introductions turn into something.

If you have an opportunity worth sharing (a role, an open call, a raise), reply to this email and we’ll consider it for the opportunities page.`,
      });
    case 'intro_ask': {
      // Double opt-in: nobody's name or details are shared until both say yes.
      const seeking = data.side === 'a';
      const about = plain(data.about);
      return build(r, {
        subject: seeking ? 'Someone you might want to meet' : 'Someone could use your help',
        preheader: 'An introduction, only if you both say yes.',
        headline: seeking ? `We may have found someone, ${f}.` : `Could you help someone, ${f}?`,
        body: seeking
          ? `You told us who you’d like to meet. There’s a member${data.city ? ` in ${plain(data.city)}` : ''} who works on this:

**“${about}”**

If you’d like an introduction, say yes below. We ask them too, and we only share names and details if you both say yes. If not, nothing happens and nobody is told.`
          : `A member${data.city ? ` in ${plain(data.city)}` : ''} is looking for someone like you. In their words:

**“${about}”**

If you’re open to a coffee with them, say yes below. We ask them too, and we only share names and details if you both say yes. If not, nothing happens and nobody is told.`,
        cta: { label: 'Yes, introduce us', href: `${SITE_URL}/intro/${data.token}` },
      });
    }
    case 'intro_made': {
      const name = plain(data.name) || 'your match';
      const lines = [data.email && `- Email: ${plain(data.email)}`, data.linkedin && `- LinkedIn: ${plain(data.linkedin)}`, data.city && `- City: ${plain(data.city)}`].filter(Boolean).join('\n');
      return build(r, {
        subject: `Meet ${name}`,
        preheader: 'You both said yes. Over to you.',
        headline: `Meet ${name}.`,
        body: `You both said yes, so here are the details.

${lines}

${data.why ? `Why we thought of you: **“${plain(data.why)}”**\n\n` : ''}Send the first message this week. Suggest a coffee, and remember rule one: everyone pays for their own.`,
      });
    }
    case 'broadcast':
      return build(r, {
        subject: data.subject || 'From BYOC',
        preheader: data.preheader || data.subject || '',
        headline: (data.headline || data.subject || '').replace(/\{first\}/g, f),
        body: (data.body || '').replace(/\{first\}/g, f).replace(/\{city\}/g, city || 'your city'),
        cta: data.ctaLabel && data.ctaHref ? { label: data.ctaLabel, href: data.ctaHref } : undefined,
      });
  }
}
