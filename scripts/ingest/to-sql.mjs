#!/usr/bin/env node
// Same as /api/admin/load, but as SQL (for the Supabase SQL editor or MCP). Replaces the course by name.
// Usage: node scripts/ingest/bundle.mjs <dir> | node scripts/ingest/to-sql.mjs > load.sql
import { readFileSync } from "node:fs";

const b = JSON.parse(readFileSync(0, "utf8"));
const TAG = "$q$";
const q = (s) => (s === null || s === undefined ? "null" : TAG + String(s).split(TAG).join("") + TAG);
const course = `(select id from courses where name = ${q(b.course.name)})`;
const topic = (name) => (name ? `(select id from topics where course_id = ${course} and name = ${q(name)})` : "null");

const out = [
  `delete from courses where name = ${q(b.course.name)};`,
  `insert into courses (name, exam_date) values (${q(b.course.name)}, ${q(b.course.exam_date)});`,
  `insert into topics (course_id, name, exam_weight) values ${b.topics.map((t) => `(${course}, ${q(t.name)}, ${t.weight})`).join(", ")};`,
];
for (let i = 0; i < b.chunks.length; i += 50) {
  const rows = b.chunks.slice(i, i + 50).map((x) => `(${course}, ${topic(x.topic)}, ${q(x.content)}, ${q(x.source)}, ${x.page ?? "null"})`);
  out.push(`insert into chunks (course_id, topic_id, content, source, page) values ${rows.join(",\n")};`);
}
if (b.pastQuestions.length) {
  const rows = b.pastQuestions.map((p) => `(${course}, ${topic(p.topic)}, ${q(p.text)}, ${p.points}, ${p.year ?? "null"})`);
  out.push(`insert into past_questions (course_id, topic_id, text, points, year) values ${rows.join(",\n")};`);
}
out.push(`select id from courses where name = ${q(b.course.name)};`);
process.stdout.write(out.join("\n"));
