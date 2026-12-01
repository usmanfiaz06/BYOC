'use client';

import { useEffect, useMemo, useState } from 'react';
import { render } from '@/lib/email/templates';

const field = 'mt-2 w-full border border-ink/20 bg-paper px-3 py-2.5 text-[15px] focus:border-ink focus:outline-none';

const starter = `Since 2020, BYOC has met over coffee in 26 cities. Today it has a new home: [byoc.global](https://www.byoc.global).

On it you’ll find:
- The next coffee in {city}
- Senior roles, open calls and funding news, updated monthly
- The story of how it started

And one more thing: the BYOC platform is coming. [Join the waitlist](https://www.byoc.global/#waitlist).`;

/** Compose with a live preview of the real email. */
export default function Composer({ cities }: { cities: string[] }) {
  const [v, setV] = useState({ subject: 'BYOC has a new home', preheader: 'Since 2020, 212 gatherings in 21 countries. Now a home on the web.', headline: 'BYOC has a new home, {first}.', body: starter, ctaLabel: 'Visit byoc.global', ctaHref: 'https://www.byoc.global', city: '' });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  const [audience, setAudience] = useState('all');
  const [reach, setReach] = useState<number | null>(null);
  const [when, setWhen] = useState('');
  useEffect(() => {
    const ctl = new AbortController();
    fetch(`/api/admin/audience?audience=${audience}&city=${encodeURIComponent(v.city)}`, { signal: ctl.signal })
      .then((r) => r.json())
      .then((j) => setReach(typeof j.count === 'number' ? j.count : null))
      .catch(() => {});
    return () => ctl.abort();
  }, [audience, v.city]);
  const sendAtIso = when ? new Date(when).toISOString() : '';

  const html = useMemo(() => render('broadcast', { email: 'preview@byoc.global', name: 'Ayesha Khan', city: v.city || 'Riyadh', unsubscribe_token: 'preview' }, v).html, [v]);

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <form action="/api/admin/broadcast" method="post" className="space-y-5">
        <label className="block text-[14px] font-medium">Subject<input id="bc-subject" name="subject" value={v.subject} onChange={set('subject')} className={field} required /></label>
        <label className="block text-[14px] font-medium">Preview text (shown after the subject in the inbox)<input id="bc-pre" name="preheader" value={v.preheader} onChange={set('preheader')} className={field} /></label>
        <label className="block text-[14px] font-medium">Headline<input id="bc-head" name="headline" value={v.headline} onChange={set('headline')} className={field} /></label>
        <label className="block text-[14px] font-medium">
          Message
          <span className="ml-2 font-normal text-ink/50">blank line = new paragraph · “- ” list · **bold** · [link](https://…) · {'{first}'} · {'{city}'}</span>
          <textarea id="bc-body" name="body" rows={12} value={v.body} onChange={set('body')} className={field} required />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-[14px] font-medium">Button text<input id="bc-cta" name="ctaLabel" value={v.ctaLabel} onChange={set('ctaLabel')} className={field} /></label>
          <label className="block text-[14px] font-medium">Button link<input id="bc-href" name="ctaHref" value={v.ctaHref} onChange={set('ctaHref')} className={field} /></label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-[14px] font-medium">
            Who
            <select id="bc-aud" name="audience" className={field} value={audience} onChange={(e) => setAudience(e.target.value)}>
              <option value="all">Everyone subscribed</option>
              <option value="members">Members only</option>
              <option value="waitlist">Platform waitlist</option>
            </select>
          </label>
          <label className="block text-[14px] font-medium">
            City (optional)
            <select id="bc-city" name="city" value={v.city} onChange={set('city')} className={field}>
              <option value="">All cities</option>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>

        <div className="border-t border-ink/15 pt-5">
          <p className="text-[14px] font-medium">1. Send yourself a test</p>
          <div className="mt-2 flex gap-2">
            <input id="bc-test" name="testEmail" type="email" placeholder="you@byoc.global" className={`${field} mt-0`} />
            <button name="mode" value="test" className="shrink-0 rounded-full border border-ink/30 px-5 text-[14px] font-medium hover:border-ink">Send test</button>
          </div>
          <p className="mt-6 text-[14px] font-medium">
            2. Send to {reach === null ? 'the audience' : <span className="text-cherry">{reach.toLocaleString('en-US')} {reach === 1 ? 'person' : 'people'}</span>}
          </p>
          <label className="mt-3 block text-[13px] text-ink/60">
            Send later (your time, optional)
            <input id="bc-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={`${field} mt-1`} />
          </label>
          <input type="hidden" name="sendAt" value={sendAtIso} />
          <div className="mt-3 flex gap-2">
            <input id="bc-confirm" name="confirm" placeholder="Type SEND to confirm" className={`${field} mt-0`} autoComplete="off" />
            <button name="mode" value="send" className="shrink-0 rounded-full bg-ink px-5 text-[14px] font-medium text-paper hover:bg-cherry">{when ? 'Schedule' : 'Send now'}</button>
          </div>
        </div>
      </form>

      <div>
        <p className="text-[14px] font-medium text-ink/60">Preview (as Ayesha in {v.city || 'Riyadh'} would see it)</p>
        <iframe title="Email preview" srcDoc={html} className="mt-2 h-[900px] w-full border border-ink/15 bg-white" />
      </div>
    </div>
  );
}
