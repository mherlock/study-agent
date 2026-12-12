-- Finished plan days (a practice session done from the plan), per student (account or device id) and course.
create table if not exists plan_progress (
  user_id uuid not null,
  course_id uuid not null references courses(id) on delete cascade,
  day date not null,
  questions int not null default 0,
  answered int not null default 0,
  gain real not null default 0,
  done_at timestamptz not null default now(),
  primary key (user_id, course_id, day)
);
alter table plan_progress enable row level security; -- server routes use the service role
