import { NextResponse } from 'next/server';
import { passwordMatches, sessionCookie } from '@/lib/admin';
import { rateLimited } from '@/lib/forms';

export async function POST(req: Request) {
  const url = new URL(req.url);
  if (rateLimited(req, 6, 15 * 60_000)) return NextResponse.redirect(new URL('/admin?msg=Too+many+attempts.+Wait+15+minutes.', url.origin), 303);
  const f = await req.formData().catch(() => null);
  const pw = (f?.get('password') as string) || '';
  if (!passwordMatches(pw)) return NextResponse.redirect(new URL('/admin?msg=Wrong+password.', url.origin), 303);
  const res = NextResponse.redirect(new URL('/admin', url.origin), 303);
  const c = sessionCookie();
  res.cookies.set(c.name, c.value, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: c.maxAge });
  return res;
}
