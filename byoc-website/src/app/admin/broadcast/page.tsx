import { isAdmin } from '@/lib/admin';
import { cities } from '@/data/cities';
import Login from '../Login';
import Composer from './Composer';

export default async function BroadcastPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { msg } = await searchParams;
  if (!(await isAdmin())) return <Login />;
  return (
    <div>
      <h1 className="font-display text-[40px] font-medium display-tight">Send an email</h1>
      <p className="mt-3 max-w-[60ch] text-[16px] text-ink/70">Everyone gets a personal copy with their own unsubscribe link. People who unsubscribed or bounced are skipped automatically.</p>
      {msg && <p className="mt-6 bg-ink px-4 py-3 text-[15px] text-paper">{msg}</p>}
      <div className="mt-10">
        <Composer cities={cities.map((c) => c.name)} />
      </div>
    </div>
  );
}
