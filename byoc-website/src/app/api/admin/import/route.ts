import { NextResponse, after } from 'next/server';
import { isAdmin } from '@/lib/admin';
import { db, isEmail, upsertContact } from '@/lib/db';
import { continueDrain, journeys } from '@/lib/email/queue';

export const maxDuration = 60;

/** Minimal CSV parser (quotes, commas, newlines inside quotes). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

/**
 * Import contacts from CSV. Recognised columns (any order, case-insensitive):
 * email, name, linkedin, whatsapp, city, gathered_on (YYYY-MM-DD), tags (semicolon-separated).
 * Rows with gathered_on are recorded as attendance; tick "send follow-ups" to queue
 * the thank-you and the one-week nudge for recent gatherings.
 */
export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  const back = (m: string) => NextResponse.redirect(new URL(`/admin/contacts?msg=${encodeURIComponent(m)}`, origin), 303);
  if (!(await isAdmin())) return NextResponse.redirect(new URL('/admin', origin), 303);
  const d = db();
  if (!d) return back('Database not configured.');

  const f = await req.formData();
  const file = f.get('file');
  const text = file && typeof file !== 'string' ? await file.text() : String(f.get('csv') || '');
  const followUps = f.get('followups') === 'on';
  const source = String(f.get('source') || 'import').slice(0, 40);
  const rows = parseCsv(text);
  if (rows.length < 2) return back('Paste a CSV with a header row and at least one person.');

  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const col = (n: string) => head.findIndex((h) => h === n || h.includes(n));
  const ix = { email: col('email'), name: col('name'), linkedin: col('linkedin'), whatsapp: col('whatsapp'), city: col('city'), date: col('gathered_on'), tags: col('tags') };
  if (ix.email < 0) return back('The CSV needs an "email" column.');

  let added = 0, updated = 0, invalid = 0, attended = 0;
  const recentCutoff = Date.now() - 6 * 86400_000;
  for (const r of rows.slice(1)) {
    const get = (i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
    const email = get(ix.email);
    if (!isEmail(email)) { invalid++; continue; }
    const { contact, created } = await upsertContact({
      email,
      name: get(ix.name),
      linkedin: get(ix.linkedin),
      whatsapp: get(ix.whatsapp),
      city: get(ix.city),
      source,
      tags: get(ix.tags).split(';').map((t) => t.trim()).filter(Boolean),
    });
    if (created) added++; else updated++;
    const date = get(ix.date);
    const city = get(ix.city);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && city) {
      const { error } = await d.from('attendance').upsert({ contact_id: contact.id, city, gathered_on: date }, { onConflict: 'contact_id,city,gathered_on', ignoreDuplicates: true });
      if (!error) attended++;
      // Only recent gatherings get follow-ups; old history is recorded quietly.
      if (followUps && new Date(date).getTime() >= recentCutoff) await journeys.attended(contact.id, city, date);
    }
  }
  after(() => continueDrain(new URL(req.url).origin));
  return back(`Imported: ${added} new, ${updated} updated, ${attended} attendance records, ${invalid} skipped (invalid email).`);
}
