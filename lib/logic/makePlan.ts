// Loads mastery, builds the plan, stores it. Shared by /api/plan and /api/result.
import { buildPlan } from "@/lib/logic/plan";
import { PRIOR } from "@/lib/logic/mastery";
import { db } from "@/lib/server";
import type { Mastery, PlanResponse, Topic } from "@/lib/types";

export async function makePlan(user: string, courseId: string, examDate: string, kind: "initial" | "retake", topics: Topic[]): Promise<PlanResponse> {
  const sb = db();
  const { data: rows, error } = await sb.from("mastery").select("*").eq("user_id", user).in("topic_id", topics.map((t) => t.id));
  if (error) throw error;
  const mastery = (rows ?? []) as Mastery[];
  const plan = buildPlan({ userId: user, courseId, examDate, kind, topics, mastery });
  const { data: saved, error: e2 } = await sb.from("plans").insert({ user_id: user, course_id: courseId, kind, items: plan.items }).select("id").single();
  if (e2) throw e2;
  plan.id = saved.id;
  const byTopic = new Map(mastery.map((m) => [m.topic_id, m.score]));
  return {
    plan,
    mastery: topics.map((t) => ({ user_id: user, topic_id: t.id, topic_name: t.name, score: byTopic.get(t.id) ?? PRIOR })),
  };
}
