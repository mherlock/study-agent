"use client";
// /admin: admins create and update courses: name, exam date, topics, material files, past exam
// questions, then "prepare" (embed + write practice questions and mock-exam variants).
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { adminApi, api, auth } from "@/lib/client";
import { mk } from "@/lib/i18n/mk";
import type { AdminCourse, AuthUserInfo } from "@/lib/types";
import { Login } from "@/components/Auth";
import { Button, Card, ErrorNote, Spinner } from "@/components/ui";

const input = "h-11 w-full rounded-xl border border-line2 bg-card px-3 text-[15px] text-ink";
const small = "cursor-pointer border-0 bg-transparent p-0 text-[13px] font-semibold text-primary";

export default function Admin() {
  const [who, setWho] = useState<AuthUserInfo | null | undefined>(undefined);
  const check = useCallback(() => api.me().then((r) => setWho(r.user)).catch(() => setWho(null)), []);
  useEffect(() => { check(); }, [check]);

  if (who === undefined) return <Spinner label={mk.loading} />;
  if (!who) return <Login onDone={check} />;
  if (who.role !== "admin") {
    return (
      <div className="flex flex-col gap-4">
        <ErrorNote text={mk.admin.notAdmin} />
        <Link href="/" className="text-sm font-semibold text-primary">{mk.admin.toApp}</Link>
        <button className={small} onClick={() => auth().signOut().then(() => setWho(null))}>{mk.auth.logout}</button>
      </div>
    );
  }
  return <Courses email={who.email} onLogout={() => auth().signOut().then(() => setWho(null))} />;
}

function Courses({ email, onLogout }: { email: string; onLogout: () => void }) {
  const [courses, setCourses] = useState<AdminCourse[] | null>(null);
  const [sel, setSel] = useState<string>("new");
  const [err, setErr] = useState("");
  const reload = useCallback((select?: string) => adminApi.courses().then((r) => {
    setCourses(r.courses);
    setSel((cur) => select ?? (cur === "new" && r.courses.length ? r.courses[0].id : cur));
  }).catch((e) => setErr((e as Error).message)), []);
  useEffect(() => { reload(); }, [reload]);

  if (err) return <ErrorNote text={err} />;
  if (!courses) return <Spinner label={mk.loading} />;
  const course = courses.find((c) => c.id === sel) ?? null;
  return (
    <div className="flex flex-col gap-5">
      <div className="-mt-8 flex items-center justify-between gap-3 text-[13px] text-muted">
        <span className="truncate">{email}</span>
        <span className="flex shrink-0 gap-3"><Link href="/" className={`${small} no-underline`}>{mk.admin.toApp}</Link><button className={small} onClick={onLogout}>{mk.auth.logout}</button></span>
      </div>
      <h1 className="m-0 text-[26px] font-bold leading-[1.15]">{mk.admin.title}</h1>
      <select value={sel} onChange={(e) => setSel(e.target.value)} className={input}>
        {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        <option value="new">{mk.admin.newCourse}</option>
      </select>
      <CourseForm key={course?.id ?? "new"} course={course} onSaved={reload} />
      {course && (
        <>
          <Materials course={course} onChange={() => reload(course.id)} />
          <PastQuestions course={course} onChange={() => reload(course.id)} />
          <Prepare course={course} onChange={() => reload(course.id)} />
          <button className={`${small} self-start text-weak`} onClick={async () => {
            if (!confirm(mk.admin.delConfirm(course.name))) return;
            await adminApi.deleteCourse(course.id);
            setSel("new");
            reload();
          }}>{mk.admin.del}</button>
        </>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="flex flex-col gap-3">
      <div className="text-[15px] font-semibold">{title}</div>
      {children}
    </Card>
  );
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setMsg("");
    try {
      setMsg((await fn()) || mk.admin.saved);
    } catch (e) {
      setMsg(`${mk.errors.generic} (${(e as Error).message})`);
    } finally {
      setBusy(false);
    }
  };
  return { busy, msg, setMsg, run };
}

type TopicRow = { id?: string; name: string; pct: string };

function CourseForm({ course, onSaved }: { course: AdminCourse | null; onSaved: (id?: string) => void }) {
  const [name, setName] = useState(course?.name ?? "");
  const [date, setDate] = useState(course?.exam_date ?? "");
  const [rows, setRows] = useState<TopicRow[]>(course?.topics.map((t) => ({ id: t.id, name: t.name, pct: String(Math.round(t.exam_weight * 100)) })) ?? [{ name: "", pct: "" }]);
  const a = useAction();
  const sum = rows.reduce((s, r) => s + (Number(r.pct) || 0), 0);
  const topics = rows.filter((r) => r.name.trim()).map((r) => ({ id: r.id, name: r.name.trim(), weight: (Number(r.pct) || 0) / 100 }));
  const save = () => a.run(async () => {
    if (course) {
      await adminApi.updateCourse({ id: course.id, name, exam_date: date || null, topics });
      onSaved(course.id);
    } else {
      const r = await adminApi.createCourse({ name, exam_date: date || null, topics });
      onSaved(r.course.id);
    }
  });
  return (
    <Section title={mk.admin.course}>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">{mk.admin.name}
        <input value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">{mk.admin.examDate}
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={input} />
      </label>
      <div className="text-sm font-semibold">{mk.admin.topics}</div>
      {rows.map((r, i) => (
        <div key={i} className="flex gap-2">
          <input placeholder={mk.admin.topicName} value={r.name} className={`${input} flex-1`}
            onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
          <input inputMode="numeric" placeholder="%" value={r.pct} className={`${input} w-16 text-right`}
            onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, pct: e.target.value.replace(/[^0-9.]/g, "") } : x))} />
        </div>
      ))}
      <div className="flex items-center justify-between text-[13px] text-muted">
        <button className={small} onClick={() => setRows([...rows, { name: "", pct: "" }])}>{mk.admin.addTopic}</button>
        <span className={Math.round(sum) === 100 ? "" : "text-weak"}>{mk.admin.weightSum(Math.round(sum))}</span>
      </div>
      <Button disabled={a.busy || !name.trim()} onClick={save}>{a.busy ? mk.admin.busy : course ? mk.admin.save : mk.admin.create}</Button>
      {a.msg && <div className="text-[13px] text-muted">{a.msg}</div>}
    </Section>
  );
}

function TopicSelect({ course, value, onChange }: { course: AdminCourse; value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={input}>
      <option value="">{mk.admin.topicAuto}</option>
      {course.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select>
  );
}

function Materials({ course, onChange }: { course: AdminCourse; onChange: () => void }) {
  const [topic, setTopic] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [srcName, setSrcName] = useState("");
  const [text, setText] = useState("");
  const a = useAction();
  const upload = () => a.run(async () => {
    let n = 0;
    for (const f of files) {
      const r = await adminApi.addMaterial({ courseId: course.id, topicId: topic || null, source: f.name, text: await f.text(), replace: true });
      n += r.chunks;
    }
    if (text.trim()) {
      const r = await adminApi.addMaterial({ courseId: course.id, topicId: topic || null, source: srcName.trim() || "текст", text, replace: true });
      n += r.chunks;
    }
    setFiles([]);
    setText("");
    setSrcName("");
    onChange();
    return mk.admin.chunks(n);
  });
  return (
    <Section title={mk.admin.materials}>
      <div className="text-[13px] leading-[1.4] text-muted">{mk.admin.materialsHint}</div>
      {course.sources.map((s) => (
        <div key={s.source} className="flex items-center justify-between gap-2 text-sm">
          <span className="truncate">{s.source}</span>
          <span className="flex shrink-0 items-center gap-3 text-[13px] text-muted">{mk.admin.chunks(s.chunks)}
            <button className={small} onClick={() => a.run(async () => { await adminApi.deleteMaterial(course.id, s.source); onChange(); })}>{mk.admin.remove}</button>
          </span>
        </div>
      ))}
      <TopicSelect course={course} value={topic} onChange={setTopic} />
      <input type="file" multiple accept=".txt,.md,text/plain,text/markdown" onChange={(e) => setFiles([...(e.target.files ?? [])])} className="text-sm" />
      <input placeholder={mk.admin.pasteName} value={srcName} onChange={(e) => setSrcName(e.target.value)} className={input} />
      <textarea placeholder={mk.admin.pasteText} value={text} onChange={(e) => setText(e.target.value)} rows={4}
        className="w-full rounded-xl border border-line2 bg-card p-3 text-[15px] text-ink" />
      <Button variant="secondary" disabled={a.busy || (!files.length && !text.trim())} onClick={upload}>{a.busy ? mk.admin.busy : mk.admin.upload}</Button>
      {a.msg && <div className="text-[13px] text-muted">{a.msg}</div>}
    </Section>
  );
}

type PastIn = { text: string; points?: number; year?: number | null; topic?: string | null; topicId?: string | null };

function PastQuestions({ course, onChange }: { course: AdminCourse; onChange: () => void }) {
  const [text, setText] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [points, setPoints] = useState("10");
  const [topic, setTopic] = useState("");
  const a = useAction();
  const add = (items: PastIn[]) => a.run(async () => {
    const r = await adminApi.addPast({ courseId: course.id, items });
    setText("");
    onChange();
    return `+${r.inserted}`;
  });
  const fromText = () => add(text.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean)
    .map((t) => ({ text: t, points: Number(points) || 10, year: Number(year) || null, topicId: topic || null })));
  const fromJson = async (f: File) => {
    try {
      const raw = JSON.parse(await f.text());
      const items = (Array.isArray(raw) ? raw : raw.pastQuestions ?? []) as PastIn[];
      add(items);
    } catch {
      a.setMsg(mk.errors.generic);
    }
  };
  return (
    <Section title={`${mk.admin.past} (${course.pastQuestions})`}>
      <div className="text-[13px] leading-[1.4] text-muted">{mk.admin.pastHint}</div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6}
        className="w-full rounded-xl border border-line2 bg-card p-3 text-[15px] text-ink" />
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-[13px] font-semibold">{mk.admin.year}
          <input inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} className={input} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold">{mk.admin.points}
          <input inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value)} className={input} />
        </label>
      </div>
      <TopicSelect course={course} value={topic} onChange={setTopic} />
      <Button variant="secondary" disabled={a.busy || !text.trim()} onClick={fromText}>{a.busy ? mk.admin.busy : mk.admin.addPast}</Button>
      <input type="file" accept=".json,application/json" onChange={(e) => e.target.files?.[0] && fromJson(e.target.files[0])} className="text-sm" />
      {a.msg && <div className="text-[13px] text-muted">{a.msg}</div>}
    </Section>
  );
}

const TARGET_PER_TOPIC = 12;

function Prepare({ course, onChange }: { course: AdminCourse; onChange: () => void }) {
  const [log, setLog] = useState<string[]>([]);
  const a = useAction();
  const say = (s: string) => setLog((l) => [...l, s]);
  const go = () => a.run(async () => {
    setLog([]);
    for (let left = course.unembedded; left > 0;) {
      const r = await adminApi.embed(course.id);
      left = r.remaining;
      say(`embed: +${r.embedded}, ${left} left`);
      if (!r.embedded) break;
    }
    // Topics are known only after embedding assigns chunks, so re-read the course.
    const fresh = (await adminApi.courses()).courses.find((c) => c.id === course.id) ?? course;
    for (const t of fresh.topics) {
      for (let have = t.questions; have < TARGET_PER_TOPIC && t.chunks > 0;) {
        const r = await adminApi.generate({ topicId: t.id, n: 6 }).catch((e) => { say(`${t.name}: ${(e as Error).message}`); return null; });
        if (!r?.inserted) break;
        have += r.inserted;
        say(`${t.name}: ${have} ${mk.admin.topicStats(t.chunks, have).split("·")[1]?.trim() ?? ""}`);
      }
    }
    let i = 0;
    for (const id of fresh.pastWithoutVariant) {
      await adminApi.generate({ pastQuestionId: id }).catch((e) => say(`variant: ${(e as Error).message}`));
      say(`${mk.admin.past}: ${++i}/${fresh.pastWithoutVariant.length}`);
    }
    onChange();
    return mk.admin.done;
  });
  return (
    <Section title={mk.admin.prepare}>
      <div className="text-[13px] leading-[1.4] text-muted">{mk.admin.prepareHint}</div>
      <div className="text-[13px] text-ink2">{mk.admin.stats(course.chunks, course.unembedded, course.pastQuestions, course.pastWithoutVariant.length)}</div>
      {course.topics.map((t) => (
        <div key={t.id} className="flex justify-between gap-2 text-[13px]">
          <span className="truncate">{t.name}</span><span className="shrink-0 text-muted">{mk.admin.topicStats(t.chunks, t.questions)}</span>
        </div>
      ))}
      <Button disabled={a.busy} onClick={go}>{a.busy ? mk.admin.busy : mk.admin.prepareBtn}</Button>
      {log.length > 0 && <pre className="m-0 max-h-48 overflow-auto whitespace-pre-wrap text-xs text-muted">{log.join("\n")}</pre>}
      {a.msg && <div className="text-[13px] text-muted">{a.msg}</div>}
    </Section>
  );
}
