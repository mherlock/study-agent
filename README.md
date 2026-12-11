# Study agent (Студиски агент)

Exam-anchored study planning for students: diagnostic, plan to the exam date, practice
with cited sources, mock exams from past exams, and a retake plan after a failed exam.

Stack: Next.js (TypeScript) on Vercel, Supabase (Postgres + pgvector, anonymous login),
Ollama for the LLM (`lib/ai/ollama.ts`), Google AI Studio for embeddings (`lib/ai/embed.ts`, 768 dims).

## Run locally
```bash
npm install
cp .env.example .env.local   # fill in keys
npm run dev
```
All API routes work without keys: they return stub data from `lib/stubs/data.ts`.

## Database
Apply `supabase/migrations/0001_init.sql` to the Supabase project (SQL editor or `supabase db push`).

## API
| Route | Input | Output |
| --- | --- | --- |
| POST /api/diagnostic | courseId | questions[] |
| POST /api/answer | questionId, answer | score, feedback, citations, mastery |
| POST /api/plan | courseId, examDate | plan, mastery |
| POST /api/practice | topicId, n | questions[] |
| POST /api/mock | courseId | exam |
| POST /api/result | courseId, score, passed, examText? | result, retake plan |

Types for every request and response are in `lib/types.ts`. Team rules are in `AGENTS.md`.

The sample course in the stubs is a placeholder, not real course material.
