// Day-by-day lesson plan. Code decides WHAT and WHEN (topics ranked by weight × (1 − mastery),
// minutes, mock days: lib/logic/plan.ts). Qwen only writes each day's lesson: which lectures and
// exercises to open and 2-4 concrete steps. Any failure falls back to a lesson made by code.
import { createHash } from "node:crypto";
import { chatModel, llmChat, withLock } from "@/lib/ai/litellm";
import { buildPlan } from "@/lib/logic/plan";
import { db } from "@/lib/server";
import type { LessonDay, LessonPlanResponse, Mastery, PlanItem, Topic } from "@/lib/types";

const DAYS_SHOWN = 14;

type Refs = { lectures: string[]; exercises: string[] };

// Lecture / exercise lines per topic, read from chunk sources ("Предавање N: …\nВежби N: …").
async function refsByTopic(courseId: string): Promise<Map<string, Refs>> {
  const { data, error } = await db().from("chunks").select("topic_id, source").eq("course_id", courseId);
  if (error) throw error;
  const out = new Map<string, Refs>();
  for (const row of data ?? []) {
    if (!row.topic_id) continue;
    const r = out.get(row.topic_id) ?? { lectures: [], exercises: [] };
    for (const line of String(row.source).split("\n")) {
      if (line.startsWith("Предавање") && !r.lectures.includes(line)) r.lectures.push(line);
      if (line.startsWith("Вежби") && !r.exercises.includes(line)) r.exercises.push(line);
    }
    out.set(row.topic_id, r);
  }
  const num = (s: string) => Number(s.match(/\d+/)?.[0] ?? 0);
  for (const r of out.values()) { r.lectures.sort((a, b) => num(a) - num(b)); r.exercises.sort((a, b) => num(a) - num(b)); }
  return out;
}

function byDate(items: PlanItem[]) {
  const m = new Map<string, PlanItem[]>();
  for (const it of items) m.set(it.date, [...(m.get(it.date) ?? []), it]);
  return [...m.entries()].slice(0, DAYS_SHOWN);
}

function codeDay(date: string, items: PlanItem[], refs: Map<string, Refs>): LessonDay {
  const minutes = items.reduce((s, it) => s + it.minutes, 0);
  if (items.some((it) => it.activity === "mock")) {
    return { date, topic_ids: [], title: "Пробен испит", lectures: [], exercises: [], minutes, mock: true,
      tasks: ["Реши го пробниот испит со мерење време.", "Отвори „Провери оценување“ за секоја задача и запиши ги грешките.", "Повтори ги темите каде изгуби најмногу поени."] };
  }
  const topics = items.map((it) => it.topic_id);
  const lectures = topics.flatMap((t) => refs.get(t)?.lectures ?? []);
  const exercises = topics.flatMap((t) => refs.get(t)?.exercises ?? []);
  const review = items.some((it) => it.activity === "review");
  return {
    date, topic_ids: topics, title: items.map((it) => it.topic_name).join(" + "), minutes, mock: false,
    lectures: [...new Set(lectures)], exercises: [...new Set(exercises)],
    tasks: review
      ? ["Прелистај ги белешките од предавањата погоре.", "Реши ги прашањата каде грешеше претходно.", "Направи краток преглед на формулите и дефинициите."]
      : items.map((it) => `${it.topic_name}: прочитај го предавањето, па реши ${Math.max(3, Math.round(it.minutes / 5))} прашања во апликацијата.`),
  };
}

interface RawDay { date?: string; title?: string; lectures?: unknown; exercises?: unknown; tasks?: unknown }

function parseDays(text: string): RawDay[] {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fence ? fence[1] : text;
  const start = body.search(/[\[{]/);
  const json = JSON.parse(start > 0 ? body.slice(start) : body) as { days?: RawDay[] } | RawDay[];
  return Array.isArray(json) ? json : json.days ?? [];
}

// Qwen sometimes slips into Chinese characters mid-sentence; such lines are dropped.
const CJK = /[\u3000-\u9fff\uac00-\ud7af]/;
const strs = (x: unknown, max: number) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string" && s.trim() !== "" && !CJK.test(s)).map((s) => s.trim()).slice(0, max) : []);

// Model output is trusted only where it matches the code plan: same dates, lecture and exercise
// names only from the list it was given. Anything missing comes from the code-made day.
function merge(code: LessonDay[], raw: RawDay[]): LessonDay[] {
  const byDateRaw = new Map(raw.filter((d) => d.date).map((d) => [d.date!, d]));
  return code.map((c) => {
    const r = byDateRaw.get(c.date);
    if (!r || c.mock) return c;
    const pick = (given: unknown, allowed: string[]) => {
      const names = strs(given, 4);
      const ok = allowed.filter((a) => names.some((n) => a === n || a.startsWith(n) || n.startsWith(a.split(":")[0])));
      return ok.length ? ok : allowed;
    };
    const tasks = strs(r.tasks, 4);
    return {
      ...c,
      title: typeof r.title === "string" && r.title.trim() && !CJK.test(r.title) ? r.title.trim().slice(0, 80) : c.title,
      lectures: pick(r.lectures, c.lectures),
      exercises: pick(r.exercises, c.exercises),
      tasks: tasks.length >= 2 ? tasks : c.tasks,
    };
  });
}

function prompt(courseName: string, examDate: string, days: LessonDay[], items: [string, PlanItem[]][], mastery: Map<string, number>) {
  const plan = days.map((d, i) => ({
    date: d.date,
    mock: d.mock,
    topics: items[i][1].filter((it) => it.activity !== "mock").map((it) => ({ name: it.topic_name, minutes: it.minutes, mastery_percent: Math.round((mastery.get(it.topic_id) ?? 0.5) * 100), activity: it.activity })),
    allowed_lectures: d.lectures,
    allowed_exercises: d.exercises,
  })).filter((d) => !d.mock);
  return [
    { role: "system" as const, content: "Ти си асистент за учење на ФИНКИ. Пишуваш кратки, конкретни дневни лекции на македонски јазик (кирилица; технички термини може на англиски; без кинески или руски зборови). Одговараш САМО со JSON, без друг текст." },
    { role: "user" as const, content:
`Предмет: ${courseName}. Испит: ${examDate}.
Распоредот (датуми, теми, минути) е веќе одреден и НЕ го менуваш. За секој ден напиши лекција:
- "title": наслов на денот, до 8 зборови
- "lectures": кои предавања да ги отвори (избери САМО од allowed_lectures, точен текст)
- "exercises": кои аудиториски вежби (САМО од allowed_exercises, точен текст; празна листа ако нема)
- "tasks": 2 до 4 конкретни чекори (што да прочита, што да пресмета, кои поими да ги провери). Помало знаење = повеќе основи.

Распоред:
${JSON.stringify(plan)}

Врати: {"days":[{"date":"YYYY-MM-DD","title":"...","lectures":["..."],"exercises":["..."],"tasks":["...","..."]}]}` },
  ];
}

// generate:false only reads the cache: on a miss it returns the code plan with pending:true, and the
// caller runs a generate:true call in the background (Qwen can take 60-120s+, more than a request should wait).
export interface LessonPlanOptions { generate?: boolean; timeoutMs?: number; lockWaitMs?: number }

export async function lessonPlan(courseId: string, courseName: string, examDate: string, topics: Topic[], mastery: Mastery[],
  { generate = true, timeoutMs = 85000, lockWaitMs = 20000 }: LessonPlanOptions = {}): Promise<LessonPlanResponse> {
  const plan = buildPlan({ userId: "", courseId, examDate, kind: "initial", topics, mastery });
  const items = byDate(plan.items);
  const refs = await refsByTopic(courseId);
  const code = items.map(([date, its]) => codeDay(date, its, refs));
  if (!process.env.LITELLM_BASE_URL || !chatModel()) return { days: code, source: "code", reason: "not configured" };

  const sb = db();
  const key = createHash("sha256").update(JSON.stringify([courseId, chatModel(), items.map(([d, its]) => [d, its.map((i) => [i.topic_id, i.minutes, i.activity])])])).digest("hex");
  const { data: cached } = await sb.from("lesson_plans").select("days, model").eq("key", key).maybeSingle();
  if (cached) return { days: cached.days as LessonDay[], source: "ai", model: cached.model as string, cached: true };
  if (!generate) return { days: code, source: "code", pending: true };

  const m = new Map(mastery.map((x) => [x.topic_id, x.score]));
  try {
    const text = await withLock("qwen", Math.ceil(timeoutMs / 1000) + 20, lockWaitMs, () => llmChat(prompt(courseName, examDate, code, items, m), timeoutMs));
    if (text === null) return { days: code, source: "code", reason: "model busy" };
    const raw = parseDays(text);
    if (!raw.length) throw new Error(`no days in model output: ${text.slice(0, 120)}`);
    const days = merge(code, raw);
    await sb.from("lesson_plans").upsert({ key, course_id: courseId, days, model: chatModel() });
    return { days, source: "ai", model: chatModel() };
  } catch (e) {
    console.error("lessonPlan: model failed, using code plan", e);
    return { days: code, source: "code", reason: e instanceof Error ? e.message.slice(0, 200) : "error" };
  }
}
