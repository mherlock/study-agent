"use client";
// /admin/courses/[id] "Уреди предмет": rename a course, add / replace / remove its question files
// (.parquet), replace its syllabus, and move lectures between колоквиум 1 and 2. The split summary
// and "Теми по колоквиум" are computed from the К1/К2 switches as the admin flips them.
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { adminApi } from "@/lib/client";
import { mk } from "@/lib/i18n/mk";
import { parseSyllabus } from "@/lib/ingest/syllabus";
import type { AdminCourseDetail } from "@/lib/types";
import { readParquet } from "@/components/Admin";
import { Button, Card, ErrorNote, Spinner } from "@/components/ui";

const input = "h-11 w-full rounded-xl border border-line2 bg-card px-3 text-[15px] font-normal text-ink";
const fileBtn = "flex h-9 shrink-0 cursor-pointer items-center rounded-lg border border-[#D6D3C9] bg-[#EFEDE6] px-3 text-[13px] font-normal text-ink";
const K1 = { on: "bg-[#2743C4] text-white", soft: "bg-[#E6EAFB] text-[#1F3599]" };
const K2 = { on: "bg-[#C2551A] text-white", soft: "bg-[#FBEBDD] text-[#7A330A]" };

// [1,2,3,5] → "1–3, 5"
function ranges(ns: number[]): string {
  const out: [number, number][] = [];
  for (const n of ns) { const r = out[out.length - 1]; if (r && r[1] === n - 1) r[1] = n; else out.push([n, n]); }
  return out.length ? out.map(([a, b]) => (a === b ? String(a) : `${a}–${b}`)).join(", ") : mk.admin.none;
}

// A hidden file input inside a label styled as a small button.
function FileButton({ label, accept, disabled, onPick }: { label: string; accept: string; disabled?: boolean; onPick: (f: File) => void }) {
  return (
    <label className={`${fileBtn} ${disabled ? "pointer-events-none opacity-50" : ""}`}>
      <input type="file" accept={accept} className="sr-only" disabled={disabled}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPick(f); }} />
      {label}
    </label>
  );
}

export default function EditCourse() {
  const id = String(useParams<{ id: string }>().id ?? "");
  const router = useRouter();
  const [c, setC] = useState<AdminCourseDetail | null>(null);
  const [name, setName] = useState("");
  const [part, setPart] = useState<Record<number, 1 | 2>>({});
  const [syllabus, setSyllabus] = useState<{ text: string; name: string } | null>(null);
  const [status, setStatus] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => adminApi.course(id).then((d) => {
    setC(d);
    setName(d.name);
    setPart(Object.fromEntries(d.lectures.map((l) => [l.n, l.partial])));
  }).catch((e) => setErr((e as Error).message)), [id]);
  useEffect(() => { load(); }, [load]);

  // Runs a file change, then embeds the new sources, then reloads the page data.
  const run = async (label: string, fn: () => Promise<{ chunks?: number; added?: number; skipped?: number }>) => {
    setBusy(true);
    setErr("");
    try {
      setStatus(label);
      const r = await fn();
      for (let left = r.chunks ?? 0; left > 0;) {
        setStatus(mk.admin.embedding(left));
        const e = await adminApi.embed(id);
        left = e.remaining;
        if (!e.embedded) break;
      }
      setStatus(r.added !== undefined ? mk.admin.added(r.added, r.skipped ?? 0) : "");
      await load();
    } catch (e) {
      setErr((e as Error).message);
      setStatus("");
    } finally {
      setBusy(false);
    }
  };
  const rows = async (f: File) => {
    setStatus(mk.admin.reading);
    try { return await readParquet(f, (n) => setStatus(mk.admin.images(n))); } catch { throw new Error(mk.admin.badParquet); }
  };
  const addFile = (f: File, target?: string | null) => run(mk.admin.adding(f.name), async () => {
    const rs = await rows(f);
    setStatus(mk.admin.adding(f.name));
    return adminApi.courseFile(target === undefined
      ? { courseId: id, action: "add", file: f.name, rows: rs }
      : { courseId: id, action: "replace", target, file: f.name, rows: rs });
  });
  const removeFile = (target: string | null, label: string) => {
    if (!confirm(mk.admin.removeConfirm(label))) return;
    run(mk.admin.busy, () => adminApi.courseFile({ courseId: id, action: "remove", target }));
  };

  const save = async () => {
    if (!c) return;
    setBusy(true);
    setErr("");
    try {
      const moved = Object.fromEntries(c.lectures.filter((l) => part[l.n] !== l.partial).map((l) => [String(l.n), part[l.n]]));
      await adminApi.updateCourse({
        id,
        ...(name.trim() !== c.name ? { name: name.trim() } : {}),
        ...(Object.keys(moved).length ? { partials: moved } : {}),
        ...(syllabus ? { syllabus: syllabus.text, syllabusFile: syllabus.name } : {}),
      });
      router.push("/admin");
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  if (!c) return err ? <ErrorNote text={err} /> : <Spinner label={mk.loading} />;

  const lectures = c.lectures;
  const total = lectures.reduce((a, l) => a + l.questions, 0) || 1;
  const topics = c.topics.map((t) => {
    const ps = [...new Set(t.lectures.map((n) => part[n]).filter(Boolean))].sort();
    return { name: t.name, ps: ps.length ? ps : [1, 2] };
  });
  const sums = ([1, 2] as const).map((k) => {
    const ls = lectures.filter((l) => part[l.n] === k);
    const q = ls.reduce((a, l) => a + l.questions, 0);
    return { k, text: mk.admin.partialStats(ls.length, topics.filter((t) => t.ps.includes(k)).length, Math.round((q / total) * 100)) };
  });
  const nsOf = (k: 1 | 2) => lectures.filter((l) => part[l.n] === k).map((l) => l.n);
  const syl = syllabus ? parseSyllabus(syllabus.text) : null;
  const seg = "h-[30px] min-w-10 cursor-pointer rounded-lg border-0 px-2 text-[13px] font-bold";
  const off = "bg-transparent text-muted";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-1">
          <Link href="/admin" className="text-sm font-semibold text-primary no-underline">{mk.admin.back}</Link>
          <h1 className="m-0 text-[26px] font-bold leading-[1.15] lg:text-[34px]">{mk.admin.editTitle}</h1>
        </div>
        <div className="hidden gap-2.5 lg:flex lg:w-[360px]">
          <Button variant="secondary" className="flex-1" onClick={() => router.push("/admin")}>{mk.admin.cancel}</Button>
          <Button className="flex-[2]" disabled={busy || !name.trim()} onClick={save}>{mk.admin.save}</Button>
        </div>
      </div>
      {err && <ErrorNote text={err} />}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-6">
        <div className="flex flex-col gap-5">
          <Card className="flex flex-col gap-3">
            <div className="text-[15px] font-semibold">{mk.admin.data}</div>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">{mk.admin.name}
              <input value={name} onChange={(e) => setName(e.target.value)} className={input} />
            </label>
            <div className="flex flex-col gap-2">
              <div className="text-sm font-semibold">{mk.admin.material}</div>
              {c.files.map((f, i) => {
                const label = f.name ?? mk.admin.firstFile;
                return (
                  <div key={f.name ?? "first"} className="flex items-center gap-2.5 text-sm">
                    <FileButton label={mk.admin.replace} accept=".parquet" disabled={busy} onPick={(file) => addFile(file, f.name)} />
                    <span className="min-w-0 flex-1 truncate">{mk.admin.fileStats(label, f.questions)}</span>
                    {i > 0 && <button disabled={busy} onClick={() => removeFile(f.name, label)}
                      className="min-h-8 shrink-0 cursor-pointer border-0 bg-transparent p-0 text-[13px] font-semibold text-[#A3440F]">{mk.admin.remove}</button>}
                  </div>
                );
              })}
              <label className={`flex h-9 cursor-pointer items-center self-start rounded-lg border border-dashed border-[#B9B5A8] px-3 text-[13px] font-semibold text-primary ${busy ? "pointer-events-none opacity-50" : ""}`}>
                <input type="file" accept=".parquet" className="sr-only" disabled={busy}
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) addFile(f); }} />
                {mk.admin.add}
              </label>
              <div className="text-xs leading-[1.4] text-muted">{mk.admin.appendNote}</div>
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="text-sm font-semibold">{mk.admin.syllabus}</div>
              <div className="flex items-center gap-2.5 text-sm">
                <FileButton label={mk.admin.replace} accept=".txt,text/plain" disabled={busy} onPick={async (f) => setSyllabus({ text: await f.text(), name: f.name })} />
                <span className="min-w-0 truncate">{syl
                  ? mk.admin.syllabusStats(syllabus!.name, Object.keys(syl.lectures).length, Object.keys(syl.exercises).length)
                  : mk.admin.syllabusStats(c.syllabusFile ?? "programa.txt", lectures.length, c.exercises)}</span>
              </div>
              {syl && !Object.keys(syl.lectures).length && <span className="text-[13px] text-weak">{mk.admin.noLectures}</span>}
            </div>
            <div className="text-[13px] leading-[1.4] text-muted">{mk.admin.rebuildNote}</div>
            {status && <div className="text-[13px] text-muted">{status}</div>}
          </Card>
          <Card className="flex flex-col gap-3">
            <div className="text-[15px] font-semibold">{mk.admin.topicsByPartial}</div>
            {topics.map((t) => {
              const both = t.ps.length > 1;
              return (
                <div key={t.name} className="flex justify-between gap-2.5 text-[13px]">
                  <span>{t.name}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${both ? "bg-[#E7E5DD] text-[#3D4350]" : t.ps[0] === 1 ? K1.soft : K2.soft}`}>
                    {both ? "К1 + К2" : `К${t.ps[0]}`}
                  </span>
                </div>
              );
            })}
            <div className="text-xs text-muted">{mk.admin.topicsNote}</div>
          </Card>
        </div>
        <Card className="flex flex-col gap-3">
          <div className="text-[15px] font-semibold">{mk.admin.split}</div>
          {!lectures.length ? <div className="text-[13px] text-muted">{mk.admin.noLecturesYet}</div> : <>
            <div className="text-[13px] leading-[1.4] text-muted">{mk.admin.splitNow(ranges(nsOf(1)), ranges(nsOf(2)))} {mk.admin.splitHint}</div>
            <div className="grid grid-cols-2 gap-2">
              {sums.map((s) => (
                <div key={s.k} className={`flex flex-col gap-0.5 rounded-xl px-3 py-2.5 ${s.k === 1 ? K1.soft : K2.soft}`}>
                  <span className="text-[13px] font-bold">{mk.admin.partialTitle(s.k)}</span>
                  <span className="text-xs">{s.text}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-col">
              {lectures.map((l) => (
                <div key={l.n} className="flex items-center gap-2.5 border-t border-[#F0EEE8] py-2">
                  <span className="flex min-w-0 flex-1 flex-col gap-px">
                    <span className="truncate text-[13px] font-semibold">{l.n}. {l.title}</span>
                    <span className="text-xs text-muted">{mk.admin.lectureMeta(l.questions, l.exercise)}</span>
                  </span>
                  <span className="flex shrink-0 gap-[3px] rounded-[10px] bg-[#E7E5DD] p-[3px]">
                    {([1, 2] as const).map((k) => (
                      <button key={k} aria-label={mk.admin.inPartial(l.n, k)} aria-pressed={part[l.n] === k}
                        onClick={() => setPart({ ...part, [l.n]: k })}
                        className={`${seg} ${part[l.n] === k ? (k === 1 ? K1.on : K2.on) : off}`}>К{k}</button>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </>}
        </Card>
        <div className="flex gap-2.5 lg:hidden">
          <Button variant="secondary" className="flex-1" onClick={() => router.push("/admin")}>{mk.admin.cancel}</Button>
          <Button className="flex-[2]" disabled={busy || !name.trim()} onClick={save}>{mk.admin.save}</Button>
        </div>
      </div>
    </div>
  );
}
