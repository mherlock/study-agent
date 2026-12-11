<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Study agent: team rules for every coding agent

Hackathon build of a study agent: diagnostic → plan to exam date → practice → mock exam
from past exams → report real result → retake plan. One course, Macedonian UI.

## Contract (frozen at hour 0)
- `lib/types.ts` is the single source of truth for data shapes. Only person 3 changes it,
  together with `supabase/migrations/`. Everyone else imports from it.
- `lib/contracts.ts` holds the function signatures each owner implements.
- Every route in `app/api/*` first returns stub data from `lib/stubs/data.ts`, so the
  frontend never waits. Swap a stub for real logic without changing its response shape.

## Ownership: edit only your own folders
| Person | Area | Folders |
| --- | --- | --- |
| 1 | Retrieval, question writing, grading prompts | `lib/ai/`, `lib/retrieval/`, `scripts/ingest/` |
| 2 | Frontend | `app/(screens)/`, `components/`, `lib/i18n/` |
| 3 | Schema, mastery, plan algorithm, API routes | `lib/types.ts`, `lib/logic/`, `app/api/`, `supabase/` |
| 4 | Tests, AI quality in Macedonian, demo | `tests/`, `docs/demo.md` |

## Rules
- No new dependencies without asking the team.
- All Macedonian UI text lives in `lib/i18n/mk.ts`.
- Mastery is stored 0..1; the UI shows it as a percentage (`mk.mastery`).
- Formulas: mastery `m_new = m_old + 0.3 * (score - m_old)`; plan priority `exam_weight * (1 - mastery)`.
- Questions sent to the browser are `PublicQuestion` (no answer, no rubric).
- AI content cites `source_chunk_ids`; an empty list is shown as unverified.
- Retrieval has a fallback: `RETRIEVAL_FALLBACK=true` sends the whole topic's text instead of vector search.
- Merge to `main` every hour; Vercel preview deploys catch breakage. Run `npm run build` before merging.
- Secrets go in `.env.local` only (see `.env.example`).
