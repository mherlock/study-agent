import type { Metadata, Viewport } from "next";
import { Golos_Text } from "next/font/google";
import { mk } from "@/lib/i18n/mk";
import "./globals.css";

const golos = Golos_Text({ variable: "--font-golos", subsets: ["cyrillic", "latin"] });

export const metadata: Metadata = { title: mk.appName, description: mk.tagline };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="mk" className={`${golos.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col px-5 pb-7 pt-12">{children}</main>
      </body>
    </html>
  );
}
