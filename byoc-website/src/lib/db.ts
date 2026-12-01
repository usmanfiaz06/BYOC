import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null | undefined;

/**
 * Server-only database client (service role). Returns null when the database
 * isn't configured yet, so the site keeps working and forms degrade gracefully.
 */
export function db(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  client = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return client;
}

export interface ContactInput {
  email: string;
  name?: string;
  linkedin?: string;
  whatsapp?: string;
  city?: string;
  source: string;
  on_waitlist?: boolean;
  tags?: string[];
}

export const normEmail = (e: string) => e.trim().toLowerCase();
export const isEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

/**
 * Create or update a contact by email. Never re-subscribes someone who opted
 * out, and never overwrites known details with blanks.
 */
export async function upsertContact(input: ContactInput) {
  const d = db();
  if (!d) throw new Error('Database not configured');
  const email = normEmail(input.email);
  const { data: existing, error: selErr } = await d.from('contacts').select('*').eq('email', email).maybeSingle();
  if (selErr) throw selErr;

  if (!existing) {
    const { data, error } = await d
      .from('contacts')
      .insert({
        email,
        name: input.name || null,
        linkedin: input.linkedin || null,
        whatsapp: input.whatsapp || null,
        city: input.city || null,
        source: input.source,
        on_waitlist: !!input.on_waitlist,
        tags: input.tags ?? [],
      })
      .select('*')
      .single();
    if (error) throw error;
    return { contact: data, created: true };
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const k of ['name', 'linkedin', 'whatsapp', 'city'] as const) if (input[k]) patch[k] = input[k];
  if (input.on_waitlist) patch.on_waitlist = true;
  if (input.tags?.length) patch.tags = Array.from(new Set([...(existing.tags ?? []), ...input.tags]));
  const { data, error } = await d.from('contacts').update(patch).eq('id', existing.id).select('*').single();
  if (error) throw error;
  return { contact: data, created: false };
}
