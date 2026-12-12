"use client";
// Grade display shared by practice and the mock exam (design: Practice screen).
import { mk } from "@/lib/i18n/mk";
import { useState } from "react";
import type { AnswerResponse, Citation } from "@/lib/types";
import { Check, Cross, DocIcon } from "@/components/ui";

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

// Verdict first (correct / incorrect, the correct answer, where to check it in the materials).
// The rubric breakdown from the AI grader shows only when the student asks for it ("Провери оценување").
export function GradeCard({ res, points, details }: { res: AnswerResponse; points?: number; details?: boolean }) {
  const rubricTotal = res.rubric?.reduce((s, r) => s + r.points, 0) ?? 1;
  const total = points ?? (res.rubric ? rubricTotal : 1);
  const earned = res.score * total;
  const ok = res.score >= 0.5;
  const tone = ok ? "text-primary" : "text-weak-ink";
  return (
    <div className={`flex flex-col gap-3 rounded-2xl border-2 bg-card px-4 py-3.5 ${ok ? "border-primary" : "border-weak"}`}>
      <div className="flex items-center justify-between">
        <div className={`flex items-center gap-2 text-[17px] font-bold ${tone}`}>{ok ? <Check /> : <Cross />}{mk.practice.verdict(res.score)}</div>
        {(res.rubric || points) && (
          <div className={`text-[22px] font-bold ${tone}`}>{fmt(earned)}<span className="text-sm font-medium text-muted"> / {fmt(total)} {mk.practice.pointsWord}</span></div>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <div className="text-xs font-semibold text-muted">{mk.practice.correctAnswer}</div>
        <div className="whitespace-pre-line text-sm leading-[1.45] text-ink">{res.correctAnswer}</div>
      </div>
      {res.citations.length > 0 ? <SourceBlock c={res.citations[0]} /> : <div className="text-[13px] text-weak-ink">{mk.practice.unverified}</div>}
      {details && res.rubric && (
        <div className="flex flex-col gap-2.5 border-t border-line pt-3">
          <div className="text-[15px] font-semibold">{mk.practice.rubricTitle}</div>
          {res.rubric.map((r, i) => (
            <div key={i} className="flex items-start gap-2.5 text-sm leading-[1.4]">
              {r.earned >= r.points ? <Check /> : <Cross />}
              <span>{r.criterion} <span className="tabular-nums text-muted">({fmt(r.earned)}/{fmt(r.points)})</span></span>
            </div>
          ))}
          {res.feedback && (
            <div className="rounded-[10px] bg-weak-soft px-3 py-2.5 text-sm leading-[1.45] text-weak-deep">
              <div className="pb-1 text-xs font-semibold">{mk.practice.aiFeedback}</div>{res.feedback}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Where to check the answer. A source with a web address opens it (at the page for PDFs);
// otherwise the source name is plain text and the button shows the whole cited passage.
function SourceBlock({ c }: { c: Citation }) {
  const [open, setOpen] = useState(false);
  const url = /^https?:\/\//.test(c.source) ? c.source + (c.page ? `#page=${c.page}` : "") : null;
  const label = mk.practice.source(url ? c.source.split("/").pop()! : c.source, c.page);
  return (
    <div className="flex flex-col gap-1.5 text-[13px] text-ink2">
      <div className="text-xs font-semibold text-muted">{mk.practice.whereFrom}</div>
      <div className="flex items-start gap-2"><DocIcon />
        {url ? <a href={url} target="_blank" rel="noreferrer" className="text-primary underline">{label}</a> : <span className="text-ink2">{label}</span>}
      </div>
      <p className="m-0 whitespace-pre-line border-l-2 border-line pl-2.5 text-[13px] leading-[1.45] text-muted">{open && c.full ? c.full : `„${c.quote}“`}</p>
      {c.full && c.full.length > c.quote.length && (
        <button type="button" onClick={() => setOpen(!open)} className="cursor-pointer self-start py-1 text-[13px] font-semibold text-primary underline">
          {open ? mk.practice.hideSource : mk.practice.showSource}
        </button>
      )}
    </div>
  );
}
