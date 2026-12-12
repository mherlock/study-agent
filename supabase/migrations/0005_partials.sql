-- Colloquium partials and editable courses (admin "Уреди предмет").
-- courses.lectures: [{ n, title, exercise, partial }] — one row per lecture of the syllabus;
--   partial 1 or 2 = колоквиум 1 or 2. The exam (испит) covers both.
-- courses.files: names of the question files (.parquet) the course was built from, in order.
-- courses.syllabus_file: name of the syllabus .txt; courses.syllabus: its text (to rebuild).
-- *.file: which question file a chunk / question / past question came from (null = first import).
alter table courses add column if not exists lectures jsonb not null default '[]';
alter table courses add column if not exists files jsonb not null default '[]';
alter table courses add column if not exists syllabus_file text;
alter table courses add column if not exists syllabus text;
alter table chunks add column if not exists file text;
alter table questions add column if not exists file text;
alter table past_questions add column if not exists file text;

-- One-time split of the existing courses: lectures come from the chunk sources
-- ("Предавање N: title" on the first line, "Вежби M: …" on the second). The first half of
-- the lectures (by number, 1..ceil(max/2)) is колоквиум 1, the rest колоквиум 2.
-- AOK: 1–6 / 7–12. Titles with RTF escapes are cleaned in code (lib/logic/partials.ts).
with src as (
  select course_id,
         (regexp_match(source, '^Предавање (\d+): ([^\n]*)'))[1]::int as n,
         (regexp_match(source, '^Предавање (\d+): ([^\n]*)'))[2] as title,
         (regexp_match(source, '\nВежби (\d+)'))[1]::int as ex
  from chunks
), lec as (
  select distinct on (course_id, n) course_id, n, title, ex from src where n is not null order by course_id, n, ex nulls last
), mx as (
  select course_id, max(n) as m from lec group by course_id
)
update courses c set lectures = (
  select jsonb_agg(jsonb_build_object('n', l.n, 'title', l.title, 'exercise', l.ex,
           'partial', case when l.n <= ceil(mx.m / 2.0) then 1 else 2 end) order by l.n)
  from lec l join mx using (course_id) where l.course_id = c.id
)
where c.lectures = '[]'::jsonb and exists (select 1 from lec where lec.course_id = c.id);
