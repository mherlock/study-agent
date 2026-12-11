-- Frozen schema for the hackathon. Only person 3 changes it, and lib/types.ts with it.
-- Embedding size 768: Google gemini-embedding-001 with outputDimensionality=768
-- (3072 is too big for a pgvector HNSW index, max 2000). If the team picks a
-- model with another size, change vector(768) here and in match_chunks before seeding.

create extension if not exists vector with schema extensions;

create table courses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  exam_date date
);

create table topics (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  name text not null,
  exam_weight real not null default 0 check (exam_weight between 0 and 1)
);

create table chunks (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  topic_id uuid references topics(id) on delete set null,
  content text not null,
  source text not null,
  page int,
  embedding vector(768)
);
create index chunks_embedding_idx on chunks using hnsw (embedding vector_cosine_ops);

create table past_questions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  topic_id uuid references topics(id) on delete set null,
  text text not null,
  points real not null default 0,
  year int
);

create table questions (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references topics(id) on delete cascade,
  type text not null check (type in ('mcq', 'short')),
  prompt text not null,
  options jsonb,
  answer text not null,
  rubric jsonb,
  source_chunk_ids uuid[] not null default '{}'
);

create table attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null references questions(id) on delete cascade,
  answer text not null,
  score real not null check (score between 0 and 1),
  feedback text,
  created_at timestamptz not null default now()
);

create table mastery (
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_id uuid not null references topics(id) on delete cascade,
  score real not null default 0 check (score between 0 and 1),
  primary key (user_id, topic_id)
);

create table plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  kind text not null check (kind in ('initial', 'retake')),
  items jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table exam_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  score real not null,
  passed boolean not null,
  exam_text text,
  created_at timestamptz not null default now()
);

-- Vector search used by retrieval. Returns the closest chunks of one course.
create or replace function match_chunks(
  query_embedding vector(768),
  p_course_id uuid,
  p_topic_id uuid default null,
  match_count int default 5
)
returns table (id uuid, topic_id uuid, content text, source text, page int, similarity float)
language sql stable
set search_path = public, extensions
as $$
  select c.id, c.topic_id, c.content, c.source, c.page,
         1 - (c.embedding <=> query_embedding) as similarity
  from chunks c
  where c.course_id = p_course_id
    and (p_topic_id is null or c.topic_id = p_topic_id)
    and c.embedding is not null
  order by c.embedding <=> query_embedding
  limit match_count;
$$;

-- Row level security: course library is readable by any signed-in user
-- (anonymous login counts); personal rows are visible only to their owner.
alter table courses enable row level security;
alter table topics enable row level security;
alter table chunks enable row level security;
alter table past_questions enable row level security;
alter table questions enable row level security;
alter table attempts enable row level security;
alter table mastery enable row level security;
alter table plans enable row level security;
alter table exam_results enable row level security;

create policy "library read" on courses for select to authenticated using (true);
create policy "library read" on topics for select to authenticated using (true);
create policy "library read" on chunks for select to authenticated using (true);
create policy "library read" on past_questions for select to authenticated using (true);
-- No client policy on questions: they hold answers and rubrics. API routes read
-- them with the service role key and send PublicQuestion (no answer) to the client.

create policy "own rows" on attempts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own rows" on mastery for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own rows" on plans for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own rows" on exam_results for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
