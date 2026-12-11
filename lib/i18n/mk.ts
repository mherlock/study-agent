// All Macedonian UI text lives here (AGENTS.md rule). Components import `mk`, never hard-code text.
export const mk = {
  appName: "Студиски агент",
  tagline: "Од студенти, за студенти",
  course: { pick: "Избери предмет", examDate: "Датум на испит", start: "Започни" },
  diagnostic: {
    title: "Почетна проверка",
    intro: "10 прашања за да видиме што веќе знаеш.",
    next: "Следно",
    finish: "Заврши",
  },
  plan: {
    title: "План за учење",
    daysLeft: (n: number) => `${n} дена до испитот`,
    priority: "Приоритет",
    minutes: (n: number) => `${n} мин`,
    activity: { practice: "Вежбање", mock: "Пробен испит", review: "Повторување" },
  },
  practice: {
    title: "Вежбање",
    yourAnswer: "Твој одговор",
    submit: "Провери",
    correct: "Точно",
    wrong: "Неточно",
    source: "Извор",
    unverified: "Непроверено (AI без извор)",
    dispute: "Не се согласувам со оценката",
  },
  mock: { title: "Пробен испит", minutes: (n: number) => `${n} минути`, points: (n: number) => `${n} поени`, submit: "Предај" },
  result: {
    title: "Резултат од испитот",
    score: "Поени",
    passed: "Положив",
    failed: "Не положив",
    pasteExam: "Залепи го текстот од испитот (опционално)",
    submit: "Испрати",
  },
  retake: { title: "План за поправен" },
  mastery: (score01: number) => `${Math.round(score01 * 100)}%`, // DB keeps 0..1, UI shows percent
  errors: { generic: "Нешто тргна наопаку. Обиди се повторно." },
} as const;
