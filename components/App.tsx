"use client";
// The whole demo path as one client-side state machine. Progress lives in localStorage + Supabase (per device).
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { mk } from "@/lib/i18n/mk";
import type { CourseResponse, PlanResponse, Topic } from "@/lib/types";
import { ErrorNote, Spinner } from "@/components/ui";
import { Diagnostic, Mock, PlanView, Practice, Report, Start } from "@/components/screens";

type Home = { name: "plan" } | { name: "retake" };
type Screen =
  | { name: "start" } | { name: "diagnostic" } | { name: "plan" } | { name: "practice"; topic: Topic }
  | { name: "mock" } | { name: "report" } | { name: "retake" };

interface Saved { examDate: string; plan: PlanResponse; retake?: { date: string; plan: PlanResponse } }

export default function App() {
  const [data, setData] = useState<CourseResponse | null>(null);
  const [err, setErr] = useState("");
  const [screen, setScreen] = useState<Screen>({ name: "start" });
  const [saved, setSaved] = useState<Saved | null>(null);
  const [busy, setBusy] = useState(false);

  const save = (s: Saved | null) => {
    setSaved(s);
    if (!data) return;
    if (s) localStorage.setItem(`study:${data.course.id}`, JSON.stringify(s));
    else localStorage.removeItem(`study:${data.course.id}`);
  };

  useEffect(() => {
    api.course().then((d) => {
      setData(d);
      const s = localStorage.getItem(`study:${d.course.id}`);
      if (s) {
        const parsed = JSON.parse(s) as Saved;
        setSaved(parsed);
        setScreen(parsed.retake ? { name: "retake" } : { name: "plan" });
      }
    }).catch((e) => setErr(String(e.message).includes("not found") ? mk.errors.noCourse : mk.errors.generic));
  }, []);

  const replan = useCallback(async (examDate: string, retake = false) => {
    if (!data) return;
    setBusy(true);
    try {
      const plan = await api.plan({ courseId: data.course.id, examDate });
      const next: Saved = retake && saved ? { ...saved, retake: { date: examDate, plan } } : { ...(saved ?? {}), examDate, plan, retake: saved?.retake };
      save(next);
      setScreen(retake ? { name: "retake" } : { name: "plan" });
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
  const courseId = data.course.id;
  const home: Home = saved?.retake ? { name: "retake" } : { name: "plan" };

  switch (screen.name) {
    case "start":
      return <Start data={data} onStart={(d) => { save({ examDate: d, plan: { plan: { id: "", user_id: "", course_id: courseId, kind: "initial", items: [] }, mastery: [] } }); setScreen({ name: "diagnostic" }); }} />;
    case "diagnostic":
      return <Diagnostic courseId={courseId} onDone={() => replan(saved!.examDate)} />;
    case "plan":
      return <PlanView res={saved!.plan} topics={data.topics} examDate={saved!.examDate} title={mk.plan.title}
        onPractice={(t) => setScreen({ name: "practice", topic: t })} onMock={() => setScreen({ name: "mock" })}
        onReport={() => setScreen({ name: "report" })} onRefresh={() => replan(saved!.examDate)}
        onRestart={() => { save(null); setScreen({ name: "start" }); }} />;
    case "retake":
      return <PlanView res={saved!.retake!.plan} topics={data.topics} examDate={saved!.retake!.date} title={mk.retake.title} intro={mk.retake.intro}
        onPractice={(t) => setScreen({ name: "practice", topic: t })} onMock={() => setScreen({ name: "mock" })}
        onRefresh={() => replan(saved!.retake!.date, true)} onRestart={() => { save(null); setScreen({ name: "start" }); }} />;
    case "practice":
      return <Practice topic={screen.topic} onBack={() => setScreen(home)} />;
    case "mock":
      return <Mock courseId={courseId} onBack={() => setScreen(home)} />;
    case "report":
      return <Report courseId={courseId} onBack={() => setScreen({ name: "plan" })}
        onRetake={(plan, date) => { save({ ...saved!, retake: { date, plan } }); setScreen({ name: "retake" }); }} />;
  }
}
