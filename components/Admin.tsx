"use client";
// /admin: an admin uploads a course: its name, the exam-question material (.parquet) and the
// "Содржина на предметната програма" text (lecture and exercise titles). "Готово" builds the course
// (/api/admin/import) and embeds its sources (/api/admin/embed). Existing courses can be deleted.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { adminApi, api, auth } from "@/lib/client";
import { mk } from "@/lib/i18n/mk";
import { parseSyllabus } from "@/lib/ingest/syllabus";
import type { AdminCourse, AuthUserInfo, ImportResponse } from "@/lib/types";
import { AppHeader, Login } from "@/components/Auth";
import { Button, Card, ErrorNote, Page, Spinner } from "@/components/ui";

const input = "h-11 w-full rounded-xl border border-line2 bg-card px-3 text-[15px] text-ink";
const small = "cursor-pointer border-0 bg-transparent p-0 text-[13px] font-semibold text-primary";

export default function Admin({ children }: { children?: ReactNode } = {}) {
  const [who, setWho] = useState<AuthUserInfo | null | undefined>(undefined);
  const check = useCallback(() => api.me().then((r) => setWho(r.user)).catch(() => setWho(null)), []);
  useEffect(() => { check(); }, [check]);
  const logout = () => auth().signOut().then(() => setWho(null));

  if (who === undefined) return <Page><Spinner label={mk.loading} /></Page>;
  if (!who) return <Page size="card"><Login onDone={check} /></Page>;
  if (who.role !== "admin") return <Page><ToStudentApp /></Page>;
  return (
    <>
    <AppHeader email={who.email} onLogout={logout} />
    <Page size="wide">
    <div className="flex flex-col gap-5">
      <div className="-mt-8 flex items-center justify-between gap-3 text-[13px] text-muted lg:hidden">
        <span className="truncate">{who.email}</span>
        <button className={`${small} shrink-0`} onClick={logout}>{mk.auth.logout}</button>
      </div>
      {children ?? <>
      <h1 className="m-0 text-[26px] font-bold leading-[1.15]">{mk.admin.title}</h1>
      <Panel />
      </>}
    </div>
    </Page>
    </>
  );
}

// Everyone except the admin is a student: send them to the student app.
function ToStudentApp() {
  const router = useRouter();
  useEffect(() => { router.replace("/"); }, [router]);
  return <Spinner label={mk.loading} />;
}

function Panel() {
  const [courses, setCourses] = useState<AdminCourse[] | null>(null);
  const [err, setErr] = useState("");
  const reload = useCallback(() => adminApi.courses().then((r) => setCourses(r.courses)).catch((e) => setErr((e as Error).message)), []);
  useEffect(() => { reload(); }, [reload]);
  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
      <div className="lg:col-span-7"><NewCourse onDone={reload} /></div>
      <Card className="flex flex-col gap-3 lg:col-span-5">
        <div className="text-[15px] font-semibold">{mk.admin.courses}</div>
        {err && <ErrorNote text={err} />}
        {!courses && !err && <Spinner label={mk.loading} />}
        {courses?.map((c) => (
          <div key={c.id} className="flex items-start justify-between gap-3">
            <span className="flex flex-col gap-0.5">
              <span className="text-[15px] font-semibold">{c.name}</span>
              <span className="text-[13px] text-muted">{mk.admin.courseStats(c.topics.length, c.pastQuestions, c.chunks)}</span>
            </span>
            <span className="flex shrink-0 items-center gap-4">
            <Link href={`/admin/courses/${c.id}`} className={`${small} no-underline`}>{mk.admin.edit}</Link>
            <button className={`${small} shrink-0 text-weak`} onClick={async () => {
              if (!confirm(mk.admin.delConfirm(c.name))) return;
              await adminApi.deleteCourse(c.id).catch((e) => setErr((e as Error).message));
              reload();
            }}>{mk.admin.del}</button>
            </span>
          </div>
        ))}
      </Card>
    </div>
  );
}

// Only the fields the import uses; BigInt (parquet int64) becomes a number.
const FIELDS = ["id", "type", "question_text", "choices", "single", "numerical_answers", "reference_answer_text", "default_grade", "blanks"];
type Img = { bytes: Uint8Array };
const isImg = (v: unknown): v is Img => !!v && typeof v === "object" && (v as Img).bytes instanceof Uint8Array;
function mime(b: Uint8Array) {
  if (b[0] === 0x89 && b[1] === 0x50) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b[0] === 0x47 && b[1] === 0x49) return "image/gif";
  if (b[0] === 0x52 && b[1] === 0x49) return "image/webp";
  if (b[0] === 0x3c) return "image/svg+xml";
  return "image/png";
}
function base64(b: Uint8Array) {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
// Images live in columns like image_1…image_N (or an "images" list) as { bytes }. Each is uploaded,
// and "<image N>" in the question and its options becomes [[img:URL]], which the student app shows.
export async function readParquet(f: File, onImage: (n: number) => void): Promise<unknown[]> {
  const [{ parquetReadObjects }, { compressors }] = await Promise.all([import("hyparquet"), import("hyparquet-compressors")]);
  const rows = await parquetReadObjects({ file: await f.arrayBuffer(), compressors, utf8: false }); // utf8:false keeps image bytes binary
  const stamp = Date.now().toString(36);
  let uploaded = 0;
  const out = [];
  for (const r of rows) {
    const imgs = new Map<number, Img>();
    for (const [k, v] of Object.entries(r)) {
      const m = k.match(/^image_?(\d+)$/i);
      if (m && isImg(v)) imgs.set(Number(m[1]), v);
      if (/^images?$/i.test(k) && Array.isArray(v)) v.forEach((x, i) => isImg(x) && imgs.set(i + 1, x));
      if (/^image$/i.test(k) && isImg(v)) imgs.set(1, v);
    }
    const row = JSON.parse(JSON.stringify(Object.fromEntries(FIELDS.map((k) => [k, r[k] ?? null])), (_, v) => typeof v === "bigint" ? Number(v) : v));
    if (imgs.size) {
      const urls = new Map<number, string>();
      for (const [n, img] of imgs) {
        const type = mime(img.bytes);
        const { url } = await adminApi.image({ name: `${stamp}-${String(row.id)}-${n}.${type.split("/")[1].replace("svg+xml", "svg")}`, data: base64(img.bytes), type });
        urls.set(n, url);
        onImage(++uploaded);
      }
      const swap = (t: string | null) => t && t.replace(/<\s*image\s*_?(\d+)\s*>/gi, (all, n) => urls.has(Number(n)) ? `[[img:${urls.get(Number(n))}]]` : all);
      row.question_text = swap(row.question_text);
      for (const key of ["choices", "numerical_answers"]) for (const o of row[key] ?? []) o.text = swap(o.text);
      for (const b of row.blanks ?? []) for (const o of b.options ?? []) o.text = swap(o.text);
    }
    out.push(row);
  }
  return out;
}

// File picker styled like the design canvas: grey "Избери фајл" button + the chosen file name.
// The real input stays in the label (visually hidden, still focusable) so keyboard users can use it.
export function FilePick({ accept, name, onPick }: { accept: string; name?: string; onPick: (f: File | null) => void }) {
  return (
    <label className="flex min-w-0 cursor-pointer items-center gap-2.5 font-normal">
      <input type="file" accept={accept} onChange={(e) => onPick(e.target.files?.[0] ?? null)} className="peer sr-only" />
      <span className="flex h-9 shrink-0 items-center rounded-lg border border-[#D6D3C9] bg-[#EFEDE6] px-3 text-[13px] font-semibold text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-primary">{mk.admin.pick}</span>
      <span className={`min-w-0 truncate text-[13px] ${name ? "text-ink" : "text-muted"}`}>{name ?? mk.admin.noFile}</span>
    </label>
  );
}

function NewCourse({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [parquet, setParquet] = useState<File | null>(null);
  const [syllabus, setSyllabus] = useState("");
  const [sylName, setSylName] = useState<string>();
  const [formKey, setFormKey] = useState(0); // bump to remount the file inputs (clears them)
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
        rows = await readParquet(parquet!, (n) => setStatus(mk.admin.images(n)));
      } catch {
        throw new Error(mk.admin.badParquet);
      }
      setStatus(mk.admin.building);
      const r = await adminApi.importCourse({ name: name.trim(), syllabus, rows, file: parquet!.name, syllabusFile: sylName });
      for (let left = r.chunks; left > 0;) {
        setStatus(mk.admin.embedding(left));
        const e = await adminApi.embed(r.courseId);
        left = e.remaining;
        if (!e.embedded) break;
      }
      setResult(r);
      setStatus("");
      setName("");
      setParquet(null);
      setSyllabus("");
      setSylName(undefined);
      setFormKey((k) => k + 1);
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
      <div className="flex flex-col gap-1.5 text-sm font-semibold">{mk.admin.material}
        <FilePick key={`p${formKey}`} accept=".parquet" name={parquet?.name} onPick={setParquet} />
      </div>
      <div className="flex flex-col gap-1.5 text-sm font-semibold">{mk.admin.syllabus}
        <FilePick key={`s${formKey}`} accept=".txt,text/plain" name={sylName} onPick={async (f) => { setSylName(f?.name); setSyllabus(f ? await f.text() : ""); }} />
        <span className="text-[13px] font-normal leading-[1.4] text-muted">{syl ? (nl ? mk.admin.syllabusFound(nl, Object.keys(syl.exercises).length) : mk.admin.noLectures) : mk.admin.syllabusHint}</span>
      </div>
      <div className="text-[13px] text-muted">{mk.admin.replaceNote}</div>
      <Button disabled={busy || !name.trim() || !parquet || !nl} onClick={go}>{busy ? mk.admin.busy : mk.admin.done}</Button>
      {status && <div className="text-[13px] text-muted">{status}</div>}
      {err && <ErrorNote text={err} />}
      {result && (
        <div className="flex flex-col gap-1.5 text-[13px]">
          <div className="font-semibold text-primary">{mk.admin.ready}</div>
          <div className="text-ink2">{mk.admin.readyStats(result.topics.length, result.questions, result.pastQuestions)}</div>
          {result.topics.map((t) => <div key={t.name}>• {t.name} ({t.questions})</div>)}
        </div>
      )}
    </Card>
  );
}
