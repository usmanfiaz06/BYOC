import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

const COOKIE = 'byoc_admin';
const MAX_AGE = 60 * 60 * 24 * 14; // two weeks

function sign(value: string) {
  return createHmac('sha256', process.env.ADMIN_PASSWORD || '').update(value).digest('hex');
}

/** Admin is one shared password (ADMIN_PASSWORD), stored as a signed, httpOnly cookie. */
export function passwordMatches(input: string) {
  const real = process.env.ADMIN_PASSWORD || '';
  if (real.length < 10) return false; // refuse weak or missing passwords
  const a = Buffer.from(sign(input));
  const b = Buffer.from(sign(real));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function sessionCookie() {
  const issued = String(Date.now());
  return { name: COOKIE, value: `${issued}.${sign(issued)}`, maxAge: MAX_AGE };
}

export async function isAdmin() {
  const v = (await cookies()).get(COOKIE)?.value; // read first so admin pages always render per request
  if (!process.env.ADMIN_PASSWORD) return false;
  if (!v) return false;
  const [issued, mac] = v.split('.');
  if (!issued || !mac || Date.now() - Number(issued) > MAX_AGE * 1000) return false;
  const expected = sign(issued);
  return mac.length === expected.length && timingSafeEqual(Buffer.from(mac), Buffer.from(expected));
}

export const ADMIN_COOKIE = COOKIE;
