import { isAdmin } from '@/lib/admin';
import Login from '../Login';
import Maker from './Maker';

export default async function QrPage() {
  if (!(await isAdmin())) return <Login />;
  return (
    <div>
      <h1 className="font-display text-[40px] font-medium display-tight">QR codes</h1>
      <p className="mt-3 max-w-[60ch] text-[16px] text-ink/70">For posters, table cards and slides. Each request made through a code is tagged with where it came from.</p>
      <div className="mt-10"><Maker /></div>
    </div>
  );
}
