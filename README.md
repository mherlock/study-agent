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

## Accounts (student and admin)
- Students sign up and sign in on `/` (Supabase Auth, email + password; `/api/auth/signup` creates a confirmed
  account, so no confirmation email). "Пробај без сметка" keeps the old per-device guest demo.
- Personal rows (mastery, attempts, plans, results) are keyed by the account id, or the device id for guests.
- Admins use `/admin` to add a course from three things: its name, the exam-question material (`.parquet`
  in the vezilka-ai/finki-exam-questions Moodle schema, read in the browser with hyparquet) and the
  "Содржина на предметната програма" `.txt` (numbered lecture and exercise titles). "Готово" calls
  `/api/admin/import`: each question goes to its closest lecture (embeddings), the LLM groups lectures into
  topics (fallback: one topic per lecture), sources read "Предавање N: …" + the matching "Вежби N: …",
  then the page embeds the sources. A course with the same name is replaced.
- Make an account admin: `POST /api/admin/promote { "email": "…" }` with the `x-admin-token` header, or in SQL:
  `update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}' where email = '…';`
- Every `/api/admin/*` route accepts either `ADMIN_TOKEN` or a signed-in admin.
