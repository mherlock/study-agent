"use client";
// Grade display shared by practice and the mock exam (design: Practice screen).
import { mk } from "@/lib/i18n/mk";
import type { AnswerResponse } from "@/lib/types";
import { Check, Cross, DocIcon } from "@/components/ui";

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

export function GradeCard({ res, short, points }: { res: AnswerResponse; short: boolean; points?: number }) {
  const rubricTotal = res.rubric?.reduce((s, r) => s + r.points, 0) ?? 1;
  const total = points ?? (short ? rubricTotal : 1);
  const earned = res.score * total;
  const missing = res.rubric?.some((r) => r.earned < r.points);
  return (
    <div className="flex flex-col gap-3 rounded-2xl border-2 border-primary bg-card px-4 py-3.5">
      <div className="flex items-center justify-between">
        <div className="text-[15px] font-semibold">{short ? mk.practice.rubricTitle : mk.practice.resultTitle}</div>
        <div className={`text-[22px] font-bold ${res.score >= 0.5 ? "text-primary" : "text-weak-ink"}`}>
          {fmt(earned)}<span className="text-sm font-medium text-muted"> / {fmt(total)}</span>
        </div>
      </div>
      {res.rubric?.map((r, i) => (
        <div key={i} className="flex items-start gap-2.5 text-sm leading-[1.4]">
          {r.earned >= r.points ? <Check /> : <Cross />}
          <span>{r.criterion}{r.earned > 0 && r.earned < r.points ? ` (${fmt(r.earned)}/${fmt(r.points)})` : ""}</span>
        </div>
      ))}
      {!short && (
        <div className="flex items-start gap-2.5 text-sm leading-[1.4]">
          {res.score >= 1 ? <Check /> : <Cross />}
          <span>{res.score >= 1 ? mk.practice.correct : mk.practice.wrong(res.correctAnswer)}</span>
        </div>
      )}
      {short && res.feedback && (missing || res.score < 1) && (
        <div className="rounded-[10px] bg-weak-soft px-3 py-2.5 text-sm leading-[1.45] text-weak-deep">{res.feedback}</div>
      )}
      {res.citations.length > 0 ? res.citations.slice(0, 1).map((c, i) => (
        <div key={i} className="flex flex-col gap-1 text-[13px] text-ink2">
          <div className="flex items-center gap-2"><DocIcon /><span className="text-primary underline">{mk.practice.source(c.source, c.page)}</span></div>
          <p className="m-0 border-l-2 border-line pl-2.5 text-[13px] leading-[1.45] text-muted">„{c.quote}“</p>
        </div>
      )) : <div className="text-[13px] text-weak-ink">{mk.practice.unverified}</div>}
    </div>
  );
}
