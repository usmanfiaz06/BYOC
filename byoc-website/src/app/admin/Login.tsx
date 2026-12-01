export default function Login({ msg }: { msg?: string }) {
  const configured = !!process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length >= 10;
  return (
    <div className="max-w-[420px]">
      <h1 className="font-display text-[48px] font-medium text-ink display-tight">BYOC admin</h1>
      {!configured ? (
        <p className="mt-6 text-[16px] leading-[1.6] text-ink/75">Admin is not set up yet. Add an ADMIN_PASSWORD (at least 10 characters) in Vercel’s environment variables, then redeploy.</p>
      ) : (
        <form action="/api/admin/login" method="post" className="mt-8 space-y-4">
          <label className="block">
            <span className="text-[14px] font-medium text-ink/70">Password</span>
            <input id="admin-password" name="password" type="password" autoComplete="current-password" required className="mt-2 w-full border-b border-ink/40 bg-transparent py-2 text-[18px] focus:border-ink focus:outline-none" />
          </label>
          <button className="rounded-full bg-ink px-6 py-3 text-[15px] font-medium text-paper">Sign in</button>
          {msg && <p className="text-[14px] text-cherry">{msg}</p>}
        </form>
      )}
    </div>
  );
}
