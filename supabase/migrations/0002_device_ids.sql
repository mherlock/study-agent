-- Hackathon rescope: no accounts. Each browser sends a random device id (x-device-id header)
-- and server routes (service role) filter personal rows by it. Auth comes back for the pilot.
alter table attempts drop constraint if exists attempts_user_id_fkey;
alter table mastery drop constraint if exists mastery_user_id_fkey;
alter table plans drop constraint if exists plans_user_id_fkey;
alter table exam_results drop constraint if exists exam_results_user_id_fkey;

-- Mock exam questions are generated from past exams; keep the link for "based on year".
alter table questions add column if not exists past_question_id uuid references past_questions(id) on delete set null;
alter table questions add column if not exists points real;
