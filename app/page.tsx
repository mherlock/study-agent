// Placeholder home screen. Person 2 replaces it with the course + exam date screen.
import { mk } from "@/lib/i18n/mk";

export default function Home() {
  return (
    <section className="space-y-3">
      <h1 className="text-2xl font-semibold">{mk.appName}</h1>
      <p>{mk.tagline}</p>
      <p className="rounded-lg bg-card p-3 text-sm">
        Starter kit: API stubs live in <code>app/api</code>, types in <code>lib/types.ts</code>.
      </p>
    </section>
  );
}
