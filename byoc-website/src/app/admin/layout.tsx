import type { Metadata } from 'next';
import Link from 'next/link';
import { isAdmin } from '@/lib/admin';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const authed = await isAdmin();
  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-24 pt-10 sm:px-6 lg:px-10">
      {authed && (
        <div className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b border-ink/15 pb-4">
          <div className="flex gap-6 text-[16px] font-medium">
            <Link href="/admin" className="hover:text-cherry">Requests</Link>
            <Link href="/admin/broadcast" className="hover:text-cherry">Send an email</Link>
            <Link href="/admin/contacts" className="hover:text-cherry">Contacts</Link>
            <Link href="/admin/qr" className="hover:text-cherry">QR codes</Link>
          </div>
          <form action="/api/admin/logout" method="post">
            <button className="text-[14px] text-ink/60 hover:text-ink">Sign out</button>
          </form>
        </div>
      )}
      {children}
    </div>
  );
}
