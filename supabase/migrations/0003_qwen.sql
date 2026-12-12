-- Qwen via VEZILKA's LiteLLM: lesson-plan cache, a lock so only one model request runs at a time,
-- and a second embedding column (qwen3-embedding-0.6b, 512 dims) for an A/B against Gemini.

create table if not exists lesson_plans (
  key text primary key,           -- hash of course + code plan; same plan, same lessons
  course_id uuid not null references courses(id) on delete cascade,
  days jsonb not null,
  model text not null,
  created_at timestamptz not null default now()
);
alter table lesson_plans enable row level security;

create table if not exists llm_locks (
  name text primary key,
  locked_until timestamptz not null default 'epoch'
);
alter table llm_locks enable row level security;
insert into llm_locks (name) values ('qwen'), ('qwen-embed') on conflict do nothing;

-- Takes the lock if it is free (or expired). Returns true when this caller holds it.
create or replace function take_llm_lock(p_name text, p_seconds int)
returns boolean language sql volatile
set search_path = public
as $$
  with t as (
    update llm_locks set locked_until = now() + make_interval(secs => p_seconds)
    where name = p_name and locked_until < now()
    returning 1
  ) select exists (select 1 from t);
$$;

create or replace function release_llm_lock(p_name text)
returns void language sql volatile
set search_path = public
as $$ update llm_locks set locked_until = 'epoch' where name = p_name; $$;

alter table chunks add column if not exists embedding_qwen extensions.vector(512);
create index if not exists chunks_embedding_qwen_idx on chunks using hnsw (embedding_qwen extensions.vector_cosine_ops);

create or replace function match_chunks_qwen(
  query_embedding extensions.vector(512),
  p_course_id uuid,
  p_topic_id uuid default null,
  match_count int default 5
)
returns table (id uuid, topic_id uuid, content text, source text, page int, similarity float)
language sql stable
set search_path = public, extensions
as $$
  select c.id, c.topic_id, c.content, c.source, c.page,
         1 - (c.embedding_qwen <=> query_embedding) as similarity
  from chunks c
  where c.course_id = p_course_id
    and (p_topic_id is null or c.topic_id = p_topic_id)
    and c.embedding_qwen is not null
  order by c.embedding_qwen <=> query_embedding
  limit match_count;
$$;
