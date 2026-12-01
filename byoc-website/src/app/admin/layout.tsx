import type { Metadata } from 'next';
import Link from 'next/link';
import { isAdmin } from '@/lib/admin';

export const metadata: Metadata = { title: 'Desk', robots: { index: false, follow: false } };

const tabs = [
  { href: '/admin', label: 'Requests' },
  { href: '/admin/matches', label: 'Matches' },
  { href: '/admin/broadcast', label: 'Send an email' },
  { href: '/admin/contacts', label: 'Contacts' },
  { href: '/admin/qr', label: 'QR codes' },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const authed = await isAdmin();
  return (
    <div className="-mt-16 min-h-screen bg-bg pt-16">
      {authed && (
        <div className="bg-ink text-paper">
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-end justify-between gap-6 px-4 pb-5 pt-8 sm:px-6 lg:px-10">
            <div>
              <p className="text-[13px] text-paper/50">BYOC · Buy your own coffee</p>
              <p className="font-cond text-[56px] leading-[0.85] text-paper">
                Desk<span className="text-cherry">.</span>
              </p>
            </div>
            <nav className="flex flex-wrap items-center gap-1">
              {tabs.map((t) => (
                <Link key={t.href} href={t.href} className="rounded-full px-4 py-2 text-[14px] font-medium text-paper/75 transition-colors hover:bg-paper/10 hover:text-paper">
                  {t.label}
                </Link>
              ))}
              <form action="/api/admin/logout" method="post">
                <button className="ml-2 rounded-full border border-paper/25 px-4 py-2 text-[14px] text-paper/70 hover:border-paper hover:text-paper">Sign out</button>
              </form>
            </nav>
          </div>
        </div>
      )}
      <div className="mx-auto max-w-[1200px] px-4 pb-24 pt-10 sm:px-6 lg:px-10">{children}</div>
    </div>
  );
}
