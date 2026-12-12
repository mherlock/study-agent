"use client";
// One question: answer it, see the grade, rubric, sources and the mastery change.
import { useState } from "react";
import { api } from "@/lib/client";
import { mk } from "@/lib/i18n/mk";
import type { AnswerResponse, PublicQuestion } from "@/lib/types";
import { Button, Card, ErrorNote, Spinner } from "@/components/ui";

export function QuestionCard({ q, onDone, nextLabel, compact }: { q: PublicQuestion; onDone: (r: AnswerResponse) => void; nextLabel: string; compact?: boolean }) {
  const [answer, setAnswer] = useState("");
  const [res, setRes] = useState<AnswerResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(a: string) {
    setBusy(true);
    setErr("");
    try {
      setRes(await api.answer({ questionId: q.id, answer: a }));
    } catch {
      setErr(mk.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <Card>
        <p className="text-lg leading-snug">{q.prompt}</p>
        {!q.source_chunk_ids.length && <p className="mt-2 text-xs text-weak">{mk.practice.unverified}</p>}
      </Card>
      {q.type === "mcq" ? (
        <div className="space-y-2">
          {q.options!.map((o) => {
            const chosen = answer === o;
            const right = res && o === res.correctAnswer;
            const wrong = res && chosen && !right;
            return (
              <button key={o} disabled={!!res || busy} onClick={() => { setAnswer(o); submit(o); }}
                className={`min-h-11 w-full rounded-xl border px-4 py-3 text-left ${right ? "border-primary bg-primary/10" : wrong ? "border-weak bg-weak/10" : chosen ? "border-primary" : "border-black/10 bg-card"}`}>
                {o}
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <label className="block text-sm font-medium" htmlFor={`a-${q.id}`}>{mk.practice.yourAnswer}</label>
          <textarea id={`a-${q.id}`} value={answer} onChange={(e) => setAnswer(e.target.value)} disabled={!!res || busy} rows={5}
            placeholder={mk.practice.placeholder} className="w-full rounded-xl border border-black/10 bg-card p-3" />
          {!res && <Button disabled={busy || answer.trim().length < 2} onClick={() => submit(answer)}>{mk.practice.submit}</Button>}
        </>
      )}
      {busy && <Spinner label={mk.grading} />}
      {err && <ErrorNote text={err} />}
      {res && <Feedback res={res} short={q.type === "short"} compact={compact} />}
      {res && <Button onClick={() => onDone(res)}>{nextLabel}</Button>}
    </div>
  );
}

export function Feedback({ res, short, compact }: { res: AnswerResponse; short: boolean; compact?: boolean }) {
  const [disputed, setDisputed] = useState(false);
  const pct = Math.round(res.score * 100);
  const title = res.score >= 0.99 ? mk.practice.correct : res.score <= 0.01 ? mk.practice.wrong : mk.practice.partly(pct);
  return (
    <Card className="space-y-3">
      <p className={`text-lg font-semibold ${res.score >= 0.5 ? "text-primary" : "text-weak"}`}>{title}</p>
      {short && <p className="text-sm">{res.feedback}</p>}
      {res.rubric && (
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-ink/50">{mk.practice.rubric}</p>
          <ul className="mt-1 space-y-1 text-sm">
            {res.rubric.map((r, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span>{r.criterion}</span>
                <span className={r.earned >= r.points ? "text-primary" : "text-weak"}>{r.earned}/{r.points}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {(short || res.score < 1) && !compact && (
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-ink/50">{mk.practice.model}</p>
          <p className="text-sm">{res.correctAnswer}</p>
        </div>
      )}
      {res.citations.length > 0 ? res.citations.map((c, i) => (
        <blockquote key={i} className="rounded-lg bg-ground p-3 text-sm">
          <p>„{c.quote}“</p>
          <p className="mt-1 text-xs text-ink/60">{mk.practice.source}: {c.source}{c.page ? `, ${mk.practice.page(c.page)}` : ""}</p>
        </blockquote>
      )) : <p className="text-xs text-weak">{mk.practice.unverified}</p>}
      {!compact && <p className="text-sm text-ink/70">{mk.practice.mastery(mk.mastery(res.mastery.before), mk.mastery(res.mastery.after))}</p>}
      {short && (
        <button className="text-sm text-ink/60 underline" disabled={disputed} onClick={() => setDisputed(true)}>
          {disputed ? mk.practice.disputed : mk.practice.dispute}
        </button>
      )}
    </Card>
  );
}
