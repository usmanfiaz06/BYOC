/** Client helper for the waitlist and "coffee near you" forms. Throws a readable message on failure. */
export async function postSignup(body: { kind: 'waitlist' | 'newsletter'; email: string; name?: string; city?: string }) {
  const r = await fetch('/api/waitlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.message || 'Something went wrong. Please try again.');
}
