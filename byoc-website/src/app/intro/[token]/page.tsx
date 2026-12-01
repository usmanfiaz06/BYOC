import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Introduction', robots: { index: false, follow: false } };

const copy: Record<string, { h: string; p: string }> = {
  waiting: { h: 'Thank you. We’ve noted your yes.', p: 'We’ve asked the other member too. If they also say yes, you’ll both get an email with each other’s details.' },
  introduced: { h: 'You’re introduced.', p: 'You both said yes. Check your inbox for their details, and send the first message this week.' },
  declined: { h: 'No problem.', p: 'Nothing happens and nobody is told. Thanks for letting us know.' },
  closed: { h: 'This introduction has closed.', p: 'It’s no longer open, so nothing more will happen with it.' },
  invalid: { h: 'This link doesn’t work.', p: 'It may have been copied incompletely. Reply to the email and we’ll sort it out.' },
};

/** Confirm page for a double opt-in introduction. Opening the link never answers for you; the buttons do. */
export default async function IntroPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { token } = await params;
  const { r } = await searchParams;
  const done = r ? copy[r] ?? copy.invalid : null;
  return (
    <div className="mx-auto max-w-[1600px] px-4 pb-28 pt-16 sm:px-6 sm:pt-24 lg:px-10">
      {done ? (
        <>
          <h1 className="font-display text-[clamp(44px,7vw,110px)] font-medium text-ink display-tight">{done.h}</h1>
          <p className="mt-8 max-w-[46ch] text-[19px] leading-[1.6] text-ink/75">{done.p}</p>
        </>
      ) : (
        <>
          <h1 className="font-display text-[clamp(44px,7vw,110px)] font-medium text-ink display-tight">Would you like the introduction?</h1>
          <p className="mt-8 max-w-[46ch] text-[19px] leading-[1.6] text-ink/75">
            Names and details are shared only if you both say yes. If you say no, nobody is told.
          </p>
          <form action="/api/intro" method="post" className="mt-10 flex flex-wrap gap-3">
            <input type="hidden" name="t" value={token} />
            <button name="reply" value="yes" className="rounded-full bg-ink px-7 py-3.5 text-[16px] font-medium text-paper transition-colors hover:bg-cherry">Yes, introduce us</button>
            <button name="reply" value="no" className="rounded-full border border-ink/30 px-7 py-3.5 text-[16px] font-medium text-ink hover:border-ink">Not now</button>
          </form>
        </>
      )}
    </div>
  );
}
