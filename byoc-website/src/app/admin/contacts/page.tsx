import { isAdmin } from '@/lib/admin';
import { db } from '@/lib/db';
import Login from '../Login';

export default async function ContactsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { msg } = await searchParams;
  if (!(await isAdmin())) return <Login />;
  const d = db();
  const { data: recent } = d
    ? await d.from('contacts').select('name,email,city,source,status,member,on_waitlist,created_at').order('created_at', { ascending: false }).limit(50)
    : { data: [] };

  return (
    <div>
      <h1 className="font-display text-[40px] font-medium display-tight">Contacts</h1>
      {msg && <p className="mt-6 bg-ink px-4 py-3 text-[15px] text-paper">{msg}</p>}

      <section className="mt-10 border border-ink/15 bg-paper p-6">
        <h2 className="font-display text-[24px] font-medium">Import a list</h2>
        <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.6] text-ink/70">
          Upload a CSV (from Google Sheets: File → Download → CSV). Columns it understands: <b>email</b> (required), name, linkedin, whatsapp, city, gathered_on (YYYY-MM-DD), tags.
          Existing people are updated, never duplicated, and anyone who unsubscribed stays unsubscribed.
        </p>
        <form action="/api/admin/import" method="post" encType="multipart/form-data" className="mt-5 space-y-4">
          <input id="imp-file" type="file" name="file" accept=".csv,text/csv" className="block text-[15px]" />
          <label className="block text-[14px] font-medium">
            Where is this list from?
            <input id="imp-src" name="source" placeholder="e.g. riyadh-2026-09" className="mt-2 w-full max-w-[360px] border border-ink/20 bg-bg px-3 py-2 text-[15px]" />
          </label>
          <label className="flex items-center gap-2 text-[15px]">
            <input id="imp-fu" type="checkbox" name="followups" />
            Send the thank-you and one-week follow-up to people who attended in the last 6 days
          </label>
          <button className="rounded-full bg-ink px-6 py-3 text-[15px] font-medium text-paper hover:bg-cherry">Import</button>
        </form>
      </section>

      <h2 className="mt-12 font-display text-[24px] font-medium">Latest 50</h2>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-[14px]">
          <thead className="text-ink/50">
            <tr><th className="py-2">Name</th><th>Email</th><th>City</th><th>Source</th><th>Status</th><th>Added</th></tr>
          </thead>
          <tbody>
            {(recent ?? []).map((c) => (
              <tr key={c.email} className="border-t border-ink/10">
                <td className="py-2">{c.name || '—'}{c.member ? ' · member' : ''}{c.on_waitlist ? ' · waitlist' : ''}</td>
                <td>{c.email}</td>
                <td>{c.city || '—'}</td>
                <td>{c.source}</td>
                <td>{c.status}</td>
                <td>{new Date(c.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
