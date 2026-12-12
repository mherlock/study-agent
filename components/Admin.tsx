"use client";
// /admin: an admin uploads a course: its name, the exam-question material (.parquet) and the
// "Содржина на предметната програма" text (lecture and exercise titles). "Готово" builds the course
// (/api/admin/import) and embeds its sources (/api/admin/embed). Existing courses can be deleted.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { adminApi, api, auth } from "@/lib/client";
import { mk } from "@/lib/i18n/mk";
import { parseSyllabus } from "@/lib/ingest/syllabus";
import type { AdminCourse, AuthUserInfo, ImportResponse } from "@/lib/types";
import { Login } from "@/components/Auth";
import { Button, Card, ErrorNote, Spinner } from "@/components/ui";

const input = "h-11 w-full rounded-xl border border-line2 bg-card px-3 text-[15px] text-ink";
const small = "cursor-pointer border-0 bg-transparent p-0 text-[13px] font-semibold text-primary";

export default function Admin() {
  const [who, setWho] = useState<AuthUserInfo | null | undefined>(undefined);
  const check = useCallback(() => api.me().then((r) => setWho(r.user)).catch(() => setWho(null)), []);
  useEffect(() => { check(); }, [check]);
  const logout = () => auth().signOut().then(() => setWho(null));

  if (who === undefined) return <Spinner label={mk.loading} />;
  if (!who) return <Login onDone={check} />;
  if (who.role !== "admin") {
    return (
      <div className="flex flex-col gap-4">
        <ErrorNote text={mk.admin.notAdmin} />
        <Link href="/" className="text-sm font-semibold text-primary">{mk.admin.toApp}</Link>
        <button className={small} onClick={logout}>{mk.auth.logout}</button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <div className="-mt-8 flex items-center justify-between gap-3 text-[13px] text-muted">
        <span className="truncate">{who.email}</span>
        <span className="flex shrink-0 gap-3"><Link href="/" className={`${small} no-underline`}>{mk.admin.toApp}</Link><button className={small} onClick={logout}>{mk.auth.logout}</button></span>
      </div>
      <h1 className="m-0 text-[26px] font-bold leading-[1.15]">{mk.admin.title}</h1>
      <Panel />
    </div>
  );
}

function Panel() {
  const [courses, setCourses] = useState<AdminCourse[] | null>(null);
  const [err, setErr] = useState("");
  const reload = useCallback(() => adminApi.courses().then((r) => setCourses(r.courses)).catch((e) => setErr((e as Error).message)), []);
  useEffect(() => { reload(); }, [reload]);
  return (
    <>
      <NewCourse onDone={reload} />
      <Card className="flex flex-col gap-3">
        <div className="text-[15px] font-semibold">{mk.admin.courses}</div>
        {err && <ErrorNote text={err} />}
        {!courses && !err && <Spinner label={mk.loading} />}
        {courses?.map((c) => (
          <div key={c.id} className="flex items-start justify-between gap-3">
            <span className="flex flex-col gap-0.5">
              <span className="text-[15px] font-semibold">{c.name}</span>
              <span className="text-[13px] text-muted">{mk.admin.courseStats(c.topics.length, c.pastQuestions, c.chunks)}</span>
            </span>
            <button className={`${small} shrink-0 text-weak`} onClick={async () => {
              if (!confirm(mk.admin.delConfirm(c.name))) return;
              await adminApi.deleteCourse(c.id).catch((e) => setErr((e as Error).message));
              reload();
            }}>{mk.admin.del}</button>
          </div>
        ))}
      </Card>
    </>
  );
}

// Only the fields the import uses; BigInt (parquet int64) becomes a number.
const FIELDS = ["id", "type", "question_text", "choices", "single", "numerical_answers", "reference_answer_text", "default_grade", "blanks"];
async function readParquet(f: File): Promise<unknown[]> {
  const [{ parquetReadObjects }, { compressors }] = await Promise.all([import("hyparquet"), import("hyparquet-compressors")]);
  const rows = await parquetReadObjects({ file: await f.arrayBuffer(), compressors });
  return JSON.parse(JSON.stringify(rows.map((r) => Object.fromEntries(FIELDS.map((k) => [k, r[k] ?? null]))), (_, v) => typeof v === "bigint" ? Number(v) : v));
}

function NewCourse({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [parquet, setParquet] = useState<File | null>(null);
  const [syllabus, setSyllabus] = useState("");
  const [status, setStatus] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResponse | null>(null);
  const syl = syllabus ? parseSyllabus(syllabus) : null;
  const nl = syl ? Object.keys(syl.lectures).length : 0;

  const go = async () => {
    setBusy(true);
    setErr("");
    setResult(null);
    try {
      setStatus(mk.admin.reading);
      let rows: unknown[];
      try {
        rows = await readParquet(parquet!);
      } catch {
        throw new Error(mk.admin.badParquet);
      }
      setStatus(mk.admin.building);
      const r = await adminApi.importCourse({ name: name.trim(), syllabus, rows });
      for (let left = r.chunks; left > 0;) {
        setStatus(mk.admin.embedding(left));
        const e = await adminApi.embed(r.courseId);
        left = e.remaining;
        if (!e.embedded) break;
      }
      setResult(r);
      setStatus("");
      onDone();
    } catch (e) {
      setErr((e as Error).message);
      setStatus("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="flex flex-col gap-3">
      <div className="text-[15px] font-semibold">{mk.admin.newCourse}</div>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">{mk.admin.name}
        <input value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">{mk.admin.material}
        <input type="file" accept=".parquet" onChange={(e) => setParquet(e.target.files?.[0] ?? null)} className="text-sm font-normal" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">{mk.admin.syllabus}
        <input type="file" accept=".txt,text/plain" onChange={async (e) => { const f = e.target.files?.[0]; setSyllabus(f ? await f.text() : ""); }} className="text-sm font-normal" />
        <span className="text-[13px] font-normal leading-[1.4] text-muted">{syl ? (nl ? mk.admin.syllabusFound(nl, Object.keys(syl.exercises).length) : mk.admin.noLectures) : mk.admin.syllabusHint}</span>
      </label>
      <div className="text-[13px] text-muted">{mk.admin.replaceNote}</div>
      <Button disabled={busy || !name.trim() || !parquet || !nl} onClick={go}>{busy ? mk.admin.busy : mk.admin.done}</Button>
      {status && <div className="text-[13px] text-muted">{status}</div>}
      {err && <ErrorNote text={err} />}
      {result && (
        <div className="flex flex-col gap-1.5 text-[13px]">
          <div className="font-semibold text-primary">{mk.admin.ready}</div>
          <div className="text-ink2">{mk.admin.readyStats(result.topics.length, result.questions, result.pastQuestions)}</div>
          {result.topics.map((t) => <div key={t.name}>• {t.name} ({t.questions})</div>)}
          <div className="mt-1 whitespace-pre-line text-muted">{result.lectures.map((l) => mk.admin.lectureRow(l.n, l.title, l.questions, l.exercise)).join("\n")}</div>
        </div>
      )}
    </Card>
  );
}
