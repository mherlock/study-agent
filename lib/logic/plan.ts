// Study plan computed by code (AI never decides the plan).
// priority = exam_weight * (1 - mastery); minutes split by priority; a mock every 4th day and
// on the day before the exam; the last study day is a review of the two weakest topics.
import type { BuildPlan, } from "@/lib/contracts";
import type { PlanItem, Topic, Mastery } from "@/lib/types";

const DAILY_MINUTES = 90;
const MAX_DAYS = 28;

export function addDays(iso: string, d: number) {
  const date = new Date(iso + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + d);
  return date.toISOString().slice(0, 10);
}

export function today() {
  return new Date().toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000);
}

export function priorities(topics: Topic[], mastery: Pick<Mastery, "topic_id" | "score">[]) {
  const m = new Map(mastery.map((x) => [x.topic_id, x.score]));
  return topics
    .map((t) => ({ topic: t, mastery: m.get(t.id) ?? 0.5, priority: t.exam_weight * (1 - (m.get(t.id) ?? 0.5)) }))
    .sort((a, b) => b.priority - a.priority);
}

export const buildPlan: BuildPlan = ({ userId, courseId, examDate, kind, topics, mastery }) => {
  const start = today();
  const days = Math.max(1, Math.min(MAX_DAYS, daysBetween(start, examDate)));
  const ranked = priorities(topics, mastery).filter((p) => p.topic.exam_weight > 0);
  const total = ranked.reduce((s, p) => s + p.priority, 0) || 1;
  const isMock = (d: number) => days >= 3 && (d === days - 1 || (d > 0 && d % 4 === 3));
  const studyDays = Array.from({ length: days }, (_, d) => d).filter((d) => !isMock(d));
  // Remaining minutes per topic, proportional to priority.
  const budget = studyDays.length * DAILY_MINUTES;
  const remaining = new Map(ranked.map((p) => [p.topic.id, Math.max(20, Math.round((p.priority / total) * budget))]));
  const pr = new Map(ranked.map((p) => [p.topic.id, Math.round(p.priority * 1000) / 1000]));
  const items: PlanItem[] = [];
  const top = ranked[0]?.topic;

  for (let d = 0; d < days; d++) {
    const date = addDays(start, d);
    if (isMock(d) && top) {
      items.push({ date, topic_id: top.id, topic_name: "Пробен испит", minutes: DAILY_MINUTES, activity: "mock", priority: pr.get(top.id) ?? 0 });
      continue;
    }
    const lastStudyDay = d === studyDays[studyDays.length - 1] && days > 2;
    const order = [...ranked].sort((a, b) => (remaining.get(b.topic.id)! - remaining.get(a.topic.id)!));
    let left = DAILY_MINUTES;
    for (const p of order.slice(0, 2)) {
      const want = remaining.get(p.topic.id)!;
      if (left <= 0 || (want <= 0 && left < DAILY_MINUTES)) break;
      const mins = Math.max(15, Math.min(left, want > 0 ? Math.min(want, 60) : left));
      remaining.set(p.topic.id, want - mins);
      left -= mins;
      items.push({ date, topic_id: p.topic.id, topic_name: p.topic.name, minutes: mins, activity: lastStudyDay ? "review" : "practice", priority: pr.get(p.topic.id) ?? 0 });
    }
  }
  return { id: "", user_id: userId, course_id: courseId, kind, items };
};
