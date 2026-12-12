// Parses "Содржина на предметната програма" text: numbered lecture and exercise titles.
// Accepts a "Предавања" heading followed by "1. …" lines and a "(Аудиториски) вежби" heading
// followed by "1. …" lines, or single lines like "Предавање 3: …" / "Вежби 3 - …".
export interface Syllabus { lectures: Record<string, string>; exercises: Record<string, string> }

export function parseSyllabus(text: string): Syllabus {
  const out: Syllabus = { lectures: {}, exercises: {} };
  let section: keyof Syllabus = "lectures";
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.replace(/^[#*\s-]+/, "").replace(/\*\*/g, "").trim();
    if (!line) continue;
    const inline = line.match(/^(предавањ\S*|вежб\S*|аудиториск\S*\s+вежб\S*|лабораториск\S*\s+вежб\S*)\s*(?:бр\.?\s*)?(\d+)\s*[:.)\-–—]?\s*(.+)$/i);
    if (inline) {
      const target = /^предав/i.test(inline[1]) ? "lectures" : "exercises";
      out[target][inline[2]] = clean(inline[3]);
      continue;
    }
    const numbered = line.match(/^(\d+)\s*[.):\-–—]\s*(.+)$/) ?? line.match(/^(\d+)\s+(\D.+)$/);
    if (numbered) {
      out[section][numbered[1]] = clean(numbered[2]);
      continue;
    }
    if (/вежб/i.test(line) && line.length < 80) section = "exercises";
    else if (/предав/i.test(line) && line.length < 80) section = "lectures";
  }
  return out;
}

const clean = (s: string) => s.replace(/\s+/g, " ").replace(/[;,]\s*$/, "").trim();
