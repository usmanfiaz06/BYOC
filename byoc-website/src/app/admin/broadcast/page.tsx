import { isAdmin } from '@/lib/admin';
import { cities } from '@/data/cities';
import { db } from '@/lib/db';
import Login from '../Login';
import Composer from './Composer';

const isFuture = (iso?: string | null) => !!iso && new Date(iso).getTime() > Date.now();

export default async function BroadcastPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { msg } = await searchParams;
  if (!(await isAdmin())) return <Login />;
  const d = db();
  type Row = { id: string; subject: string; recipients: number; created_at: string; segment: { audience?: string; city?: string | null; send_at?: string | null } };
  type Stat = { broadcast_id: string; sent: number; waiting: number; failed: number; skipped: number };
  const [{ data: list }, { data: stats }] = d
    ? await Promise.all([d.from('broadcasts').select('id,subject,recipients,created_at,segment').order('created_at', { ascending: false }).limit(20), d.rpc('broadcast_stats')])
    : [{ data: [] as Row[] }, { data: [] as Stat[] }];
  const byId = new Map(((stats as Stat[] | null) ?? []).map((x) => [x.broadcast_id, x]));
  return (
    <div>
      <h1 className="font-display text-[40px] font-medium display-tight">Send an email</h1>
      <p className="mt-3 max-w-[60ch] text-[16px] text-ink/70">Everyone gets a personal copy with their own unsubscribe link. People who unsubscribed or bounced are skipped automatically.</p>
      {msg && <p className="mt-6 bg-ink px-4 py-3 text-[15px] text-paper">{msg}</p>}
      <div className="mt-10">
        <Composer cities={cities.map((c) => c.name)} />
      </div>

      <h2 className="mt-16 font-display text-[28px] font-medium">Sent and scheduled</h2>
      {(!list || list.length === 0) && <p className="mt-3 text-[15px] text-ink/60">Nothing sent yet.</p>}
      <ul className="mt-4 divide-y divide-ink/10 border-y border-ink/10">
        {((list as Row[] | null) ?? []).map((b) => {
          const st = byId.get(b.id);
          const done = Number(st?.sent ?? 0), waiting = Number(st?.waiting ?? 0), failed = Number(st?.failed ?? 0), skipped = Number(st?.skipped ?? 0);
          const total = Math.max(1, b.recipients);
          const later = isFuture(b.segment?.send_at);
          return (
            <li key={b.id} className="grid gap-2 py-4 sm:grid-cols-[1fr_260px] sm:items-center">
              <div>
                <p className="text-[17px] font-medium">{b.subject}</p>
                <p className="text-[13px] text-ink/55">
                  {b.segment?.audience === 'members' ? 'Members' : b.segment?.audience === 'waitlist' ? 'Waitlist' : 'Everyone'}
                  {b.segment?.city ? ` · ${b.segment.city}` : ''} · {b.recipients.toLocaleString('en-US')} people ·{' '}
                  {later ? `scheduled ${new Date(b.segment.send_at!).toUTCString().slice(5, 22)} UTC` : new Date(b.created_at).toUTCString().slice(5, 16)}
                </p>
              </div>
              <div>
                <div className="flex h-2 overflow-hidden bg-ink/10">
                  <span className="bg-cherry" style={{ width: `${(done / total) * 100}%` }} />
                  <span className="bg-ink/30" style={{ width: `${((failed + skipped) / total) * 100}%` }} />
                </div>
                <p className="mt-1 text-[12px] text-ink/60">
                  {done} sent · {waiting} waiting{failed ? ` · ${failed} failed` : ''}{skipped ? ` · ${skipped} skipped` : ''}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
