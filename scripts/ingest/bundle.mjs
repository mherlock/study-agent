#!/usr/bin/env node
// Builds the JSON bundle for POST /api/admin/load from a course folder:
//   <dir>/course.json   { name, exam_date, topics: [{ name, weight, files?: ["predavanje-01.pdf"] }],
//                         pastQuestions: [{ year, points, topic, text }] }
//   <dir>/materials/    .pdf (text PDFs, needs `pdftotext`), .txt or .md; form feed = new page
// Usage: node scripts/ingest/bundle.mjs <dir> > bundle.json
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join, extname } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("usage: bundle.mjs <course dir>");
const course = JSON.parse(readFileSync(join(dir, "course.json"), "utf8"));
const MAX = 1100;

function pages(file) {
  const p = join(dir, "materials", file);
  const text = extname(file).toLowerCase() === ".pdf" ? execFileSync("pdftotext", ["-enc", "UTF-8", p, "-"], { encoding: "utf8", maxBuffer: 1 << 28 }) : readFileSync(p, "utf8");
  return text.split("\f");
}

function chunk(text) {
  const paras = text.replace(/\r/g, "").split(/\n\s*\n/).map((s) => s.replace(/[ \t]+/g, " ").trim()).filter((s) => s.length > 2);
  const out = [];
  let cur = "";
  for (const p of paras) {
    if (cur && cur.length + p.length > MAX) { out.push(cur); cur = ""; }
    cur = cur ? `${cur}\n${p}` : p;
    while (cur.length > MAX * 1.5) { out.push(cur.slice(0, MAX)); cur = cur.slice(MAX - 150); }
  }
  if (cur) out.push(cur);
  return out.filter((c) => c.length > 80);
}

const topicOf = (file) => course.topics.find((t) => t.files?.includes(file))?.name ?? null;
const chunks = [];
for (const file of readdirSync(join(dir, "materials")).sort()) {
  if (![".pdf", ".txt", ".md"].includes(extname(file).toLowerCase())) continue;
  pages(file).forEach((pg, i, all) => {
    for (const content of chunk(pg)) chunks.push({ source: file, page: all.length > 1 ? i + 1 : null, topic: topicOf(file), content });
  });
}

process.stdout.write(JSON.stringify({
  course: { name: course.name, exam_date: course.exam_date ?? null },
  topics: course.topics.map(({ name, weight }) => ({ name, weight })),
  chunks,
  pastQuestions: course.pastQuestions ?? [],
}));
console.error(`${chunks.length} chunks, ${(course.pastQuestions ?? []).length} past questions`);
