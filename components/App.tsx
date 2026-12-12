"use client";
// The whole demo path as one client-side state machine. Progress lives in localStorage + Supabase,
// per signed-in account (or per device for guests). Students pick a course; admins also get a link to /admin.
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, auth } from "@/lib/client";
import { mk } from "@/lib/i18n/mk";
import type { AuthUserInfo, CourseResponse, CourseSummary, PlanResponse, Topic } from "@/lib/types";
import { ErrorNote, Spinner } from "@/components/ui";
import { AccountBar, Login } from "@/components/Auth";
import { Diagnostic, Mock, PlanView, Practice, Report, Retake, Start } from "@/components/screens";

type Home = { name: "plan" } | { name: "retake" };
type Screen = { name: "start" } | { name: "diagnostic" } | Home | { name: "practice"; topic: Topic; day?: string } | { name: "mock" } | { name: "report" };

interface Saved {
  examDate: string;
  plan?: PlanResponse;
  lastMock?: number;
  retake?: { date: string; plan: PlanResponse; score: number };
}

// undefined = still checking; null = must sign in; "guest" = demo without an account.
type Who = AuthUserInfo | "guest" | null | undefined;

export default function App() {
  const [who, setWho] = useState<Who>(undefined);
  useEffect(() => {
    auth().getSession().then(async ({ data: s }) => {
      if (s.session) {
        const { user } = await api.me().catch(() => ({ user: null }));
        if (user) return setWho(user);
        await auth().signOut();
      }
      setWho(localStorage.getItem("guest") === "1" ? "guest" : null);
    });
  }, []);
  const signedIn = async () => {
    const { user } = await api.me().catch(() => ({ user: null }));
    localStorage.removeItem("guest");
    setWho(user ?? null);
  };
  const logout = async () => {
    await auth().signOut();
    localStorage.removeItem("guest");
    setWho(null);
  };

  if (who === undefined || (who && who !== "guest" && who.role === "admin")) return <><ToAdmin on={!!who} /><Spinner label={mk.loading} /></>;
  if (who === null) return <Login onDone={signedIn} onGuest={() => { localStorage.setItem("guest", "1"); setWho("guest"); }} />;
  const user = who === "guest" ? null : who;
  return <Student key={user?.id ?? "guest"} user={user} onLogout={logout} onLogin={() => { localStorage.removeItem("guest"); setWho(null); }} />;
}

// The admin works on /admin only.
function ToAdmin({ on }: { on: boolean }) {
  const router = useRouter();
  useEffect(() => { if (on) router.replace("/admin"); }, [on, router]);
  return null;
}

function Student({ user, onLogout, onLogin }: { user: AuthUserInfo | null; onLogout: () => void; onLogin: () => void }) {
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [data, setData] = useState<CourseResponse | null>(null);
  const [err, setErr] = useState("");
  const [screen, setScreen] = useState<Screen>({ name: "start" });
  const [saved, setSaved] = useState<Saved | null>(null);
  const [busy, setBusy] = useState(false);

  // Guests keep the old per-device key so the demo path's saved progress still loads.
  const keyFor = (courseId: string) => user ? `study:${user.id}:${courseId}` : `study:${courseId}`;
  const key = data ? keyFor(data.course.id) : "";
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
      const raw = localStorage.getItem(user ? `study:${user.id}:${d.course.id}` : `study:${d.course.id}`);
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
      const plan = await api.plan({ courseId: data.course.id, examDate });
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

  const bar = <AccountBar user={user} onLogout={onLogout} onLogin={onLogin}
    onSwitch={courses.length > 1 && screen.name !== "start" ? () => setScreen({ name: "start" }) : undefined} />;
  if (err) return <>{bar}<ErrorNote text={err} /></>;
  if (!data || busy) return <Spinner label={busy ? mk.diagnostic.making : mk.loading} />;
  const show = (el: React.ReactNode) => <>{["start", "plan", "retake"].includes(screen.name) && bar}{el}</>;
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

  return show(view());
  function view() {
  if (!data) return null;
  switch (screen.name) {
    case "start":
      return <Start key={data.course.id} data={data} courses={courses} onPick={(id) => { setData(null); open(id); }}
        onStart={(d) => { save({ examDate: d }); setScreen({ name: "diagnostic" }); }} />;
    case "diagnostic":
      return <Diagnostic courseId={data.course.id} topics={data.topics} onBack={() => setScreen({ name: "start" })} onDone={() => makePlan(saved!.examDate)} />;
    case "plan":
      return saved?.plan ? <PlanView res={saved.plan} data={data} examDate={saved.examDate}
        onStartToday={practice} onMock={() => setScreen({ name: "mock" })} onReport={() => setScreen({ name: "report" })} onRestart={restart} /> : null;
    case "retake":
      return saved?.retake ? <Retake res={saved.retake.plan} data={data} retakeDate={saved.retake.date} score={saved.retake.score}
        predicted={saved.lastMock ?? null} onStart={practice} onRestart={restart} /> : null;
    case "practice":
      return <Practice topic={screen.topic} onBack={goHome} onFinish={screen.day ? (s) => finishDay(screen.day!, s) : undefined} />;
    case "mock":
      return <Mock data={data} onBack={goHome} onReport={() => setScreen({ name: "report" })}
        onScore={(s) => save({ ...saved!, lastMock: s })} />;
    case "report":
      return <Report data={data} examDate={saved?.examDate ?? data.course.exam_date ?? ""} onBack={() => setScreen(home)}
        onRetake={(plan, date, score) => { save({ ...saved!, retake: { date, plan, score } }); setScreen({ name: "retake" }); }} />;
  }
}
}
