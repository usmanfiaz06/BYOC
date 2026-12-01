import 'server-only';
import { NextResponse } from 'next/server';

/** Parse a form post sent as JSON or as a regular form. */
export async function readBody(req: Request): Promise<Record<string, string>> {
  const type = req.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    const j = await req.json().catch(() => ({}));
    return Object.fromEntries(Object.entries(j ?? {}).map(([k, v]) => [k, typeof v === 'string' ? v : String(v ?? '')]));
  }
  const f = await req.formData().catch(() => null);
  if (!f) return {};
  return Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : '']));
}

export const clean = (s: string | undefined, max = 500) => (s ?? '').trim().slice(0, max);

export const ok = (body: object = {}) => NextResponse.json({ ok: true, ...body });
export const bad = (message: string, status = 400) => NextResponse.json({ ok: false, message }, { status });

/** Hidden field bots fill in and people don't. A filled honeypot gets a fake success. */
export const isBot = (b: Record<string, string>) => !!b.company_website;

/** Small in-memory limiter per IP (best effort, per server instance). */
const hits = new Map<string, number[]>();
export function rateLimited(req: Request, limit = 8, windowMs = 10 * 60_000) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(ip, list);
  return list.length > limit;
}
