// Function signatures each owner implements. Routes call these; stubs in app/api
// are swapped for real calls one at a time. Signatures change only by team agreement.
import type { Citation, Mastery, PastQuestion, Plan, PlanKind, Question, RubricItem, Topic, UUID } from "@/lib/types";

// ---- Person 1: retrieval and AI ----
export interface RetrievedChunk { id: UUID; topic_id: UUID | null; content: string; source: string; page: number | null; similarity: number }
export type Retrieve = (query: string, courseId: UUID, topicId?: UUID, k?: number) => Promise<RetrievedChunk[]>;
// Writes questions grounded in chunks; every question cites chunk ids or has [] (= unverified).
export type WriteQuestions = (topic: Topic, chunks: RetrievedChunk[], n: number, style?: PastQuestion[]) => Promise<Omit<Question, "id">[]>;
export interface Grade { score: number; feedback: string; rubric: (RubricItem & { earned: number })[]; citations: Citation[] }
export type GradeShort = (question: Question, answer: string, chunks: RetrievedChunk[]) => Promise<Grade>;

// ---- Person 3: data and logic ----
// m_new = m_old + 0.3 * (score - m_old)
export type UpdateMastery = (userId: UUID, topicId: UUID, score: number, diagnosticIndex?: number) => Promise<{ before: number; after: number }>;
// priority = exam_weight * (1 - mastery); most minutes to highest priority; a mock every few days.
export type BuildPlan = (args: { userId: UUID; courseId: UUID; examDate: string; kind: PlanKind; topics: Topic[]; mastery: Mastery[] }) => Plan;
