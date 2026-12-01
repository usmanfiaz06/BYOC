import { isAdmin } from '@/lib/admin';
import { db } from '@/lib/db';
import Login from '../Login';

type Search = Promise<Record<string, string | undefined>>;
interface Side { id: string; name: string | null; email: string; city: string | null }
interface Row {
  id: string; score: number; reason: string | null; mutual: boolean; same_city: boolean; status: string;
  a_yes: boolean | null; b_yes: boolean | null; created_at: string;
  a: Side; b: Side;
}

/** «word» from the matcher becomes a highlight. */
function Reason({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <>
      {text.split(/(«[^»]*»)/).map((part, i) =>
        part.startsWith('«') ? <mark key={i} className="bg-cherry/15 px-0.5 text-ink">{part.slice(1, -1)}</mark> : <span key={i}>{part}</span>,
      )}
    </>
  );
}

const label = (s: Side) => s.name || s.email;

export default async function Matches({ searchParams }: { searchParams: Search }) {
  const { msg } = await searchParams;
  if (!(await isAdmin())) return <Login msg={msg} />;
  const d = db();
  let open: Row[] = [];
  let recent: Row[] = [];
  const meets = new Map<string, string>();
  if (d) {
    const cols = 'id,score,reason,mutual,same_city,status,a_yes,b_yes,created_at,a:contacts!introductions_a_contact_fkey(id,name,email,city),b:contacts!introductions_b_contact_fkey(id,name,email,city)';
    const [o, r] = await Promise.all([
      d.from('introductions').select(cols).eq('status', 'suggested').order('score', { ascending: false }).limit(60),
      d.from('introductions').select(cols).neq('status', 'suggested').order('created_at', { ascending: false }).limit(30),
    ]);
    open = (o.data as unknown as Row[]) ?? [];
    recent = (r.data as unknown as Row[]) ?? [];
    const ids = [...new Set(open.map((m) => m.a.id))];
    if (ids.length) {
      const { data } = await d.from('applications').select('contact_id,meet,created_at').in('contact_id', ids).order('created_at', { ascending: false });
      for (const a of data ?? []) if (!meets.has(a.contact_id)) meets.set(a.contact_id, a.meet ?? '');
    }
  }

  return (
    <div>
      {msg && <p className="mb-6 bg-ink px-4 py-3 text-[15px] text-paper">{msg}</p>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[40px] font-medium display-tight">Matches · {open.length}</h1>
          <p className="mt-2 max-w-[62ch] text-[15px] text-ink/65">
            Who each member wants to meet, matched against what others can help with and are building. “Ask both” emails each person separately; names are shared only if both say yes.
          </p>
        </div>
        <form action="/api/admin/matches" method="post">
          <button name="action" value="suggest" className="rounded-full bg-ink px-5 py-2.5 text-[14px] font-medium text-paper hover:bg-cherry">Find new matches</button>
        </form>
      </div>

      {open.length === 0 && <p className="mt-10 text-[15px] text-ink/60">No suggestions right now. New members are matched automatically when you approve them.</p>}

      <ul className="mt-8 space-y-px bg-ink/15">
        {open.map((m) => (
          <li key={m.id} className="grid gap-5 bg-paper p-5 lg:grid-cols-[1fr_1fr_auto] lg:items-start">
            <div>
              <p className="text-[12px] uppercase tracking-wide text-ink/45">Looking</p>
              <p className="mt-1 text-[16px] font-medium">{label(m.a)} {m.a.city && <span className="font-normal text-ink/50">· {m.a.city}</span>}</p>
              <p className="mt-1 text-[14px] leading-relaxed text-ink/70">“{meets.get(m.a.id)}”</p>
            </div>
            <div>
              <p className="text-[12px] uppercase tracking-wide text-ink/45">Can help</p>
              <p className="mt-1 text-[16px] font-medium">{label(m.b)} {m.b.city && <span className="font-normal text-ink/50">· {m.b.city}</span>}</p>
              <p className="mt-1 text-[14px] leading-relaxed text-ink/70"><Reason text={m.reason} /></p>
              <p className="mt-2 flex flex-wrap gap-2 text-[12px]">
                <span className="rounded-full border border-ink/20 px-2 py-0.5">fit {Math.round(Math.min(1, m.score) * 100)}</span>
                {m.mutual && <span className="rounded-full bg-cherry px-2 py-0.5 text-paper">both ways</span>}
                {m.same_city && <span className="rounded-full border border-ink/20 px-2 py-0.5">same city</span>}
              </p>
            </div>
            <form action="/api/admin/matches" method="post" className="flex gap-2 lg:flex-col">
              <input type="hidden" name="id" value={m.id} />
              <button name="action" value="ask" className="rounded-full bg-ink px-4 py-2 text-[14px] font-medium text-paper hover:bg-cherry">Ask both</button>
              <button name="action" value="dismiss" className="rounded-full border border-ink/25 px-4 py-2 text-[14px] hover:border-ink">Dismiss</button>
            </form>
          </li>
        ))}
      </ul>

      {recent.length > 0 && (
        <>
          <h2 className="mt-16 font-display text-[28px] font-medium">Recent</h2>
          <ul className="mt-4 divide-y divide-ink/10 text-[14px]">
            {recent.map((m) => (
              <li key={m.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                <span>{label(m.a)} ↔ {label(m.b)}</span>
                <span className="text-ink/60">
                  {m.status === 'asked' ? `waiting · ${[m.a_yes && 'first said yes', m.b_yes && 'second said yes'].filter(Boolean).join(', ') || 'no answers yet'}` : m.status}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
