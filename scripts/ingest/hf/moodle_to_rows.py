#!/usr/bin/env python3
"""Turn one config of the vezilka-ai/finki-exam-questions dataset (Moodle-style
questions) into table rows (JSON) for our schema.
The app loads them with GET /api/admin/seed?token=...&name=<file in data/seed/>.

Usage: python3 -I moodle_to_rows.py <rows.parquet> <topics.json> > data/seed/<name>.json
Needs: pip install pyarrow

Mapping (what the app can show today):
  multichoice, single answer -> mcq bank question (options shuffled)
  gapselect                  -> one mcq per blank (other blanks shown filled in)
  numerical                  -> short question, answer = number, no rubric
                                (/api/answer checks numbers without the LLM)
  essay                      -> past exam question + its mock item (rubric from the
                                reference answer) + the same question in the practice bank
  multichoice multi, cloze   -> not shown as questions yet; their content still goes
                                into the source chunks used for citations
Chunks: per topic, the question texts with their correct answers, cut to ~1100
characters. Questions cite the chunk that holds them.
"""
import json
import random
import re
import sys
import uuid

import pyarrow.parquet as pq

CHUNK_CHARS = 1100


def correct(opts):
    return [o["text"].strip() for o in opts if (o.get("fraction") or 0) > 0]


def rubric_from(ref, total):
    # "Criterion A (2 п). Criterion B (1,5 п)." -> [{criterion, points}]
    parts = re.split(r"\((\d+(?:,\d+)?) п\)\.?", ref)
    items = [{"criterion": parts[i].strip(" .;"), "points": float(parts[i + 1].replace(",", "."))}
             for i in range(0, len(parts) - 1, 2) if parts[i].strip(" .;")]
    if not items or abs(sum(x["points"] for x in items) - total) > 0.01:
        return [{"criterion": ref.strip(), "points": total}]
    return items


def fill(text, blanks, skip=None):
    def rep(m):
        i = int(m.group(1))
        if i == skip:
            return "____"
        b = next((b for b in blanks if b["index"] == i), None)
        ans = correct(b["options"]) if b else []
        return ans[0] if ans else "____"
    return re.sub(r"\[\[(\d+)\]\]", rep, text)


def main(parquet, topics_path):
    rows = pq.read_table(parquet).to_pylist()
    cfg = json.load(open(topics_path, encoding="utf-8"))
    num = lambda r: int(r["id"].split("-")[-1])
    topic_of = {i: name for name, ids in cfg["topics"].items() for i in ids}
    counts = {name: len(ids) for name, ids in cfg["topics"].items()}
    total = sum(counts.values())

    course_id = str(uuid.uuid4())
    topic_ids = {name: str(uuid.uuid4()) for name in cfg["topics"]}
    T = {"courses": [], "topics": [], "chunks": [], "past_questions": [], "questions": []}
    T["courses"].append({"id": course_id, "name": cfg["course"]})
    for name, tid in topic_ids.items():
        T["topics"].append({"id": tid, "course_id": course_id, "name": name, "exam_weight": round(counts[name] / total, 4)})

    # Source label per question: the lecture that covers it and its auditory exercise
    # (from the "lectures" maps in the topics file); the dataset name if there is none.
    lecture_of = {i: l for l, ids in cfg.get("lecture_of", {}).items() for i in ids}

    def source_of(n):
        lec = lecture_of.get(n)
        if not lec:
            return cfg["source"]
        label = f"Предавање {lec}: {cfg['lectures'][lec]}"
        ex = cfg.get("exercise_for_lecture", {}).get(lec)
        return label + (f"\nВежби {ex}: {cfg['exercises'][str(ex)]}" if ex else "")

    # Knowledge text per question, then chunks per (topic, source).
    notes = {}
    for r in rows:
        q = (r["question_text"] or "").strip()
        t = r["type"]
        if t == "multichoice":
            note = f"{q}\nТочно: {'; '.join(correct(r['choices']))}"
        elif t == "numerical":
            note = f"{q}\nОдговор: {correct(r['numerical_answers'])[0]}"
        elif t == "essay":
            note = f"{q}\nКлучни точки: {r['reference_answer_text']}"
        else:  # gapselect, cloze
            note = fill(q, r["blanks"])
        notes.setdefault((topic_of[num(r)], source_of(num(r))), []).append((r["id"], note))

    chunk_of = {}
    for (name, source), items in notes.items():
        buf, ids = "", []
        def flush():
            if not buf:
                return
            cid = str(uuid.uuid4())
            for i in ids:
                chunk_of[i] = cid
            T["chunks"].append({"id": cid, "course_id": course_id, "topic_id": topic_ids[name], "content": buf.strip(), "source": source})
        for rid, note in items:
            if buf and len(buf) + len(note) > CHUNK_CHARS:
                flush()
                buf, ids = "", []
            buf += note + "\n\n"
            ids.append(rid)
        flush()

    def question(tid, typ, prompt, options, answer, rubric, src, past=None, points=None):
        T["questions"].append({"topic_id": tid, "type": typ, "prompt": prompt, "options": options, "answer": answer,
                               "rubric": rubric, "source_chunk_ids": [src], "past_question_id": past, "points": points})

    stats = {}
    for r in rows:
        tid = topic_ids[topic_of[num(r)]]
        src = chunk_of[r["id"]]
        q = (r["question_text"] or "").strip()
        rng = random.Random(r["id"])
        t = r["type"]
        if t == "multichoice" and r["single"]:
            opts = [c["text"].strip() for c in r["choices"]]
            rng.shuffle(opts)
            question(tid, "mcq", q, opts, correct(r["choices"])[0], None, src)
            stats["mcq"] = stats.get("mcq", 0) + 1
        elif t == "gapselect":
            for b in r["blanks"]:
                opts = [o["text"].strip() for o in b["options"]]
                rng.shuffle(opts)
                question(tid, "mcq", "Дополнете ја празнината (____):\n" + fill(q, r["blanks"], skip=b["index"]), opts, correct(b["options"])[0], None, src)
                stats["mcq from gaps"] = stats.get("mcq from gaps", 0) + 1
        elif t == "numerical":
            question(tid, "short", q, None, correct(r["numerical_answers"])[0], None, src)
            stats["numeric"] = stats.get("numeric", 0) + 1
        elif t == "essay":
            pts = r["default_grade"] or 5
            rub = rubric_from(r["reference_answer_text"], pts)
            pid = str(uuid.uuid4())
            T["past_questions"].append({"id": pid, "course_id": course_id, "topic_id": tid, "text": q, "points": pts})
            question(tid, "short", q, None, r["reference_answer_text"], rub, src, past=pid, points=pts)
            question(tid, "short", q, None, r["reference_answer_text"], rub, src)
            stats["essay"] = stats.get("essay", 0) + 1
        else:
            stats["skipped " + t + ("" if r["single"] is None else "-multi")] = stats.get("skipped " + t + ("" if r["single"] is None else "-multi"), 0) + 1

    json.dump(T, sys.stdout, ensure_ascii=False)
    print(json.dumps({"course_id": course_id, "chunks": len(set(chunk_of.values())), **stats}, ensure_ascii=False), file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
