import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Unsubscribe', robots: { index: false, follow: false } };

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { t, done } = await searchParams;
  return (
    <div className="mx-auto max-w-[1600px] px-4 pb-28 pt-16 sm:px-6 sm:pt-24 lg:px-10">
      {done ? (
        <>
          <h1 className="font-display text-[clamp(48px,8vw,120px)] font-medium text-ink display-tight">You’re unsubscribed.</h1>
          <p className="mt-8 max-w-[44ch] text-[19px] leading-[1.6] text-ink/75">You won’t get any more emails from BYOC. If that was a mistake, request an invite again and we’ll add you back.</p>
        </>
      ) : (
        <>
          <h1 className="font-display text-[clamp(48px,8vw,120px)] font-medium text-ink display-tight">Stop BYOC emails?</h1>
          <p className="mt-8 max-w-[44ch] text-[19px] leading-[1.6] text-ink/75">You’ll stop hearing about coffees in your city and the platform launch.</p>
          <form action="/api/unsubscribe?redirect=1" method="post" className="mt-10">
            <input type="hidden" name="t" value={t ?? ''} />
            <button type="submit" className="rounded-full bg-ink px-7 py-3.5 text-[16px] font-medium text-paper transition-colors hover:bg-cherry">
              Unsubscribe
            </button>
          </form>
        </>
      )}
    </div>
  );
}
