"use client";
// Sign-in / sign-up screen, and the slim account bar shown above the student screens.
import Link from "next/link";
import { useState } from "react";
import { api, auth } from "@/lib/client";
import { mk } from "@/lib/i18n/mk";
import type { AuthUserInfo } from "@/lib/types";
import { Button } from "@/components/ui";

export function Login({ onDone, onGuest }: { onDone: () => void; onGuest?: () => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (password.length < 6) return setErr(mk.auth.short);
    setBusy(true);
    try {
      if (mode === "signup") {
        try {
          await api.signup(email, password);
        } catch (x) {
          setErr(/already|409/i.test(String((x as Error).message)) ? mk.auth.exists : mk.errors.generic);
          return;
        }
      }
      const { error } = await auth().signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error) return setErr(mk.auth.bad);
      onDone();
    } finally {
      setBusy(false);
    }
  };

  const input = "h-12 w-full rounded-xl border border-line2 bg-card px-3 text-[15px] font-medium text-ink";
  return (
    <form onSubmit={submit} className="flex flex-1 flex-col">
      <div className="flex flex-col gap-2">
        <div className="text-[13px] font-semibold uppercase tracking-[0.06em] text-primary">{mk.appName}</div>
        <h1 className="m-0 text-[30px] font-bold leading-[1.15]">{mode === "login" ? mk.auth.title : mk.auth.signup}</h1>
        <p className="m-0 text-[15px] leading-[1.45] text-muted">{mk.auth.intro}</p>
      </div>
      <div className="mt-6 flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">{mk.auth.email}
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">{mk.auth.password}
          <input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required value={password}
            onChange={(e) => setPassword(e.target.value)} className={input} />
        </label>
        {err && <div className="text-sm font-medium text-weak">{err}</div>}
      </div>
      <div className="mt-6 flex flex-col gap-2.5">
        <Button type="submit" disabled={busy}>{busy ? mk.loading : mode === "login" ? mk.auth.login : mk.auth.signup}</Button>
        <button type="button" onClick={() => { setErr(""); setMode(mode === "login" ? "signup" : "login"); }}
          className="cursor-pointer border-0 bg-transparent py-2 text-sm font-semibold text-primary">
          {mode === "login" ? mk.auth.toSignup : mk.auth.toLogin}
        </button>
      </div>
      {onGuest && (
        <div className="mt-auto pt-8">
          <Button type="button" variant="secondary" onClick={onGuest}>{mk.auth.guest}</Button>
        </div>
      )}
    </form>
  );
}

export function AccountBar({ user, onSwitch, onLogout, onLogin }: {
  user: AuthUserInfo | null; onSwitch?: () => void; onLogout: () => void; onLogin: () => void;
}) {
  const link = "cursor-pointer border-0 bg-transparent p-0 text-[13px] font-semibold text-primary";
  return (
    <div className="-mt-8 mb-4 flex items-center justify-between gap-3 text-[13px] text-muted">
      <span className="truncate">{user ? user.email : mk.auth.guestName}</span>
      <span className="flex shrink-0 items-center gap-3">
        {user?.role === "admin" && <Link href="/admin" className={`${link} no-underline`}>{mk.auth.adminLink}</Link>}
        {onSwitch && <button onClick={onSwitch} className={link}>{mk.auth.switchCourse}</button>}
        {user ? <button onClick={onLogout} className={link}>{mk.auth.logout}</button> : <button onClick={onLogin} className={link}>{mk.auth.login}</button>}
      </span>
    </div>
  );
}
