import { isAdmin } from '@/lib/admin';
import { db } from '@/lib/db';
import { emailConfigured } from '@/lib/email/send';
import Login from './Login';

type Search = Promise<Record<string, string | undefined>>;

function weekAgo() {
  return new Date(Date.now() - 7 * 86400_000).toISOString();
}

function Setup() {
  const items = [
    { ok: !!db(), label: 'Database connected', hint: 'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY' },
    { ok: emailConfigured(), label: 'Sending switched on (Amazon SES)', hint: 'AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, EMAIL_FROM' },
    { ok: !!process.env.CRON_SECRET, label: 'Scheduled follow-ups', hint: 'CRON_SECRET' },
    { ok: !!process.env.SES_WEBHOOK_SECRET, label: 'Bounce protection', hint: 'SES_WEBHOOK_SECRET' },
  ];
  if (items.every((i) => i.ok)) return null;
  return (
    <div className="mb-10 border border-ink/15 bg-paper p-6">
      <p className="text-[16px] font-medium">Setup checklist</p>
      <ul className="mt-3 space-y-1.5 text-[15px]">
        {items.map((i) => (
          <li key={i.label} className={i.ok ? 'text-ink/60' : 'text-ink'}>
            {i.ok ? '✓' : '○'} {i.label} {!i.ok && <span className="text-ink/50">· set {i.hint} in Vercel</span>}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[14px] text-ink/60">Until sending is on, every email is kept in the queue and goes out once it’s switched on.</p>
    </div>
  );
}

export default async function AdminHome({ searchParams }: { searchParams: Search }) {
  const { msg } = await searchParams;
  if (!(await isAdmin())) return <Login msg={msg} />;
  const d = db();

  let pending: { id: string; meet: string; building: string; give: string; city: string; heard_from: string; created_at: string; contacts: { name: string; email: string; linkedin: string; whatsapp: string } }[] = [];
  const counts = { contacts: 0, members: 0, waitlist: 0, queued: 0, sent7: 0, failed: 0 };
  if (d) {
    const since = weekAgo();
    const [p, c, m, w, q, s, f] = await Promise.all([
      d.from('applications').select('id,meet,building,give,city,heard_from,created_at,contacts(name,email,linkedin,whatsapp)').eq('status', 'pending').order('created_at', { ascending: true }).limit(100),
      d.from('contacts').select('id', { count: 'exact', head: true }).eq('status', 'subscribed'),
      d.from('contacts').select('id', { count: 'exact', head: true }).eq('member', true),
      d.from('contacts').select('id', { count: 'exact', head: true }).eq('on_waitlist', true),
      d.from('outbox').select('id', { count: 'exact', head: true }).eq('status', 'queued'),
      d.from('outbox').select('id', { count: 'exact', head: true }).eq('status', 'sent').gte('sent_at', since),
      d.from('outbox').select('id', { count: 'exact', head: true }).eq('status', 'failed'),
    ]);
    pending = (p.data as unknown as typeof pending) ?? [];
    Object.assign(counts, { contacts: c.count ?? 0, members: m.count ?? 0, waitlist: w.count ?? 0, queued: q.count ?? 0, sent7: s.count ?? 0, failed: f.count ?? 0 });
  }

  return (
    <div>
      <Setup />
      {msg && <p className="mb-6 bg-ink px-4 py-3 text-[15px] text-paper">{msg}</p>}
      <dl className="grid grid-cols-2 gap-px bg-ink/15 sm:grid-cols-6">
        {[
          ['Subscribed', counts.contacts],
          ['Members', counts.members],
          ['Waitlist', counts.waitlist],
          ['Queued emails', counts.queued],
          ['Sent this week', counts.sent7],
          ['Failed', counts.failed],
        ].map(([l, v]) => (
          <div key={l} className="bg-bg p-4">
            <dd className="font-display text-[32px] font-medium tabular-nums">{v}</dd>
            <dt className="text-[13px] text-ink/60">{l}</dt>
          </div>
        ))}
      </dl>
      <form action="/api/admin/send-now" method="post" className="mt-4">
        <button className="text-[14px] font-medium text-cherry underline">Send queued emails now</button>
      </form>

      <h1 className="mt-14 font-display text-[40px] font-medium display-tight">Invite requests · {pending.length}</h1>
      {pending.length === 0 && <p className="mt-4 text-[16px] text-ink/60">No requests waiting. New ones appear here as people use the Request an invite form.</p>}
      <ul className="mt-6 space-y-4">
        {pending.map((a) => (
          <li key={a.id} className="border border-ink/15 bg-paper p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <p className="font-display text-[24px] font-medium tracking-[-0.02em]">{a.contacts?.name}</p>
              <p className="text-[14px] text-ink/60">
                {a.city || 'City not given'} · {new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
              </p>
            </div>
            <p className="mt-1 text-[14px] text-ink/70">
              {a.contacts?.email}
              {a.contacts?.whatsapp ? ` · ${a.contacts.whatsapp}` : ''}
              {a.contacts?.linkedin && (
                <>
                  {' · '}
                  <a href={a.contacts.linkedin} target="_blank" rel="noopener noreferrer" className="text-cherry underline">LinkedIn</a>
                </>
              )}
            </p>
            <dl className="mt-4 grid gap-3 text-[15px] sm:grid-cols-3">
              <div><dt className="text-[13px] text-ink/50">Wants to meet</dt><dd>{a.meet || '—'}</dd></div>
              <div><dt className="text-[13px] text-ink/50">Building</dt><dd>{a.building || '—'}</dd></div>
              <div><dt className="text-[13px] text-ink/50">Can help with</dt><dd>{a.give || '—'}</dd></div>
            </dl>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <form action="/api/admin/decide" method="post">
                <input type="hidden" name="id" value={a.id} />
                <button name="action" value="approve" className="rounded-full bg-ink px-5 py-2.5 text-[14px] font-medium text-paper hover:bg-cherry">Approve & send invitation</button>
              </form>
              <form action="/api/admin/decide" method="post" className="flex items-center gap-3">
                <input type="hidden" name="id" value={a.id} />
                <button name="action" value="decline" className="rounded-full border border-ink/30 px-5 py-2.5 text-[14px] font-medium hover:border-ink">Not this round</button>
                <label className="flex items-center gap-1.5 text-[13px] text-ink/60">
                  <input type="checkbox" name="notify" value="no" /> don’t email them
                </label>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
