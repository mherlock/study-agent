"use client";
// The whole demo path as one client-side state machine. Progress lives in localStorage + Supabase,
// per signed-in account; there is no guest mode. Students pick a course; the admin is sent to /admin.
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, auth } from "@/lib/client";
import { mk } from "@/lib/i18n/mk";
import type { AuthUserInfo, CourseResponse, CourseSummary, PlanResponse, Topic, Kolok } from "@/lib/types";
import { ErrorNote, Page, Spinner } from "@/components/ui";
import { AccountBar, AppHeader, Login, type Tab } from "@/components/Auth";
import { daysLeft, Diagnostic, Mock, PlanView, Practice, Report, Retake, Start, todayIso, type CourseProgress } from "@/components/screens";

type Home = { name: "plan" } | { name: "retake" };
type Screen = { name: "start" } | { name: "diagnostic" } | Home | { name: "practice"; topic: Topic; day?: string } | { name: "mock" } | { name: "report" };

interface Saved {
  examDate: string;
  partial?: Kolok; // 1 or 2 = колоквиум, 0/absent = испит
  plan?: PlanResponse;
  lastMock?: number;
  retake?: { date: string; plan: PlanResponse; score: number };
}

// undefined = still checking; null = must sign in.
type Who = AuthUserInfo | null | undefined;

export default function App() {
  const [who, setWho] = useState<Who>(undefined);
  useEffect(() => {
    auth().getSession().then(async ({ data: s }) => {
      if (s.session) {
        const { user } = await api.me().catch(() => ({ user: null }));
        if (user) return setWho(user);
        await auth().signOut();
      }
      setWho(null);
    });
  }, []);
  const signedIn = async () => {
    const { user } = await api.me().catch(() => ({ user: null }));
    setWho(user ?? null);
  };
  const logout = async () => {
    await auth().signOut();
    setWho(null);
  };

  if (who === undefined || (who && who.role === "admin")) return <Page><ToAdmin on={!!who} /><Spinner label={mk.loading} /></Page>;
  if (who === null) return <Page size="card"><Login onDone={signedIn} /></Page>;
  return <Student key={who.id} user={who} onLogout={logout} />;
}

// The admin works on /admin only.
function ToAdmin({ on }: { on: boolean }) {
  const router = useRouter();
  useEffect(() => { if (on) router.replace("/admin"); }, [on, router]);
  return null;
}

function Student({ user, onLogout }: { user: AuthUserInfo; onLogout: () => void }) {
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [data, setData] = useState<CourseResponse | null>(null);
  const [err, setErr] = useState("");
  const [screen, setScreen] = useState<Screen>({ name: "start" });
  const [saved, setSaved] = useState<Saved | null>(null);
  const [busy, setBusy] = useState(false);

  const keyFor = (courseId: string) => `study:${user.id}:${courseId}`;
  const key = data ? keyFor(data.course.id) : "";
  // A course is "in progress" once this student has a plan for it (start screen groups).
  const progressOf = (courseId: string): CourseProgress | null => {
    const raw = localStorage.getItem(keyFor(courseId));
    const s = raw ? (JSON.parse(raw) as Saved) : null;
    const p = s?.retake?.plan ?? s?.plan;
    if (!s || !p) return null;
    const exam = s.retake?.date ?? s.examDate;
    const next = p.plan.items.find((i) => i.date >= todayIso())?.date;
    return {
      examDate: exam, daysLeft: daysLeft(exam),
      today: next ? p.plan.items.filter((i) => i.date === next).length : 0,
      knowledge: p.mastery.length ? p.mastery.reduce((a, m) => a + m.score, 0) / p.mastery.length : 0,
    };
  };
  const save = (s: Saved | null) => {
    setSaved(s);
    if (!key) return;
    if (s) localStorage.setItem(key, JSON.stringify(s));
    else localStorage.removeItem(key);
  };

  const open = useCallback((courseId?: string, jump = true) => {
    // A remembered course that was deleted falls back to the first course.
    api.course(courseId).catch((e) => { if (!courseId) throw e; localStorage.removeItem("courseId"); return api.course(); }).then((d) => {
      setData(d);
      localStorage.setItem("courseId", d.course.id);
      const raw = localStorage.getItem(`study:${user.id}:${d.course.id}`);
      const s = raw ? (JSON.parse(raw) as Saved) : null;
      setSaved(s);
      if (jump && s?.retake) setScreen({ name: "retake" });
      else if (jump && s?.plan) setScreen({ name: "plan" });
      else setScreen({ name: "start" });
    }).catch((e) => {
      setErr(String(e.message).includes("not found") ? mk.errors.noCourse : mk.errors.generic);
    });
  }, [user]);

  useEffect(() => {
    api.courses().then((r) => setCourses(r.courses)).catch(() => {});
    open(localStorage.getItem("courseId") ?? undefined);
  }, [open]);

  const makePlan = useCallback(async (examDate: string) => {
    if (!data) return;
    setBusy(true);
    try {
      const plan = await api.plan({ courseId: data.course.id, examDate, partial: saved?.partial });
      save({ ...(saved ?? { examDate }), examDate, plan });
      setScreen({ name: "plan" });
    } catch {
      setErr(mk.errors.generic);
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, saved]);

  useEffect(() => { window.scrollTo(0, 0); }, [screen]);

  const onSwitch = courses.length > 1 && screen.name !== "start" ? () => setScreen({ name: "start" }) : undefined;
  const bar = <AccountBar user={user} onLogout={onLogout} onSwitch={onSwitch} />;
  const header = (tabs?: Tab[]) => <AppHeader email={user.email} isAdmin={user.role === "admin"} course={data?.course.name}
    tabs={tabs} onSwitch={onSwitch} onLogout={onLogout} />;
  if (err) return <>{header()}<Page>{bar}<ErrorNote text={err} /></Page></>;
  if (!data || busy) return <>{header()}<Page><Spinner label={busy ? mk.diagnostic.making : mk.loading} /></Page></>;
  const home: Home = saved?.retake ? { name: "retake" } : { name: "plan" };
  const goHome = () => {
    // Coming back from practice or a mock: refresh the plan so mastery changes show.
    if (home.name === "plan" && saved) makePlan(saved.examDate);
    else setScreen(home);
  };
  // day: the plan day this session belongs to; finishing it marks that day done.
  const practice = (t: Topic | null, day?: string) => t && setScreen({ name: "practice", topic: t, day });
  const finishDay = (day: string, s: { questions: number; answered: number; gain: number }) => {
    api.progress({ courseId: data!.course.id, done: { day, ...s } }).catch(() => {}).finally(goHome);
  };
  const restart = () => { save(null); setScreen({ name: "start" }); };

  // Desktop tabs once there is a plan. Вежбање opens the first planned topic (no day: it doesn't finish a session).
  const planTopic = () => {
    const p = saved?.retake?.plan ?? saved?.plan;
    const it = p?.plan.items.find((x) => x.activity !== "mock");
    return data?.topics.find((t) => t.id === it?.topic_id) ?? data?.topics[0] ?? null;
  };
  const tabs: Tab[] | undefined = saved?.plan && !["start", "diagnostic"].includes(screen.name) ? [
    { label: mk.nav.plan, active: screen.name === "plan" || screen.name === "retake", onClick: () => (screen.name === "plan" || screen.name === "retake" ? null : goHome()) },
    { label: mk.nav.practice, active: screen.name === "practice", onClick: () => practice(planTopic()) },
    { label: mk.nav.mock, active: screen.name === "mock", onClick: () => setScreen({ name: "mock" }) },
    { label: mk.nav.report, active: screen.name === "report", onClick: () => setScreen({ name: "report" }) },
  ] : undefined;
  const size = ({ start: "wide", diagnostic: "test", plan: "wide", practice: "wide", mock: "wide", retake: "card", report: "card" } as const)[screen.name];
  return (
    <>
      {header(tabs)}
      <Page size={size}>{["start", "plan", "retake"].includes(screen.name) && bar}{view()}</Page>
    </>
  );
  function view() {
  if (!data) return null;
  switch (screen.name) {
    case "start":
      return <Start key={data.course.id} data={data} courses={courses} onPick={(id) => { setData(null); open(id, false); }}
        progressOf={progressOf} onContinue={() => setScreen(saved?.retake ? { name: "retake" } : { name: "plan" })}
        onStart={(d, partial) => { save({ examDate: d, partial }); setScreen({ name: "diagnostic" }); }} />;
    case "diagnostic":
      return <Diagnostic courseId={data.course.id} partial={saved?.partial} topics={data.topics} onBack={() => setScreen({ name: "start" })} onDone={() => makePlan(saved!.examDate)} />;
    case "plan":
      return saved?.plan ? <PlanView res={saved.plan} data={data} examDate={saved.examDate}
        onStartToday={practice} onMock={() => setScreen({ name: "mock" })} onReport={() => setScreen({ name: "report" })} onRestart={restart} /> : null;
    case "retake":
      return saved?.retake ? <Retake res={saved.retake.plan} data={data} retakeDate={saved.retake.date} score={saved.retake.score}
        predicted={saved.lastMock ?? null} onStart={practice} onRestart={restart} /> : null;
    case "practice":
      return <Practice topic={screen.topic} partial={saved?.partial} onBack={goHome} onFinish={screen.day ? (s) => finishDay(screen.day!, s) : undefined} />;
    case "mock":
      return <Mock data={data} partial={saved?.partial} onBack={goHome} onReport={() => setScreen({ name: "report" })}
        onScore={(s) => save({ ...saved!, lastMock: s })} />;
    case "report":
      return <Report data={data} examDate={saved?.examDate ?? data.course.exam_date ?? ""} onBack={() => setScreen(home)}
        onRetake={(plan, date, score) => { save({ ...saved!, retake: { date, plan, score } }); setScreen({ name: "retake" }); }} />;
  }
}
}
