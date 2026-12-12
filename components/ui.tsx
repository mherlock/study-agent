"use client";
// Building blocks matching the approved design canvas (390px phone screens).
import type { ButtonHTMLAttributes, ReactNode } from "react";

// Page width. Phones: the 390px design, up to 640px on tablets. At lg (1024px+):
// wide = up to 1200px for two-column screens, test = one 760px column, card = a centred 560px card.
export function Page({ size = "phone", children }: { size?: "phone" | "wide" | "test" | "card"; children: ReactNode }) {
  const lg = {
    phone: "",
    wide: "lg:max-w-[1200px] lg:px-10 lg:pb-12 lg:pt-8",
    test: "lg:max-w-[840px] lg:px-10 lg:pb-12 lg:pt-8",
    card: "lg:my-10 lg:max-w-[560px] lg:grow-0 lg:rounded-2xl lg:border lg:border-line lg:bg-card lg:px-8 lg:py-8",
  }[size];
  return <div className={`mx-auto flex w-full max-w-[430px] grow flex-col px-5 pb-7 pt-12 md:max-w-[640px] ${lg}`}>{children}</div>;
}

type Variant = "primary" | "secondary" | "dark";
export function Button({ variant = "primary", className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const v = {
    primary: "bg-primary text-white border-0",
    secondary: "bg-card text-ink border border-line2",
    dark: "bg-ink text-white border-0",
  }[variant];
  return <button {...p} className={`flex h-[54px] w-full cursor-pointer items-center justify-center rounded-[14px] px-4 text-base font-semibold transition active:scale-[.99] disabled:cursor-default disabled:opacity-50 ${v} ${className}`} />;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-card px-4 py-3.5 ${className}`}>{children}</div>;
}

export function TopBar({ title, right, onBack, backLabel = "Назад" }: { title: string; right?: ReactNode; onBack: () => void; backLabel?: string }) {
  return (
    <div className="flex items-center justify-between">
      <button onClick={onBack} aria-label={backLabel} className="-ml-2.5 flex h-11 w-11 cursor-pointer items-center justify-center text-ink">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </button>
      <div className="truncate px-2 text-sm font-semibold">{title}</div>
      <div className="w-11 text-right text-sm text-muted tabular-nums">{right}</div>
    </div>
  );
}

export function BigHeader({ eyebrow, title, num, numLabel }: { eyebrow: string; title: string; num?: number; numLabel?: string }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="flex flex-col gap-1">
        <div className="text-[13px] text-muted">{eyebrow}</div>
        <h1 className="m-0 text-[26px] font-bold leading-[1.15]">{title}</h1>
      </div>
      {num !== undefined && (
        <div className="flex shrink-0 flex-col items-end">
          <div className="text-[30px] font-bold leading-none text-primary">{num}</div>
          <div className="text-xs text-muted">{numLabel}</div>
        </div>
      )}
    </div>
  );
}

export function Chip({ children, tone = "gray" }: { children: ReactNode; tone?: "gray" | "blue" }) {
  return <span className={`rounded-full px-2.5 py-[5px] text-xs font-semibold ${tone === "blue" ? "bg-primary-soft text-primary-ink" : "bg-chip text-ink2"}`}>{children}</span>;
}

export function Option({ letter, text, selected, state, onClick, disabled }: {
  letter: string; text: string; selected: boolean; state?: "right" | "wrong"; onClick: () => void; disabled?: boolean;
}) {
  const border = state === "right" ? "border-2 border-primary" : state === "wrong" ? "border-2 border-weak" : selected ? "border-2 border-primary" : "border border-line";
  const dot = state === "right" || (selected && !state) ? "bg-primary text-white" : state === "wrong" ? "bg-weak text-white" : "bg-[#EFEDE6] text-ink2";
  return (
    <button onClick={onClick} disabled={disabled} className={`flex min-h-[58px] w-full cursor-pointer items-center gap-3.5 rounded-[14px] bg-card px-3.5 py-2.5 text-left text-ink ${border}`}>
      <span className={`flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg text-sm font-semibold ${dot}`}>{letter}</span>
      <span className="text-base font-medium"><Rich text={text} /></span>
    </button>
  );
}

export const LETTERS = ["А", "Б", "В", "Г", "Д", "Ѓ"];

export function Grow() {
  return <div className="grow" />;
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 py-6 text-sm text-muted" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      {label}
    </div>
  );
}

export function ErrorNote({ text }: { text: string }) {
  return <p className="rounded-xl bg-weak-soft p-3 text-sm text-weak-deep" role="alert">{text}</p>;
}

export const Check = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#2743C4" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Исполнето" className="shrink-0"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
export const Cross = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#A3440F" strokeWidth="2.4" strokeLinecap="round" role="img" aria-label="Недостасува" className="shrink-0"><path d="M6 6l12 12M18 6L6 18" /></svg>
);
export const DocIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0"><path d="M4 5h11l5 5v9a1 1 0 0 1-1 1H4z" /><path d="M15 5v5h5" /></svg>
);

// Question text with [[img:URL]] tokens (images from the course material) shown as pictures.
export function Rich({ text }: { text: string }) {
  const parts = text.split(/\[\[img:([^\]]+)\]\]/);
  return <>{parts.map((p, i) => i % 2
    // eslint-disable-next-line @next/next/no-img-element
    ? <img key={i} src={p} alt="" className="my-2 block h-auto max-w-full rounded-lg border border-line" />
    : p)}</>;
}
