"use client";
// The whole demo path as one client-side state machine. Progress lives in localStorage + Supabase (per device).
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { mk } from "@/lib/i18n/mk";
import type { CourseResponse, PlanResponse, Topic } from "@/lib/types";
import { ErrorNote, Spinner } from "@/components/ui";
import { Diagnostic, Mock, PlanView, Practice, Report, Retake, Start } from "@/components/screens";

type Home = { name: "plan" } | { name: "retake" };
type Screen = { name: "start" } | { name: "diagnostic" } | Home | { name: "practice"; topic: Topic } | { name: "mock" } | { name: "report" };

interface Saved {
  examDate: string;
  plan?: PlanResponse;
  lastMock?: number;
  retake?: { date: string; plan: PlanResponse; score: number };
}

export default function App() {
  const [data, setData] = useState<CourseResponse | null>(null);
  const [err, setErr] = useState("");
  const [screen, setScreen] = useState<Screen>({ name: "start" });
  const [saved, setSaved] = useState<Saved | null>(null);
  const [busy, setBusy] = useState(false);

  const key = data ? `study:${data.course.id}` : "";
  const save = (s: Saved | null) => {
    setSaved(s);
    if (!key) return;
    if (s) localStorage.setItem(key, JSON.stringify(s));
    else localStorage.removeItem(key);
  };

  useEffect(() => {
    api.course().then((d) => {
      setData(d);
      const raw = localStorage.getItem(`study:${d.course.id}`);
      if (raw) {
        const s = JSON.parse(raw) as Saved;
        setSaved(s);
        if (s.retake) setScreen({ name: "retake" });
        else if (s.plan) setScreen({ name: "plan" });
      }
    }).catch((e) => setErr(String(e.message).includes("not found") ? mk.errors.noCourse : mk.errors.generic));
  }, []);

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

  if (err) return <ErrorNote text={err} />;
  if (!data || busy) return <Spinner label={busy ? mk.diagnostic.making : mk.loading} />;
  const home: Home = saved?.retake ? { name: "retake" } : { name: "plan" };
  const goHome = () => {
    // Coming back from practice or a mock: refresh the plan so mastery changes show.
    if (home.name === "plan" && saved) makePlan(saved.examDate);
    else setScreen(home);
  };
  const practice = (t: Topic | null) => t && setScreen({ name: "practice", topic: t });
  const restart = () => { save(null); setScreen({ name: "start" }); };

  switch (screen.name) {
    case "start":
      return <Start data={data} onStart={(d) => { save({ examDate: d }); setScreen({ name: "diagnostic" }); }} />;
    case "diagnostic":
      return <Diagnostic courseId={data.course.id} topics={data.topics} onBack={() => setScreen({ name: "start" })} onDone={() => makePlan(saved!.examDate)} />;
    case "plan":
      return saved?.plan ? <PlanView res={saved.plan} data={data} examDate={saved.examDate}
        onStartToday={practice} onMock={() => setScreen({ name: "mock" })} onReport={() => setScreen({ name: "report" })} onRestart={restart} /> : null;
    case "retake":
      return saved?.retake ? <Retake res={saved.retake.plan} data={data} retakeDate={saved.retake.date} score={saved.retake.score}
        predicted={saved.lastMock ?? null} onStart={practice} onRestart={restart} /> : null;
    case "practice":
      return <Practice topic={screen.topic} onBack={goHome} />;
    case "mock":
      return <Mock data={data} onBack={goHome} onReport={() => setScreen({ name: "report" })}
        onScore={(s) => save({ ...saved!, lastMock: s })} />;
    case "report":
      return <Report data={data} examDate={saved?.examDate ?? data.course.exam_date ?? ""} onBack={() => setScreen(home)}
        onRetake={(plan, date, score) => { save({ ...saved!, retake: { date, plan, score } }); setScreen({ name: "retake" }); }} />;
  }
}
