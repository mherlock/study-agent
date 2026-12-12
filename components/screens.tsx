"use client";
// The seven screens of the approved design canvas, wired to the real API.
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { mk } from "@/lib/i18n/mk";
import type { AnswerResponse, CourseResponse, DayProgress, CourseSummary, LessonDay, LessonPlanResponse, MockExam, PlanItem, PlanResponse, PublicQuestion, Topic, Kolok } from "@/lib/types";
import { BigHeader, Button, Rich, Card, Chip, ErrorNote, Grow, LETTERS, Option, Spinner, TopBar } from "@/components/ui";
import { GradeCard } from "@/components/QuestionCard";

export const todayIso = () => new Date().toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => { const x = new Date(iso + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const daysLeft = (iso: string) => Math.max(0, Math.round((Date.parse(iso) - Date.parse(todayIso())) / 86400000));
const byDate = (items: PlanItem[]) => {
  const m = new Map<string, PlanItem[]>();
  for (const it of items) m.set(it.date, [...(m.get(it.date) ?? []), it]);
  return [...m.entries()];
};
// Topics with the highest exam_weight * (1 - mastery) are the "hot" (orange) ones: top two.
function hotTopics(res: PlanResponse, topics: Topic[]) {
  const w = new Map(topics.map((t) => [t.id, t.exam_weight]));
  return new Set([...res.mastery].sort((a, b) => (w.get(b.topic_id) ?? 0) * (1 - b.score) - (w.get(a.topic_id) ?? 0) * (1 - a.score)).slice(0, 2).map((m) => m.topic_id));
}

// ---------- 1. Course + exam date ----------
// A course with a saved plan: shown under "Во тек" and continued instead of starting a new diagnostic.
export interface CourseProgress { examDate: string; daysLeft: number; today: number; knowledge: number }

export function Start({ data, courses, onPick, onStart, progressOf, onContinue }: {
  data: CourseResponse; courses?: CourseSummary[]; onPick?: (id: string) => void; onStart: (examDate: string, partial: Kolok) => void;
  progressOf?: (courseId: string) => CourseProgress | null; onContinue?: () => void;
}) {
  const [date, setDate] = useState(data.course.exam_date && data.course.exam_date > todayIso() ? data.course.exam_date : addDays(todayIso(), 21));
  const [kind, setKind] = useState<Kolok>(0); // 1. колок. · 2. колок. · Испит (0)
  const seg = (on: boolean) => `flex-1 cursor-pointer whitespace-nowrap rounded-[9px] border-0 px-1 text-[13px] font-semibold ${on ? "bg-card text-ink" : "bg-transparent text-muted"}`;
  const n = data.topics.length * 2;
  const all = courses?.length ? courses : [{ id: data.course.id, name: data.course.name, topics: data.topics.length, pastQuestions: data.pastQuestions, exam_date: data.course.exam_date }];
  const rows = all.map((c) => ({ c, p: progressOf?.(c.id) ?? null }));
  const groups = [
    { title: mk.course.inProgress, hint: mk.course.inProgressHint, list: rows.filter((r) => r.p) },
    { title: mk.course.waiting, hint: mk.course.waitingHint, list: rows.filter((r) => !r.p) },
  ];
  const cur = rows.find((r) => r.c.id === data.course.id)?.p ?? null; // selected course already has a plan
  return (
    // lg: hero on the left, a 480px form card on the right.
    <div className="flex grow flex-col lg:grid lg:min-h-[600px] lg:grid-cols-[minmax(0,1fr)_480px] lg:items-center lg:gap-16">
      <div className="flex flex-col gap-2 lg:gap-[18px]">
        <div className="text-[13px] font-semibold uppercase tracking-[0.06em] text-primary">{mk.appName}</div>
        <h1 className="m-0 text-[30px] font-bold leading-[1.15] lg:max-w-[560px] lg:text-[48px] lg:leading-[1.08]">{mk.course.headline}</h1>
        <p className="m-0 text-[15px] leading-[1.45] text-muted lg:max-w-[520px] lg:text-lg lg:leading-normal">{mk.course.intro}</p>
        <ol className="m-0 mt-2 hidden list-none flex-col gap-2.5 p-0 text-[15px] text-ink2 lg:flex">
          {mk.course.steps.map((t, k) => <li key={t}><b className="text-primary">{k + 1}.</b> {t}</li>)}
        </ol>
      </div>
      <div className="flex grow flex-col lg:grow-0 lg:gap-5 lg:rounded-2xl lg:border lg:border-line lg:bg-card lg:p-6">
      <div className="mt-6 flex flex-col gap-2.5 lg:mt-0">
        {groups.map((g) => g.list.length > 0 && (
          <div key={g.title} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3 text-[13px] font-semibold text-muted"><span>{g.title}</span><span className="font-normal">{g.hint}</span></div>
            {g.list.map(({ c, p }) => {
              const on = c.id === data.course.id;
              return (
                <button key={c.id} onClick={() => onPick?.(c.id)}
                  className={`flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] bg-card px-4 py-3 text-ink ${on ? "border-2 border-primary" : "border border-line"}`}>
                  <span className="flex min-w-0 flex-1 flex-col gap-1 text-left">
                    <span className="text-[15px] font-semibold">{c.name}</span>
                    <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
                      <span className={`rounded-full px-2 py-[3px] text-[11px] font-semibold ${p ? "bg-weak-soft text-[#7A330A]" : "bg-chip text-ink2"}`}>{p ? mk.course.todayTasks(p.today) : mk.course.noDiag}</span>
                      <span>{p ? mk.course.examIn(p.examDate, p.daysLeft) : on ? mk.course.meta(data.topics.length, 0, data.pastQuestions) : mk.course.meta(c.topics, 0, c.pastQuestions)}</span>
                    </span>
                    {p && (
                      <span className="flex items-center gap-2 text-xs text-muted">
                        <span className="h-[5px] flex-1 overflow-hidden rounded-[3px] bg-track"><span className="block h-full rounded-[3px] bg-primary" style={{ width: `${Math.round(p.knowledge * 100)}%` }} /></span>
                        {mk.course.knowledge(p.knowledge)}
                      </span>
                    )}
                  </span>
                  {on && <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2743C4" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {!cur && (
      <div className="mt-6 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 lg:mt-0">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">{mk.course.examDate}
          <input type="date" min={addDays(todayIso(), 1)} value={date} onChange={(e) => setDate(e.target.value)}
            className="h-12 w-full rounded-xl border border-line2 bg-card px-3 text-[15px] font-medium text-ink" />
        </label>
        <div className="flex flex-col gap-1.5">
          <div className="text-sm font-semibold">{mk.course.kind}</div>
          <div className="flex h-12 gap-1 rounded-xl bg-chip p-1">
            <button className={seg(kind === 1)} onClick={() => setKind(1)}>{mk.course.kol1}</button>
            <button className={seg(kind === 2)} onClick={() => setKind(2)}>{mk.course.kol2}</button>
            <button className={seg(kind === 0)} onClick={() => setKind(0)}>{mk.course.isp}</button>
          </div>
        </div>
      </div>
      )}
      <Grow />
      <div className="mt-6 flex flex-col gap-2.5 lg:mt-0">
        {cur
          ? <Button onClick={onContinue}>{mk.course.continue}</Button>
          : <Button disabled={!date} onClick={() => onStart(date, kind)}>{mk.course.start}</Button>}
        <div className="text-center text-[13px] text-muted">{cur ? mk.course.continueNote(cur.examDate, cur.knowledge, cur.today) : mk.course.note(n)}</div>
      </div>
      </div>
    </div>
  );
}

// ---------- 2. Diagnostic ----------
export function Diagnostic({ courseId, partial, topics, onBack, onDone }: { courseId: string; partial?: Kolok; topics: Topic[]; onBack: () => void; onDone: () => void }) {
  const [qs, setQs] = useState<PublicQuestion[] | null>(null);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [perTopic, setPerTopic] = useState<Record<string, number>>({});
  useEffect(() => { api.diagnostic({ courseId, partial }).then((r) => setQs(r.questions)).catch(() => setErr(mk.errors.generic)); }, [courseId, partial]);
  if (err) return <ErrorNote text={err} />;
  if (!qs) return <Spinner label={mk.loading} />;
  if (!qs.length) return <Button onClick={onDone}>{mk.diagnostic.next}</Button>;
  const q = qs[i];
  const topic = topics.find((t) => t.id === q.topic_id)?.name ?? "";
  async function answer(a: string) {
    setBusy(true);
    try {
      const k = perTopic[q.topic_id] ?? 0;
      await api.answer({ questionId: q.id, answer: a, diagnosticIndex: k });
      setPerTopic({ ...perTopic, [q.topic_id]: k + 1 });
    } catch { /* a failed save must not block the diagnostic */ }
    setBusy(false);
    setPicked("");
    if (i === qs!.length - 1) onDone(); else setI(i + 1);
  }
  return (
    <>
      <TopBar title={mk.diagnostic.title} right={`${i + 1}/${qs.length}`} onBack={onBack} />
      <div className="mt-5 grid gap-1" style={{ gridTemplateColumns: `repeat(${qs.length}, minmax(0, 1fr))` }} aria-hidden="true">
        {qs.map((_, k) => <div key={k} className={`h-1.5 rounded-[3px] ${k < i ? "bg-primary" : k === i ? "bg-[#8FA0E6]" : "bg-[#DDDACF]"}`} />)}
      </div>
      <div className="mt-5 flex flex-col gap-3">
        <div className="flex gap-2"><Chip tone="blue">{topic}</Chip><Chip>{mk.formats[q.format]}</Chip></div>
        <h1 className="m-0 whitespace-pre-line text-[22px] font-semibold leading-[1.3] lg:text-[28px]"><Rich text={q.prompt} /></h1>
      </div>
      <div className={`mt-5 flex flex-col gap-2.5 ${q.type === "mcq" ? "lg:grid lg:grid-cols-2 lg:gap-3" : ""}`}>
        {q.type === "mcq" ? q.options!.map((o, k) => (
          <Option key={o} letter={LETTERS[k]} text={o} selected={picked === o} onClick={() => setPicked(o)} disabled={busy} />
        )) : (
          <textarea aria-label={mk.practice.yourAnswer} rows={5} value={picked} onChange={(e) => setPicked(e.target.value)} placeholder={mk.practice.placeholder}
            className="w-full resize-none rounded-[14px] border border-line2 bg-card px-3.5 py-3 text-[15px] leading-normal" />
        )}
      </div>
      <Grow />
      <div className="lg:mt-8 lg:flex lg:items-center lg:gap-3">
        <p className="mb-3 mt-6 text-center text-[13px] leading-[1.45] text-muted lg:m-0 lg:grow lg:text-left">{mk.diagnostic.dontKnowNote}</p>
        <div className="grid grid-cols-2 gap-2.5 lg:flex lg:shrink-0">
          <Button variant="secondary" className="lg:w-40" disabled={busy} onClick={() => answer(mk.diagnostic.dontKnow)}>{mk.diagnostic.dontKnow}</Button>
          <Button className="lg:w-40" disabled={busy || !picked.trim()} onClick={() => answer(picked)}>{busy ? "…" : mk.diagnostic.next}</Button>
        </div>
      </div>
    </>
  );
}

// Day-by-day lessons (Qwen writes them; code picked the topics). Cached per course, exam date and
// mastery in localStorage, so going back to the plan does not call the model again.
function LessonPlanCard({ courseId, examDate, signature, done, current }: { courseId: string; examDate: string; signature: string; done: Map<string, DayProgress>; current?: string }) {
  const key = `lessons:${courseId}:${examDate}:${signature}`;
  const cached = () => {
    const hit = typeof window !== "undefined" ? localStorage.getItem(key) : null;
    return hit ? (JSON.parse(hit) as LessonPlanResponse) : null;
  };
  const [lp, setLp] = useState<LessonPlanResponse | null>(cached);
  const [err, setErr] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (typeof window !== "undefined" && localStorage.getItem(key)) return;
    let live = true;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // While the AI plan is written in the background, poll every 10s for up to ~4 minutes.
    const load = () => api.lessonPlan({ courseId, examDate }).then((r) => {
      if (!live) return;
      tries++;
      const waiting = !!r.pending && tries < 24;
      setLp(waiting ? r : { ...r, pending: false });
      if (r.source === "ai") localStorage.setItem(key, JSON.stringify(r));
      if (waiting) timer = setTimeout(load, 10000);
    }).catch(() => live && setErr(true));
    load();
    return () => { live = false; if (timer) clearTimeout(timer); };
  }, [key, courseId, examDate, attempt]);
  if (err) return null;
  // Only the AI-written plan is shown; until it arrives the card shows a spinner (no code-plan placeholder).
  const ai = lp?.source === "ai" ? lp : null;
  const gaveUp = !!lp && !ai && !lp.pending;
  return (
    <Card className="mt-[18px] flex flex-col gap-3">
      <div className="text-base font-semibold">{mk.plan.lessonsTitle}</div>
      {!ai && !gaveUp && <Spinner label={mk.plan.lessonsPending} />}
      {gaveUp && (
        <div className="flex flex-col items-start gap-1.5">
          <div className="text-[13px] text-muted">{mk.plan.lessonsFailed}</div>
          <button type="button" onClick={() => { setLp(null); setAttempt(attempt + 1); }} className="cursor-pointer py-1 text-[13px] font-semibold text-primary">
            {mk.plan.lessonsRetry}
          </button>
        </div>
      )}
      {ai && <LessonCalendar days={ai.days} examDate={examDate} done={done} current={current} />}
    </Card>
  );
}


// ---------- Lesson calendar: month grid from the Monday before today to the exam; tap a day for its lesson ----------
const isoAdd = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const localToday = () => { const t = new Date(); return new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())).toISOString().slice(0, 10); };

function LessonCalendar({ days, examDate, done, current }: { days: LessonDay[]; examDate: string; done: Map<string, DayProgress>; current?: string }) {
  const today = localToday();
  const byDate = new Map(days.map((d) => [d.date, d]));
  const cur = current ?? today; // the next session's day: gets the ring and the default selection
  const [picked, setPicked] = useState<string | null>(null);
  const sel = picked ?? (byDate.has(cur) ? cur : null); // highlighted day
  const setSel = setPicked;
  const [open, setOpen] = useState(false); // popup
  const dow = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7; // 0 = Monday
  const start = isoAdd(today, -dow);
  const cells: string[] = [];
  for (let c = start; c <= examDate || cells.length % 7 !== 0; c = isoAdd(c, 1)) cells.push(c);
  const day = sel ? byDate.get(sel) : undefined;
  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-muted">
        {mk.plan.weekdays.map((w) => <div key={w}>{w}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((c) => {
          const past = c < today, exam = c === examDate, lesson = byDate.get(c), after = c > examDate;
          const selected = c === sel, finished = done.has(c);
          const base = "relative flex h-11 lg:h-16 lg:text-base flex-col items-center justify-center rounded-lg text-sm";
          const look = selected ? "bg-primary text-white" : exam ? "bg-[#16191D] text-white" : finished ? "bg-[#E6EAFB] text-[#1F3599]" : past || after ? "text-line2" : "text-ink";
          const ring = c === cur && !selected ? "ring-2 ring-inset ring-primary" : "";
          const clickable = !after && (lesson || exam) && (!past || finished);
          return (
            <button key={c} type="button" disabled={!clickable} onClick={() => { setSel(c); setOpen(true); }} aria-label={mk.plan.lessonDay(c)}
              className={`${base} ${look} ${ring} ${clickable ? "cursor-pointer" : "cursor-default"}`}>
              {Number(c.slice(8))}
              {finished ? <span aria-hidden className="absolute bottom-0.5 text-[10px] leading-none">✓</span>
                : lesson && !past && <span className={`absolute bottom-1.5 h-1.5 w-1.5 rounded-full ${selected ? "bg-white" : lesson.mock ? "bg-weak" : "bg-primary"}`} />}
            </button>
          );
        })}
      </div>
      <div className="flex gap-4 text-[11px] text-muted">
        <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-primary" />{mk.plan.legendLesson}</span>
        <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-weak" />{mk.plan.legendMock}</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#16191D]" />{mk.plan.legendExam}</span>
      </div>
      {/* Phones: a bottom sheet after a tap. lg: always shown inline under the calendar, no popup. */}
      {sel && (
        <div className={`${open ? "fixed inset-0 z-50 flex" : "hidden"} items-end justify-center bg-black/30 lg:static lg:z-auto lg:flex lg:bg-transparent`} onClick={() => setOpen(false)}>
          <div role={open ? "dialog" : undefined} aria-modal={open || undefined} aria-label={day?.title ?? mk.plan.legendExam} onClick={(e) => e.stopPropagation()}
            className="flex max-h-[80dvh] w-full max-w-[430px] flex-col gap-2 overflow-y-auto rounded-t-2xl bg-card px-5 pb-8 pt-4 lg:max-h-none lg:max-w-none lg:rounded-xl lg:bg-[#F8F7F3] lg:p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className={`text-base font-semibold ${day?.mock ? "text-weak-ink" : ""}`}>{day?.title ?? mk.plan.legendExam}</span>
                <span className="text-xs text-muted">{mk.plan.lessonDay(sel)}{day ? ` · ${mk.plan.minutes(day.minutes)}` : ""}</span>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label={mk.plan.close} className="-mr-2 cursor-pointer px-2 lg:hidden text-xl leading-none text-muted">×</button>
            </div>
            {day && (
              <>
                {[...day.lectures, ...day.exercises].map((l) => <div key={l} className="text-[13px] leading-[1.4] text-ink2">{l}</div>)}
                <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[13px] leading-[1.45] text-ink2">
                  {day.tasks.map((t, j) => <li key={j}>{t}</li>)}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- 3. Plan ----------
export function PlanView({ res, data, examDate, onStartToday, onMock, onReport, onRestart }: {
  res: PlanResponse; data: CourseResponse; examDate: string;
  onStartToday: (t: Topic | null, day?: string) => void; onMock: () => void; onReport: () => void; onRestart: () => void;
}) {
  const hot = hotTopics(res, data.topics);
  const weight = new Map(data.topics.map((t) => [t.id, t.exam_weight]));
  const days = useMemo(() => byDate(res.plan.items), [res]);
  // Finished plan days: the session moves on to the first plan day that isn't done yet.
  const [done, setDone] = useState<Map<string, DayProgress>>(new Map());
  useEffect(() => {
    let live = true;
    api.progress({ courseId: data.course.id }).then((r) => live && setDone(new Map(r.days.map((x) => [x.day, x])))).catch(() => {});
    return () => { live = false; };
  }, [data.course.id]);
  const curIdx = Math.max(0, days.findIndex(([date]) => !done.has(date)));
  const today = days[curIdx];
  const lastDone = curIdx > 0 ? done.get(days[curIdx - 1][0]) : undefined;
  const total = today ? today[1].reduce((s, it) => s + it.minutes, 0) : 0;
  const rows = [...res.mastery].sort((a, b) => (weight.get(b.topic_id) ?? 0) - (weight.get(a.topic_id) ?? 0));
  const firstTopic = today?.[1].find((it) => it.activity !== "mock");
  const startNow = () => (firstTopic ? onStartToday(data.topics.find((x) => x.id === firstTopic.topic_id) ?? null, today[0]) : onMock());
  const startLabel = lastDone ? mk.plan.startNext : mk.plan.start;
  // Phones: one column (topics, banner, today, calendar, buttons; the order-* classes).
  // lg: today + topics + buttons on the left (5/12), the big calendar on the right (7/12).
  return (
    <>
      <div className="lg:flex lg:items-end lg:gap-8">
        <div className="lg:grow"><BigHeader eyebrow={data.course.name} title={mk.plan.title} num={daysLeft(examDate)} numLabel={mk.plan.daysTo(daysLeft(examDate), examDate)} /></div>
        <div className="hidden shrink-0 lg:block lg:w-[300px]"><Button onClick={startNow}>{startLabel}</Button></div>
      </div>
      <div className="flex grow flex-col lg:grid lg:grow-0 lg:grid-cols-12 lg:items-start lg:gap-x-6">
      <div className="contents lg:col-span-5 lg:flex lg:flex-col">
      <Card className="order-1 mt-[18px] flex flex-col gap-2.5 lg:order-3">
        <div className="flex justify-between text-xs font-semibold text-muted"><span>{mk.plan.header}</span><span>{mk.plan.mastery}</span></div>
        {rows.map((m) => {
          const isHot = hot.has(m.topic_id);
          return (
            <div key={m.topic_id} className="flex flex-col gap-[5px]">
              <div className="flex justify-between gap-2 text-sm">
                <span className="font-medium">{m.topic_name} <span className="font-normal text-muted">· {Math.round((weight.get(m.topic_id) ?? 0) * 100)}%</span></span>
                <span className={`font-semibold tabular-nums ${isHot ? "text-weak-ink" : "text-ink"}`}>{mk.mastery(m.score)}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-[3px] bg-track">
                <div className={`h-full rounded-[3px] ${isHot ? "bg-weak" : "bg-primary"}`} style={{ width: `${Math.max(2, Math.round(m.score * 100))}%` }} />
              </div>
            </div>
          );
        })}
        <div className="text-xs text-muted">{mk.plan.legend}</div>
      </Card>
      {lastDone && (
        <div className="order-2 mt-[18px] flex items-center gap-2.5 rounded-2xl bg-[#E6EAFB] lg:order-1 px-4 py-3 text-sm font-medium text-[#1F3599]">
          <span aria-hidden className="text-base">✓</span>
          <span>{mk.plan.dayDone(lastDone.day, lastDone.answered, lastDone.questions, lastDone.gain)}</span>
        </div>
      )}
      {today && (
        <Card className="order-3 mt-[18px] flex flex-col gap-2.5 lg:order-2">
          <div className="flex items-baseline justify-between">
            <div className="text-base font-semibold">{lastDone ? mk.plan.next(today[0]) : mk.plan.today(today[0])}</div>
            <div className="text-[13px] text-muted">{mk.plan.minutes(total)}</div>
          </div>
          {today[1].map((it, k) => {
            const t = data.topics.find((x) => x.id === it.topic_id) ?? null;
            const isMock = it.activity === "mock";
            return (
              <button key={k} onClick={() => (isMock ? onMock() : onStartToday(t, today[0]))} className="flex cursor-pointer items-center gap-3 text-left">
                <div className={`h-9 w-2 rounded ${isMock || hot.has(it.topic_id) ? "bg-weak" : "bg-primary"}`} />
                <div className="flex flex-1 flex-col gap-px">
                  <span className="text-sm font-semibold">{isMock ? mk.plan.mock : it.topic_name}</span>
                  <span className="text-[13px] text-muted">{isMock ? mk.mock.style(data.pastYears) : `${mk.plan.activity[it.activity]} · ${mk.plan.questions(Math.max(3, Math.round(it.minutes / 5)))}`}</span>
                </div>
                <div className="text-[13px] text-muted">{mk.plan.minutes(it.minutes)}</div>
              </button>
            );
          })}
          <div className="text-xs text-muted">{mk.plan.mockEvery}</div>
        </Card>
      )}
      <div className="order-5 grow lg:hidden" />
      <div className="order-6 mt-[18px] flex flex-col gap-2.5 lg:order-4">
        <div className="lg:hidden"><Button onClick={startNow}>{startLabel}</Button></div>
        <div className="grid grid-cols-2 gap-2.5">
          <Button variant="secondary" className="text-[15px]" onClick={onMock}>{mk.plan.mock}</Button>
          <Button variant="secondary" className="text-[15px]" onClick={onReport}>{mk.plan.report}</Button>
        </div>
        <button onClick={onRestart} className="cursor-pointer py-1 text-[13px] text-muted underline">{mk.course.restart}</button>
      </div>
      </div>
      <div className="order-4 lg:order-none lg:col-span-7">
        <LessonPlanCard courseId={data.course.id} examDate={examDate} done={done} current={today?.[0]} signature={res.mastery.map((m) => `${m.topic_id}:${Math.round(m.score * 100)}`).join(",")} />
      </div>
      </div>
    </>
  );
}

// ---------- 4. Practice ----------
// onFinish: called instead of onBack after the last question (a plan session counts as done).
export function Practice({ topic, partial, onBack, onFinish }: { topic: Topic; partial?: Kolok; onBack: () => void; onFinish?: (s: { questions: number; answered: number; gain: number }) => void }) {
  const [qs, setQs] = useState<PublicQuestion[] | null>(null);
  const [stats, setStats] = useState<{ answered: number; first: number | null; last: number | null }>({ answered: 0, first: null, last: null });
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState("");
  const [res, setRes] = useState<AnswerResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { api.practice({ topicId: topic.id, n: 8, partial }).then((r) => setQs(r.questions)).catch(() => setErr(mk.errors.generic)); }, [topic.id, partial]);
  const q = qs?.[i];
  async function submit(a: string) {
    if (!q) return;
    setBusy(true);
    setErr("");
    try {
      const r = await api.answer({ questionId: q.id, answer: a });
      setRes(r);
      setStats((st) => ({ answered: st.answered + 1, first: st.first ?? r.mastery.before, last: r.mastery.after }));
    } catch { setErr(mk.errors.generic); } finally { setBusy(false); }
  }
  function next() {
    if (qs && i === qs.length - 1 && onFinish) {
      return onFinish({ questions: qs.length, answered: stats.answered, gain: stats.first === null || stats.last === null ? 0 : stats.last - stats.first });
    }
    if (!qs || i === qs.length - 1) return onBack();
    setI(i + 1); setAnswer(""); setRes(null); setDetails(false);
  }
  return (
    <>
      <TopBar title={topic.name} right={qs?.length ? `${i + 1}/${qs.length}` : ""} onBack={onBack} backLabel={mk.backToPlan} />
      {err && <div className="mt-4"><ErrorNote text={err} /></div>}
      {!qs && !err && <Spinner label={mk.loading} />}
      {qs && !qs.length && <p>{mk.practice.empty}</p>}
      {q && qs && (
        <div className="mt-5 grid gap-1" style={{ gridTemplateColumns: `repeat(${qs.length}, minmax(0, 1fr))` }} aria-hidden="true">
          {qs.map((_, k) => <div key={k} className={`h-1.5 rounded-[3px] ${k < i ? "bg-primary" : k === i ? "bg-[#8FA0E6]" : "bg-[#DDDACF]"}`} />)}
        </div>
      )}
      {/* lg: question + answer + buttons on the left, the grade card on the right (shown twice: once per layout). */}
      <div className="flex grow flex-col lg:mt-2 lg:grid lg:grow-0 lg:grid-cols-2 lg:items-start lg:gap-8">
      <div className="flex grow flex-col">
      {q && (
        <div className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2"><Chip tone="blue">{topic.name}</Chip><Chip>{mk.formats[q.format]}</Chip></div>
            <h1 className="m-0 whitespace-pre-line text-[22px] font-semibold leading-[1.3] lg:text-[26px]"><Rich text={q.prompt} /></h1>
          </div>
          {q.type === "mcq" ? (
            <div className="flex flex-col gap-2.5">
              {q.options!.map((o, k) => (
                <Option key={o} letter={LETTERS[k]} text={o} selected={answer === o} disabled={!!res || busy}
                  state={res ? (o === res.correctAnswer ? "right" : o === answer ? "wrong" : undefined) : undefined}
                  onClick={() => setAnswer(o)} />
              ))}
            </div>
          ) : res ? (
            <div className="rounded-[14px] border border-line bg-card px-3.5 py-3 text-sm leading-[1.45] text-ink2">
              <div className="pb-1 text-xs font-semibold text-muted">{mk.practice.yourAnswer}</div>
              {answer}
            </div>
          ) : (
            <>
              <textarea aria-label={mk.practice.yourAnswer} rows={q.format === "numeric" ? 1 : 6} value={answer} onChange={(e) => setAnswer(e.target.value)} disabled={busy}
                inputMode={q.format === "numeric" ? "decimal" : undefined}
                placeholder={q.format === "numeric" ? mk.numberPlaceholder : mk.practice.placeholder} className="w-full resize-none rounded-[14px] border border-line2 bg-card px-3.5 py-3 text-[15px] leading-normal" />
            </>
          )}
          {busy && q.type === "mcq" && <Spinner label={mk.grading} />}
          {res && <div className="lg:hidden"><GradeCard res={res} details={details} /></div>}
          {res && (
            <div className="flex items-center justify-between text-[13px] text-muted">
              <span>{mk.practice.masteryOf(topic.name)}</span>
              <span className="font-semibold tabular-nums text-ink">{mk.mastery(res.mastery.before)} → {mk.mastery(res.mastery.after)}</span>
            </div>
          )}
        </div>
      )}
      <Grow />
      {q && !res && (
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Button variant="secondary" disabled={busy} onClick={() => { setAnswer(mk.diagnostic.dontKnow); submit(mk.diagnostic.dontKnow); }}>{mk.diagnostic.dontKnow}</Button>
          <Button disabled={busy || !answer.trim()} onClick={() => submit(answer)}>{busy ? mk.grading : mk.practice.submit}</Button>
        </div>
      )}
      {res && (
        <div className={`mt-4 grid gap-2.5 ${res.rubric ? "grid-cols-2" : "grid-cols-1"}`}>
          {res.rubric && <Button variant="secondary" className="text-[15px]" onClick={() => setDetails(!details)}>{details ? mk.practice.hideCheck : mk.practice.check}</Button>}
          <Button className="text-[15px]" onClick={next}>{qs && i === qs.length - 1 ? mk.practice.done : mk.practice.next}</Button>
        </div>
      )}
      </div>
      {res && <div className="mt-4 hidden lg:block"><GradeCard res={res} details={details} /></div>}
      </div>
    </>
  );
}

// ---------- 5. Mock exam ----------
function Timer({ minutes, running }: { minutes: number; running: boolean }) {
  const [left, setLeft] = useState(minutes * 60);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [running]);
  const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;
  return (
    <div className="flex items-center gap-1.5 rounded-full bg-ink px-3 py-2 text-[15px] font-semibold tabular-nums text-white">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M9 2h6" /></svg>
      {h}:{String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}
    </div>
  );
}

export function Mock({ data, partial, onBack, onReport, onScore }: { data: CourseResponse; partial?: Kolok; onBack: () => void; onReport: () => void; onScore: (s: number) => void }) {
  const [exam, setExam] = useState<MockExam | null>(null);
  const [cur, setCur] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, AnswerResponse> | null>(null);
  const [details, setDetails] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { api.mock({ courseId: data.course.id, partial }).then((r) => setExam(r.exam)).catch(() => setErr(mk.errors.generic)); }, [data.course.id, partial]);

  async function submit() {
    if (!exam) return;
    setBusy(true);
    setErr("");
    try {
      const rs = await Promise.all(exam.questions.map((q) => api.answer({ questionId: q.id, answer: answers[q.id]?.trim() || mk.diagnostic.dontKnow })));
      const map = Object.fromEntries(exam.questions.map((q, k) => [q.id, rs[k]]));
      setResults(map);
      onScore(Math.round(exam.questions.reduce((s, q) => s + q.points * map[q.id].score, 0)));
      setCur(0);
    } catch {
      setErr(mk.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  const years = exam ? [...new Set(exam.questions.map((q) => q.based_on_year).filter((y): y is number => !!y))].sort() : [];
  const q = exam?.questions[cur];
  const total = exam && results ? Math.round(exam.questions.reduce((s, x) => s + x.points * (results[x.id]?.score ?? 0), 0)) : null;
  const topicName = (id: string) => data.topics.find((t) => t.id === id)?.name ?? "";
  // lg: a 300px rail (title, timer, task numbers, buttons) and the question on the right.
  // Phones: one column; order-* puts the question between the task numbers and the buttons.
  return (
    <div className="flex grow flex-col lg:grid lg:grow-0 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start lg:gap-8">
      <div className="contents lg:sticky lg:top-8 lg:flex lg:flex-col lg:rounded-2xl lg:border lg:border-line lg:bg-card lg:px-5 lg:pb-5 lg:pt-3">
      <div className="flex items-center justify-between gap-3 lg:flex-wrap">
        <div className="flex items-center gap-1">
          <button onClick={onBack} aria-label={mk.backToPlan} className="-ml-2.5 flex h-11 w-9 cursor-pointer items-center justify-center text-ink">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <div className="flex flex-col gap-0.5">
            <h1 className="m-0 text-[22px] font-bold">{mk.mock.title}</h1>
            <div className="text-[13px] text-muted">{mk.mock.style(years)}</div>
          </div>
        </div>
        {exam && !results && <Timer minutes={exam.duration_minutes} running={!busy} />}
      </div>
      {err && <div className="mt-4"><ErrorNote text={err} /></div>}
      {!exam && !err && <Spinner label={mk.loading} />}
      {exam && !exam.questions.length && <p>{mk.mock.empty}</p>}
      {total !== null && (
        <Card className="mt-4 flex items-center justify-between">
          <span className="text-[15px] font-semibold">{mk.mock.total}</span>
          <span className={`text-[26px] font-bold ${total >= 50 ? "text-primary" : "text-weak-ink"}`}>{total}<span className="text-sm font-medium text-muted"> {mk.mock.of100}</span></span>
        </Card>
      )}
      {exam && exam.questions.length > 0 && (
        <div className="mt-4 flex gap-2">
          {exam.questions.map((x, k) => {
            const done = results ? (results[x.id]?.score ?? 0) >= 0.5 : !!answers[x.id]?.trim();
            const style = k === cur ? "bg-primary text-white border-0" : results ? (done ? "bg-primary-soft text-primary-ink border-0" : "bg-weak-soft text-weak-deep border-0") : done ? "bg-primary-soft text-primary-ink border-0" : "bg-card text-ink2 border border-line";
            return <button key={x.id} onClick={() => setCur(k)} aria-label={mk.mock.task(k + 1)} className={`h-11 flex-1 cursor-pointer rounded-xl text-[15px] font-semibold ${style}`}>{k + 1}</button>;
          })}
        </div>
      )}
      {busy && <div className="order-3 lg:order-none"><Spinner label={mk.grading} /></div>}
      {exam && exam.questions.length > 0 && (
        <div className="order-3 mt-4 grid grid-cols-2 gap-2.5 lg:order-none lg:grid-cols-1">
          <Button variant="secondary" className="text-[15px]" onClick={() => setCur((cur + 1) % exam.questions.length)}>{mk.mock.nextTask}</Button>
          {results
            ? <Button className="text-[15px]" onClick={onReport}>{mk.plan.report}</Button>
            : <Button className="text-[15px]" disabled={busy} onClick={submit}>{mk.mock.submit}</Button>}
        </div>
      )}
      </div>
      {q && (
        <div className="order-2 mt-4 flex grow flex-col gap-4 lg:order-none lg:mt-0">
          <Card className="flex flex-col gap-3 p-4">
            <div className="flex items-center justify-between text-[13px]">
              <span className="font-semibold">{mk.mock.task(cur + 1)} · {topicName(q.topic_id)}</span>
              <span className="text-muted">{mk.mock.points(q.points)}</span>
            </div>
            <div className="whitespace-pre-line text-base leading-[1.45] lg:text-[19px]"><Rich text={q.prompt} /></div>
            {q.based_on_year && <div className="self-start rounded-lg bg-primary-soft px-2.5 py-1.5 text-xs text-primary-ink">{mk.mock.similar(q.based_on_year)}</div>}
          </Card>
          {results ? (
            <>
              {answers[q.id] && (
                <div className="rounded-[14px] border border-line bg-card px-3.5 py-3 text-sm leading-[1.45] text-ink2 whitespace-pre-wrap">
                  <div className="pb-1 text-xs font-semibold text-muted">{mk.mock.solution}</div>{answers[q.id]}
                </div>
              )}
              <GradeCard res={results[q.id]} points={q.points} details={!!details[q.id]} />
              {results[q.id].rubric && (
                <Button variant="secondary" className="text-[15px]" onClick={() => setDetails({ ...details, [q.id]: !details[q.id] })}>{details[q.id] ? mk.practice.hideCheck : mk.practice.check}</Button>
              )}
            </>
          ) : (
            <label className="flex grow flex-col gap-1.5 text-sm font-semibold">{mk.mock.solution}
              <textarea value={answers[q.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} disabled={busy}
                className="min-h-40 grow resize-none rounded-[14px] lg:min-h-[320px] border border-line2 bg-card px-3.5 py-3 text-[15px] font-normal leading-normal text-ink" />
            </label>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- 6. Report the real result ----------
export function Report({ data, examDate, onBack, onRetake }: { data: CourseResponse; examDate: string; onBack: () => void; onRetake: (res: PlanResponse, retakeDate: string, score: number) => void }) {
  const [passed, setPassed] = useState(false);
  const [score, setScore] = useState("");
  const [retakeDate, setRetakeDate] = useState(addDays(todayIso(), 14));
  const [paste, setPaste] = useState(false);
  const [text, setText] = useState("");
  const [share, setShare] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  async function submit() {
    setBusy(true);
    setErr("");
    try {
      const r = await api.result({ courseId: data.course.id, score: Number(score), passed, examText: text || undefined, retakeDate: passed ? undefined : retakeDate });
      if (passed) setDone(true);
      else onRetake({ plan: r.plan, mastery: r.mastery }, retakeDate, Number(score));
    } catch {
      setErr(mk.errors.generic);
    } finally {
      setBusy(false);
    }
  }
  const valid = score !== "" && Number(score) >= 0 && Number(score) <= 100;
  const toggle = (on: boolean) => `h-14 cursor-pointer rounded-[14px] text-base font-semibold ${on ? "bg-ink text-white border-0" : "bg-card text-ink border border-line2"}`;
  const tile = "flex min-h-[84px] cursor-pointer flex-col items-start gap-2 rounded-[14px] border-[1.5px] border-dashed border-[#B9B5A8] bg-card p-3.5 text-left text-ink";
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <button onClick={onBack} aria-label={mk.backToPlan} className="-ml-2.5 -mt-2 flex h-11 w-11 cursor-pointer items-center justify-center text-ink">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <div className="text-[13px] text-muted">{data.course.name} · {mk.date(examDate).split(", ")[1]}</div>
        <h1 className="m-0 text-[26px] font-bold leading-[1.2]">{mk.result.title}</h1>
        <p className="m-0 text-sm leading-[1.45] text-muted">{mk.result.intro}</p>
      </div>
      {done ? <Card className="mt-5"><p className="m-0 text-primary">{mk.result.congrats}</p></Card> : (
        <div className="mt-5 flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-2.5">
            <button className={toggle(passed)} onClick={() => setPassed(true)}>{mk.result.passed}</button>
            <button className={toggle(!passed)} onClick={() => setPassed(false)}>{mk.result.failed}</button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-sm font-semibold">{mk.result.points}
              <span className="flex items-center gap-2.5">
                <input inputMode="numeric" value={score} onChange={(e) => setScore(e.target.value.replace(/[^\d]/g, "").slice(0, 3))} placeholder="42"
                  className="h-14 w-[96px] rounded-xl border border-line2 bg-card px-3.5 text-2xl font-bold text-ink" />
                <span className="text-base font-medium text-muted">{mk.result.of100}</span>
              </span>
            </label>
            {!passed && (
              <label className="flex flex-col gap-1.5 text-sm font-semibold">{mk.result.retakeDate}
                <input type="date" min={addDays(todayIso(), 1)} value={retakeDate} onChange={(e) => setRetakeDate(e.target.value)}
                  className="h-14 w-full rounded-xl border border-line2 bg-card px-3 text-[15px] font-medium text-ink" />
              </label>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <div className="text-sm font-semibold">{mk.result.upload} <span className="font-normal text-muted">{mk.result.optional}</span></div>
            <div className="grid grid-cols-2 gap-2.5">
              <button className={`${tile} opacity-60`} disabled aria-disabled="true">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2743C4" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
                <span className="text-[15px] font-semibold">{mk.result.photo}</span>
                <span className="text-xs text-muted">{mk.result.photoSoon}</span>
              </button>
              <button className={`${tile} ${paste ? "border-primary" : ""}`} onClick={() => setPaste(!paste)}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2743C4" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="6" y="4" width="12" height="17" rx="2" /><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3" /></svg>
                <span className="text-[15px] font-semibold">{mk.result.paste}</span>
              </button>
            </div>
            {paste && <textarea aria-label={mk.result.paste} rows={4} value={text} onChange={(e) => setText(e.target.value)} className="w-full resize-none rounded-[14px] border border-line2 bg-card px-3.5 py-3 text-[15px]" />}
            <div className="text-[13px] leading-[1.4] text-muted">{mk.result.pasteHint}</div>
          </div>
          <label className="flex cursor-pointer items-start gap-3 text-sm leading-[1.4]">
            <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="m-0 h-[22px] w-[22px] shrink-0 accent-primary" />
            <span>{mk.result.share}</span>
          </label>
          {err && <ErrorNote text={err} />}
        </div>
      )}
      <Grow />
      {!done && (
        <div className="mt-5 flex flex-col gap-2.5">
          <Button disabled={!valid || busy} onClick={submit}>{busy ? mk.diagnostic.making : passed ? mk.result.submitPassed : mk.result.submitFailed}</Button>
          <div className="flex items-center justify-center gap-1.5 text-[13px] text-muted">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
            {mk.result.private}
          </div>
        </div>
      )}
    </>
  );
}

// ---------- 7. Retake plan ----------
export function Retake({ res, data, retakeDate, score, predicted, onStart, onRestart }: {
  res: PlanResponse; data: CourseResponse; retakeDate: string; score: number; predicted: number | null;
  onStart: (t: Topic | null) => void; onRestart: () => void;
}) {
  const weight = new Map(data.topics.map((t) => [t.id, t.exam_weight]));
  const ranked = [...res.mastery].sort((a, b) => (weight.get(b.topic_id) ?? 0) * (1 - b.score) - (weight.get(a.topic_id) ?? 0) * (1 - a.score));
  const weak = ranked.slice(0, 2);
  const mins = new Map<string, number>();
  for (const it of res.plan.items) if (it.activity !== "mock") mins.set(it.topic_id, (mins.get(it.topic_id) ?? 0) + it.minutes);
  const all = [...mins.values()].reduce((s, v) => s + v, 0) || 1;
  const share = (id: string) => Math.round(((mins.get(id) ?? 0) / all) * 100);
  const s1 = share(weak[0]?.topic_id ?? ""), s2 = weak[1] ? share(weak[1].topic_id) : 0;
  const days = byDate(res.plan.items).slice(0, 5).map(([date, items]) => ({
    day: mk.shortDay(date),
    what: items.some((x) => x.activity === "mock") ? mk.plan.mock : items.map((x) => x.topic_name).join(", "),
    min: mk.plan.minutes(items.reduce((s, x) => s + x.minutes, 0)),
  }));
  const pct = (id: string) => Math.round((weight.get(id) ?? 0) * 100);
  return (
    <>
      <BigHeader eyebrow={data.course.name} title={mk.retake.title} num={daysLeft(retakeDate)} numLabel={mk.plan.daysTo(daysLeft(retakeDate), retakeDate)} />
      <p className="m-0 mt-4 text-[15px] leading-[1.45]">{mk.retake.close(score, weak.length)}</p>
      <Card className="mt-4 grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-0.5"><span className="text-xs text-muted">{mk.retake.predicted}</span><span className="text-2xl font-bold">{predicted ?? "—"}</span></div>
        <div className="flex flex-col gap-0.5"><span className="text-xs text-muted">{mk.retake.actual}</span><span className="text-2xl font-bold text-weak-ink">{score}</span></div>
      </Card>
      {weak.length > 0 && (
        <Card className="mt-4 flex flex-col gap-2.5">
          <div className="text-[15px] font-semibold">{mk.retake.whereTime}</div>
          <div className="flex h-7 overflow-hidden rounded-lg text-xs font-semibold">
            <div className="flex items-center truncate bg-weak pl-2 text-white" style={{ width: `${s1}%` }}>{weak[0].topic_name}</div>
            {weak[1] && <div className="flex items-center truncate bg-[#E59A63] pl-2 text-[#3B1704]" style={{ width: `${s2}%` }}>{weak[1].topic_name}</div>}
            <div className="flex grow items-center truncate bg-[#DDDACF] pl-2 text-ink2">{mk.retake.rest}</div>
          </div>
          <div className="text-[13px] leading-[1.4] text-muted">
            {mk.retake.weakest(`${weak[0].topic_name} (${pct(weak[0].topic_id)}% од испитот)`, weak[1] ? `${weak[1].topic_name} (${pct(weak[1].topic_id)}%)` : undefined)}
          </div>
        </Card>
      )}
      <Card className="mt-4 flex flex-col px-4 py-1.5">
        {days.map((d, k) => (
          <div key={k} className={`flex min-h-[46px] items-center gap-2.5 ${k < days.length - 1 ? "border-b border-track" : ""}`}>
            <span className="w-16 shrink-0 text-[13px] font-semibold text-muted">{d.day}</span>
            <span className="flex-1 text-sm">{d.what}</span>
            <span className="text-[13px] text-muted">{d.min}</span>
          </div>
        ))}
      </Card>
      <Grow />
      <div className="mt-4 flex flex-col gap-2.5">
        <Button onClick={() => onStart(data.topics.find((t) => t.id === weak[0]?.topic_id) ?? null)}>{mk.retake.start}</Button>
        <button onClick={onRestart} className="cursor-pointer py-1 text-[13px] text-muted underline">{mk.course.restart}</button>
      </div>
    </>
  );
}
