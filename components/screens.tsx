"use client";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { mk } from "@/lib/i18n/mk";
import type { CourseResponse, MockExam, Plan, PlanResponse, PublicQuestion, AnswerResponse, Topic } from "@/lib/types";
import { Button, Card, ErrorNote, Header, MasteryBar, Spinner } from "@/components/ui";
import { Feedback, QuestionCard } from "@/components/QuestionCard";

const todayIso = () => new Date().toISOString().slice(0, 10);
const addDays = (iso: string, d: number) => { const x = new Date(iso + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
const daysLeft = (iso: string) => Math.max(0, Math.round((Date.parse(iso) - Date.parse(todayIso())) / 86400000));
const fmtDate = mk.date;

export function Start({ data, onStart }: { data: CourseResponse; onStart: (examDate: string) => void }) {
  const [date, setDate] = useState(data.course.exam_date && data.course.exam_date > todayIso() ? data.course.exam_date : addDays(todayIso(), 21));
  return (
    <div className="space-y-4">
      <Header title={mk.appName} sub={mk.tagline} />
      <p>{mk.course.intro}</p>
      <Card className="space-y-3">
        <p className="text-xs font-medium uppercase tracking-wide text-ink/50">{mk.course.pick}</p>
        <p className="text-lg font-semibold">{data.course.name}</p>
        <label className="block text-sm font-medium" htmlFor="exam">{mk.course.examDate}</label>
        <input id="exam" type="date" min={addDays(todayIso(), 1)} value={date} onChange={(e) => setDate(e.target.value)}
          className="min-h-11 w-full rounded-xl border border-black/10 bg-ground px-3" />
      </Card>
      <Card>
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-ink/50">{mk.course.topics}</p>
        <ul className="space-y-1 text-sm">
          {data.topics.map((t) => (
            <li key={t.id} className="flex justify-between"><span>{t.name}</span><span className="text-ink/60">{Math.round(t.exam_weight * 100)}%</span></li>
          ))}
        </ul>
      </Card>
      <Button disabled={!date} onClick={() => onStart(date)}>{mk.course.start}</Button>
    </div>
  );
}

export function Diagnostic({ courseId, onDone }: { courseId: string; onDone: () => void }) {
  const [qs, setQs] = useState<PublicQuestion[] | null>(null);
  const [i, setI] = useState(0);
  const [err, setErr] = useState("");
  useEffect(() => { api.diagnostic({ courseId }).then((r) => setQs(r.questions)).catch(() => setErr(mk.errors.generic)); }, [courseId]);
  if (err) return <ErrorNote text={err} />;
  if (!qs) return <Spinner label={mk.loading} />;
  if (!qs.length) return <Button onClick={onDone}>{mk.diagnostic.finish}</Button>;
  const last = i === qs.length - 1;
  return (
    <div>
      <Header title={mk.diagnostic.title} sub={mk.diagnostic.of(i + 1, qs.length)} />
      <div className="mb-4 h-1.5 rounded-full bg-black/10"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${((i + 1) / qs.length) * 100}%` }} /></div>
      <QuestionCard key={qs[i].id} q={qs[i]} compact nextLabel={last ? mk.diagnostic.finish : mk.diagnostic.next} onDone={() => (last ? onDone() : setI(i + 1))} />
    </div>
  );
}

export function PlanView({ res, topics, examDate, title, intro, onPractice, onMock, onReport, onRefresh, onRestart }: {
  res: PlanResponse; topics: Topic[]; examDate: string; title: string; intro?: string;
  onPractice: (t: Topic) => void; onMock: () => void; onReport?: () => void; onRefresh?: () => void; onRestart?: () => void;
}) {
  const plan = res.plan;
  const byDate = useMemo(() => {
    const m = new Map<string, Plan["items"]>();
    for (const it of plan.items) m.set(it.date, [...(m.get(it.date) ?? []), it]);
    return [...m.entries()];
  }, [plan]);
  const today = byDate[0];
  const weight = new Map(topics.map((t) => [t.id, t.exam_weight]));
  const sorted = [...res.mastery].sort((a, b) => (weight.get(b.topic_id) ?? 0) * (1 - b.score) - (weight.get(a.topic_id) ?? 0) * (1 - a.score));
  const go = (topicId: string, activity: string) => {
    if (activity === "mock") return onMock();
    const t = topics.find((x) => x.id === topicId);
    if (t) onPractice(t);
  };
  return (
    <div className="space-y-4">
      <Header title={title} sub={mk.plan.daysLeft(daysLeft(examDate))} />
      {intro && <p className="text-sm">{intro}</p>}
      <Card className="space-y-3">
        <p className="text-xs font-medium uppercase tracking-wide text-ink/50">{mk.plan.mastery}</p>
        {sorted.map((m) => <MasteryBar key={m.topic_id} name={m.topic_name} score={m.score} weight={weight.get(m.topic_id)} />)}
        <p className="text-xs text-ink/50">{mk.plan.why}</p>
      </Card>
      {today && (
        <Card className="space-y-2 border-2 border-weak/30">
          <p className="text-xs font-medium uppercase tracking-wide text-weak">{mk.plan.today}</p>
          {today[1].map((it, k) => (
            <button key={k} onClick={() => go(it.topic_id, it.activity)} className="flex min-h-11 w-full items-center justify-between rounded-xl bg-ground px-3 py-2 text-left">
              <span><span className="font-medium">{it.activity === "mock" ? mk.plan.activity.mock : it.topic_name}</span><span className="block text-xs text-ink/60">{it.activity === "mock" ? "" : `${mk.plan.activity[it.activity]} · `}{mk.plan.minutes(it.minutes)}</span></span>
              <span className="text-primary">→</span>
            </button>
          ))}
        </Card>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="weak" onClick={onMock}>{mk.plan.mock}</Button>
        {onReport ? <Button variant="ghost" onClick={onReport}>{mk.plan.report}</Button> : onRefresh && <Button variant="ghost" onClick={onRefresh}>{mk.plan.refresh}</Button>}
      </div>
      <Card>
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-ink/50">{mk.plan.schedule}</p>
        <ol className="space-y-3">
          {byDate.slice(1).map(([date, items]) => (
            <li key={date} className="text-sm">
              <p className="font-medium first-letter:uppercase">{fmtDate(date)}</p>
              {items.map((it, k) => (
                <button key={k} onClick={() => go(it.topic_id, it.activity)} className="flex w-full justify-between py-0.5 text-left text-ink/80">
                  <span className={it.activity === "mock" ? "text-weak" : ""}>{it.activity === "mock" ? mk.plan.activity.mock : `${it.topic_name} · ${mk.plan.activity[it.activity]}`}</span>
                  <span className="text-ink/50">{mk.plan.minutes(it.minutes)}</span>
                </button>
              ))}
            </li>
          ))}
        </ol>
      </Card>
      {onRefresh && onReport && <Button variant="ghost" onClick={onRefresh}>{mk.plan.refresh}</Button>}
      {onRestart && <button onClick={onRestart} className="w-full py-2 text-sm text-ink/50 underline">{mk.course.restart}</button>}
    </div>
  );
}

export function Practice({ topic, onBack }: { topic: Topic; onBack: () => void }) {
  const [qs, setQs] = useState<PublicQuestion[] | null>(null);
  const [i, setI] = useState(0);
  const [err, setErr] = useState("");
  useEffect(() => { api.practice({ topicId: topic.id, n: 5 }).then((r) => setQs(r.questions)).catch(() => setErr(mk.errors.generic)); }, [topic.id]);
  return (
    <div>
      <Header title={topic.name} sub={qs?.length ? `${mk.practice.title} · ${i + 1}/${qs.length}` : mk.practice.title} onBack={onBack} />
      {err && <ErrorNote text={err} />}
      {!qs && !err && <Spinner label={mk.loading} />}
      {qs && !qs.length && <p>{mk.practice.empty}</p>}
      {qs && qs[i] && (
        <QuestionCard key={qs[i].id} q={qs[i]} nextLabel={i === qs.length - 1 ? mk.practice.done : mk.practice.next}
          onDone={() => (i === qs.length - 1 ? onBack() : setI(i + 1))} />
      )}
    </div>
  );
}

export function Mock({ courseId, onBack }: { courseId: string; onBack: () => void }) {
  const [exam, setExam] = useState<MockExam | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, AnswerResponse> | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { api.mock({ courseId }).then((r) => setExam(r.exam)).catch(() => setErr(mk.errors.generic)); }, [courseId]);

  async function submit() {
    if (!exam) return;
    setBusy(true);
    setErr("");
    try {
      const rs = await Promise.all(exam.questions.map((q) => api.answer({ questionId: q.id, answer: answers[q.id]?.trim() || "—" })));
      setResults(Object.fromEntries(exam.questions.map((q, k) => [q.id, rs[k]])));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setErr(mk.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  const total = exam && results ? Math.round(exam.questions.reduce((s, q) => s + q.points * (results[q.id]?.score ?? 0), 0)) : null;
  return (
    <div className="space-y-4">
      <Header title={mk.mock.title} sub={exam ? `${mk.mock.minutes(exam.duration_minutes)} · ${mk.mock.points(exam.total_points)}` : undefined} onBack={onBack} />
      {err && <ErrorNote text={err} />}
      {!exam && !err && <Spinner label={mk.loading} />}
      {exam && !exam.questions.length && <p>{mk.mock.empty}</p>}
      {total !== null && <Card><p className={`text-2xl font-semibold ${total >= 50 ? "text-primary" : "text-weak"}`}>{mk.mock.total(total)}</p></Card>}
      {exam && !results && exam.questions.length > 0 && <p className="text-sm">{mk.mock.intro}</p>}
      {exam?.questions.map((q, k) => (
        <div key={q.id} className="space-y-2">
          <Card>
            <p className="text-xs text-ink/50">{k + 1}. · {mk.mock.points(q.points)}{q.based_on_year ? ` · ${mk.mock.basedOn(q.based_on_year)}` : ""}</p>
            <p className="mt-1 leading-snug">{q.prompt}</p>
          </Card>
          <textarea aria-label={`${mk.practice.yourAnswer} ${k + 1}`} rows={4} disabled={!!results || busy} value={answers[q.id] ?? ""}
            onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} placeholder={mk.practice.placeholder}
            className="w-full rounded-xl border border-black/10 bg-card p-3" />
          {results?.[q.id] && <p className="text-sm font-semibold">{mk.mock.earned(Math.round(q.points * results[q.id].score * 10) / 10, q.points)}</p>}
          {results?.[q.id] && <Feedback res={results[q.id]} short />}
        </div>
      ))}
      {busy && <Spinner label={mk.grading} />}
      {exam && exam.questions.length > 0 && !results && <Button variant="weak" disabled={busy} onClick={submit}>{mk.mock.submit}</Button>}
      {results && <Button onClick={onBack}>{mk.practice.done}</Button>}
    </div>
  );
}

export function Report({ courseId, onBack, onRetake }: { courseId: string; onBack: () => void; onRetake: (res: PlanResponse, retakeDate: string) => void }) {
  const [score, setScore] = useState("");
  const [passed, setPassed] = useState<boolean | null>(null);
  const [retakeDate, setRetakeDate] = useState(addDays(todayIso(), 14));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  async function submit() {
    setBusy(true);
    setErr("");
    try {
      const r = await api.result({ courseId, score: Number(score), passed: passed!, examText: text || undefined, retakeDate: passed ? undefined : retakeDate });
      if (passed) setDone(true);
      else onRetake({ plan: r.plan, mastery: r.mastery }, retakeDate);
    } catch {
      setErr(mk.errors.generic);
    } finally {
      setBusy(false);
    }
  }
  const valid = score !== "" && Number(score) >= 0 && Number(score) <= 100 && passed !== null;
  return (
    <div className="space-y-4">
      <Header title={mk.result.title} sub={mk.result.intro} onBack={onBack} />
      {done ? <Card><p className="text-primary">{mk.result.congrats}</p></Card> : (
        <>
          <Card className="space-y-3">
            <label className="block text-sm font-medium" htmlFor="score">{mk.result.score}</label>
            <input id="score" inputMode="numeric" type="number" min={0} max={100} value={score} onChange={(e) => setScore(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-black/10 bg-ground px-3" />
            <div className="grid grid-cols-2 gap-2">
              <Button variant={passed === true ? "primary" : "ghost"} onClick={() => setPassed(true)}>{mk.result.passed}</Button>
              <Button variant={passed === false ? "weak" : "ghost"} onClick={() => setPassed(false)}>{mk.result.failed}</Button>
            </div>
            {passed === false && (
              <>
                <label className="block text-sm font-medium" htmlFor="retake">{mk.result.retakeDate}</label>
                <input id="retake" type="date" min={addDays(todayIso(), 1)} value={retakeDate} onChange={(e) => setRetakeDate(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-black/10 bg-ground px-3" />
              </>
            )}
            <label className="block text-sm font-medium" htmlFor="exam-text">{mk.result.pasteExam}</label>
            <textarea id="exam-text" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-xl border border-black/10 bg-ground p-3" />
          </Card>
          {err && <ErrorNote text={err} />}
          <Button disabled={!valid || busy} onClick={submit}>{busy ? mk.loading : mk.result.submit}</Button>
        </>
      )}
    </div>
  );
}
