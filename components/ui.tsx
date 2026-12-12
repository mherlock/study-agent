"use client";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Button({ variant = "primary", className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "weak" }) {
  const v = {
    primary: "bg-primary text-white disabled:opacity-50",
    weak: "bg-weak text-white disabled:opacity-50",
    ghost: "bg-card text-ink border border-black/10",
  }[variant];
  return <button {...p} className={`min-h-11 w-full rounded-xl px-4 py-3 text-base font-medium transition active:scale-[.99] ${v} ${className}`} />;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-card p-4 shadow-[0_1px_2px_rgba(0,0,0,.06)] ${className}`}>{children}</div>;
}

export function Header({ title, sub, onBack }: { title: string; sub?: string; onBack?: () => void }) {
  return (
    <header className="mb-4">
      {onBack && (
        <button onClick={onBack} className="mb-2 text-sm text-primary" aria-label="Назад">← Назад</button>
      )}
      <h1 className="text-2xl font-semibold leading-tight">{title}</h1>
      {sub && <p className="mt-1 text-sm text-ink/70">{sub}</p>}
    </header>
  );
}

export function MasteryBar({ name, score, weight }: { name: string; score: number; weight?: number }) {
  const pct = Math.round(score * 100);
  const weak = score < 0.5;
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span>{name}{weight !== undefined && <span className="text-ink/50"> · {Math.round(weight * 100)}% од испитот</span>}</span>
        <span className={`font-semibold ${weak ? "text-weak" : "text-primary"}`}>{pct}%</span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-black/10">
        <div className={`h-2 rounded-full ${weak ? "bg-weak" : "bg-primary"}`} style={{ width: `${Math.max(3, pct)}%` }} />
      </div>
    </div>
  );
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 py-6 text-sm text-ink/70" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      {label}
    </div>
  );
}

export function ErrorNote({ text }: { text: string }) {
  return <p className="rounded-xl bg-weak/10 p-3 text-sm text-weak" role="alert">{text}</p>;
}
